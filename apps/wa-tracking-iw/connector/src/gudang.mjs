// Tulis dan baca Firestore. Tulisan dikumpulkan beberapa detik supaya hemat kuota gratis (20.000 tulis per hari),
// dan yang gagal disimpan dulu lalu dicoba lagi, jadi chat tidak hilang saat internet putus atau kuota habis.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";

// Hanya project milik aplikasi ini. Project aplikasi lain tidak boleh tersentuh karena salah ketik.
export const MILIK_IW = /^(wa-tracking-iw|wa-tracking-inti-warna|iw-wa-tracking|demo-wa-iw)[a-z0-9-]*$/;

export function sambungFirebase({ proyek, kunci = "" }) {
  if (!MILIK_IW.test(proyek || "")) throw new Error(`Project Firebase "${proyek || "(kosong)"}" bukan untuk WA Tracking Inti Warna. Isi FIREBASE_PROJECT dengan wa-tracking-iw.`);
  if (!getApps().length) {
    if (process.env.FIRESTORE_EMULATOR_HOST) initializeApp({ projectId: proyek });
    else initializeApp({ projectId: proyek, credential: kunci ? cert(JSON.parse(readFileSync(kunci, "utf8"))) : applicationDefault() });
  }
  const db = getFirestore();
  try {
    db.settings({ ignoreUndefinedProperties: true });
  } catch {
    /* sudah diatur di sambungan sebelumnya */
  }
  return { db, auth: getAuth() };
}

const KOLEKSI = { sesi: "wtSesi", chat: "wtChat", kontak: "wtKontak", perangkat: "wtPerangkat", taut: "wtTaut" };
const RINGKAS = ["toko", "nomor", "kontak", "mulai", "akhir", "nama", "namaWa", "kontakBaru", "menunggu"];
/** Galat yang tidak akan berhasil walaupun diulang, misalnya isi dokumen tidak sah. */
const PERMANEN = new Set([3, 5, 6, 7, 9, 11, 12, "invalid-argument"]);

export class Gudang {
  constructor(db, { catat, berkasTunda = "", jeda = 3000 } = {}) {
    this.db = db;
    this.catat = catat;
    this.berkasTunda = berkasTunda;
    this.antrean = { sesi: new Map(), chat: new Map(), kontak: new Map(), perangkat: new Map() };
    this.gagalBeruntun = 0;
    this.lagiPada = 0;
    this.ditulis = 0;
    this.muatTunda();
    this.jadwal = setInterval(() => this.kuras().catch((e) => catat.error({ err: e.message }, "gagal menulis")), jeda);
    this.jadwal.unref?.();
  }

  /* ---------- mengumpulkan tulisan ---------- */
  #gabung(jenis, id, isi) {
    const m = this.antrean[jenis];
    m.set(id, { ...(m.get(id) || {}), ...isi });
  }
  simpanSesi(id, isi) {
    this.#gabung("sesi", id, isi);
  }
  simpanChat(id, isi) {
    this.antrean.chat.set(id, isi);
  }
  simpanKontak(id, isi) {
    const lama = this.antrean.kontak.get(id);
    this.#gabung("kontak", id, { ...isi, sesi: (lama?.sesi || 0) + (isi.sesi || 0) });
  }
  simpanPerangkat(kode, isi) {
    this.#gabung("perangkat", kode, isi);
  }
  menunggu() {
    return Object.values(this.antrean).reduce((a, m) => a + m.size, 0);
  }

  /* ---------- menulis ---------- */
  kuras({ paksa = false } = {}) {
    if (this.sedang) return this.sedang;
    if (!this.menunggu() || (!paksa && Date.now() < this.lagiPada)) return Promise.resolve();
    this.sedang = this.#tulis().finally(() => (this.sedang = null));
    return this.sedang;
  }
  async #tulis() {
    const kerja = [];
    for (const [jenis, m] of Object.entries(this.antrean)) {
      for (const [id, isi] of m) kerja.push({ jenis, id, isi });
      m.clear();
    }
    const penulis = this.db.bulkWriter();
    penulis.onWriteError((e) => !PERMANEN.has(e.code) && e.failedAttempts < 3);
    const gagal = [];
    const tugas = kerja.map((k) => {
      const ref = this.db.collection(KOLEKSI[k.jenis]).doc(k.id);
      const isi = k.jenis === "kontak" ? { ...k.isi, sesi: FieldValue.increment(k.isi.sesi || 0) } : k.isi;
      // Isi chat ditulis utuh. Yang lain digabung, supaya hasil, review, dan catatan dari orang tidak tertimpa.
      return (k.jenis === "chat" ? penulis.set(ref, isi) : penulis.set(ref, isi, { merge: true })).catch((e) => gagal.push({ ...k, galat: e }));
    });
    await penulis.close();
    await Promise.all(tugas);
    this.ditulis += kerja.length - gagal.length;
    if (!gagal.length) {
      this.gagalBeruntun = 0;
      this.lagiPada = 0;
      return;
    }
    let ulang = 0;
    for (const { jenis, id, isi, galat } of gagal) {
      if (PERMANEN.has(galat.code)) {
        this.catat.error({ jenis, kode: galat.code }, "tulisan ditolak database, dilewati");
        continue;
      }
      // Yang lebih baru di antrean menang.
      const baru = this.antrean[jenis].get(id);
      if (jenis === "chat") this.antrean.chat.set(id, baru || isi);
      else if (jenis === "kontak") this.antrean.kontak.set(id, { ...isi, ...(baru || {}), sesi: (isi.sesi || 0) + (baru?.sesi || 0) });
      else this.antrean[jenis].set(id, { ...isi, ...(baru || {}) });
      ulang++;
    }
    if (ulang) {
      this.gagalBeruntun++;
      const jeda = Math.min(10 * 60e3, 15e3 * 2 ** Math.min(this.gagalBeruntun - 1, 6));
      this.lagiPada = Date.now() + jeda;
      this.catat.warn({ tertunda: ulang, kode: gagal[0].galat.code, lagiDetik: Math.round(jeda / 1000) }, "database belum menerima tulisan, disimpan dulu");
    }
  }

  /* ---------- antrean yang selamat saat penghubung dimatikan ---------- */
  muatTunda() {
    if (!this.berkasTunda || !existsSync(this.berkasTunda)) return;
    try {
      const isi = JSON.parse(readFileSync(this.berkasTunda, "utf8"));
      for (const jenis of Object.keys(this.antrean)) for (const [id, x] of isi[jenis] || []) this.antrean[jenis].set(id, x);
      this.catat.info({ n: this.menunggu() }, "tulisan yang tertunda dilanjutkan");
    } catch (e) {
      this.catat.error({ err: e.message }, "berkas tulisan tertunda rusak, dilewati");
    }
    rmSync(this.berkasTunda, { force: true });
  }
  async tutup() {
    clearInterval(this.jadwal);
    await this.kuras({ paksa: true }).catch(() => {});
    if (this.menunggu()) await this.kuras({ paksa: true }).catch(() => {});
    if (this.menunggu() && this.berkasTunda) {
      const isi = Object.fromEntries(Object.entries(this.antrean).map(([jenis, m]) => [jenis, [...m]]));
      writeFileSync(`${this.berkasTunda}.baru`, JSON.stringify(isi), { mode: 0o600 });
      renameSync(`${this.berkasTunda}.baru`, this.berkasTunda);
      this.catat.warn({ n: this.menunggu() }, "tulisan yang belum terkirim disimpan di disk");
    }
  }

  /* ---------- langsung, tanpa menunggu antrean: QR dan status ---------- */
  async tulisPerangkat(kode, isi) {
    const tertunda = this.antrean.perangkat.get(kode) || {};
    this.antrean.perangkat.delete(kode);
    try {
      await this.db.collection(KOLEKSI.perangkat).doc(kode).set({ ...tertunda, ...isi }, { merge: true });
    } catch (e) {
      this.simpanPerangkat(kode, { ...tertunda, ...isi, ...(this.antrean.perangkat.get(kode) || {}) });
      throw e;
    }
  }
  tulisTaut(kode, isi) {
    const ref = this.db.collection(KOLEKSI.taut).doc(kode);
    return isi ? ref.set(isi) : ref.delete();
  }

  /* ---------- membaca ---------- */
  #sesiRingkas(id, x) {
    return { id, toko: x.toko, nomor: x.nomor, kontak: x.kontak, mulai: x.mulai, akhir: x.akhir, nama: x.nama || "", namaWa: x.namaWa || "", kontakBaru: !!x.kontakBaru, menunggu: !!x.menunggu };
  }
  /** Sesi semua toko yang chat terakhirnya masih baru. Satu permintaan saat penghubung menyala. */
  async sesiTerbuka(sejak) {
    const s = await this.db.collection(KOLEKSI.sesi).where("akhir", ">=", sejak).select(...RINGKAS).get();
    const m = new Map(s.docs.map((d) => [d.id, this.#sesiRingkas(d.id, d.data())]));
    for (const [id, x] of this.antrean.sesi) if (m.has(id) || (x.akhir >= sejak && x.kontak)) m.set(id, this.#sesiRingkas(id, { ...(m.get(id) || {}), ...x }));
    return [...m.values()];
  }
  /** Sesi satu kontak di satu toko, terbaru lebih dulu. */
  async sesiKontak(toko, kontak, batas) {
    const s = await this.db.collection(KOLEKSI.sesi).where("toko", "==", toko).where("kontak", "==", kontak).orderBy("mulai", "desc").limit(batas).select(...RINGKAS).get();
    const m = new Map(s.docs.map((d) => [d.id, this.#sesiRingkas(d.id, d.data())]));
    for (const [id, x] of this.antrean.sesi) if (m.has(id) || (x.kontak === kontak && Number.isFinite(x.mulai))) m.set(id, this.#sesiRingkas(id, { ...(m.get(id) || {}), ...x }));
    return { sesi: [...m.values()].sort((a, b) => a.mulai - b.mulai), penuh: s.size >= batas };
  }
  /** Isi chat satu sesi, atau null bila sudah dihapus karena lewat masa simpan. */
  async chat(id) {
    if (this.antrean.chat.has(id)) return this.antrean.chat.get(id).pesan;
    const d = await this.db.collection(KOLEKSI.chat).doc(id).get();
    return d.exists ? d.data().pesan || [] : null;
  }
  /** Catatan nomor ini di semua toko: [{ toko, pertama, terakhir, sesi }]. */
  async kontakNomor(nomor) {
    const s = await this.db.collection(KOLEKSI.kontak).where("nomor", "==", nomor).get();
    const m = new Map(s.docs.map((d) => [d.id, d.data()]));
    // Jumlah sesi di antrean adalah tambahan, bukan total.
    for (const [id, x] of this.antrean.kontak) if (x.nomor === nomor) m.set(id, { ...(m.get(id) || {}), ...x, sesi: (m.get(id)?.sesi || 0) + (x.sesi || 0) });
    return [...m.values()];
  }

  /** Semua sesi yang isi chatnya masih disimpan, berikut angka yang sekarang tersimpan. */
  async *semuaChat() {
    const q = this.db.collection(KOLEKSI.chat).orderBy(FieldPath.documentId()).limit(200);
    for (let akhir = null; ; ) {
      const s = await (akhir ? q.startAfter(akhir) : q).get();
      if (s.empty) return;
      const lama = await this.db.getAll(...s.docs.map((d) => this.db.collection(KOLEKSI.sesi).doc(d.id)));
      for (const [i, d] of s.docs.entries()) yield { id: d.id, ...d.data(), pesan: d.data().pesan || [], lama: lama[i].exists ? lama[i].data() : null };
      if (s.size < 200) return;
      akhir = s.docs.at(-1);
    }
  }

  /* ---------- masa simpan ---------- */
  /** Hapus isi chat yang lewat masa simpan. Angka, nama, dan hasilnya tetap ada, cuplikan chat terakhirnya ikut dikosongkan. */
  async hapusChatLama(sebelum) {
    let n = 0;
    for (;;) {
      const s = await this.db.collection(KOLEKSI.chat).where("akhir", "<", sebelum).limit(200).select().get();
      if (s.empty) return n;
      const b = this.db.batch();
      for (const d of s.docs) {
        b.delete(d.ref);
        b.set(this.db.collection(KOLEKSI.sesi).doc(d.id), { teksAkhir: "" }, { merge: true });
      }
      await b.commit();
      n += s.size;
      if (s.size < 200) return n;
    }
  }
}
