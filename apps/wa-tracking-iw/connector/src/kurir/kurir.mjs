// Kurir titipan: program kedua di mesin ini, mengirim foto grafik titipan aplikasi lain ke WhatsApp dari nomor milik aplikasi itu.
// Nomor WhatsApp, folder data, pengguna sistem, dan databasenya terpisah dari penghubung toko. Chat yang masuk tidak dibuka.
//
// Isi koleksi di database penitip, K = nama awalnya:
//   K/status          keadaan kurir dan nomornya, ditulis kurir. Nomornya hanya 3 angka terakhir
//   K/taut            QR atau kode selama nomornya sedang ditautkan, ditulis kurir lalu dihapus
//   K/grup            grup yang diikuti nomor itu, ditulis kurir
//   K_kirim/{id}      titipan: { status: "baru", tujuan, teks, gambar, cadangan, dibuat, sampai }. Jawabannya ditulis di dokumen yang sama.
//                     tujuan = id grup, atau nomor WhatsApp. gambar = PNG, teks = keterangannya, cadangan = pesan teks bila fotonya gagal
//   K_perintah/{id}   perintah dari pemiliknya: { status: "baru", jenis, nomor, perangkat, dibuat }
// Aturan akses aplikasi penitip tidak menyebut koleksi ini, jadi hanya pemilik project dan akun mesin ini yang bisa membukanya.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateWAMessageFromContent, prepareWAMessageMedia } from "baileys";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { POLA } from "../../../shared/defaults.mjs";
import { nomorSah } from "../../../shared/engine.mjs";
import { Tolak, ms } from "../galat.mjs";
import { buatFoto } from "../gambar.mjs";
import { Pengirim } from "../pengirim.mjs";
import { dikenal } from "./penitip.mjs";

const baca = (jalur) => readFileSync(new URL(jalur, import.meta.url), "utf8").trim();
const berkasVersi = new URL("../../../versi.txt", import.meta.url); // ditulis saat kodenya dipasang di mesin
export const VERSI = JSON.parse(baca("../../package.json")).version + (existsSync(berkasVersi) ? `+${baca(berkasVersi)}` : "");

const KOLEKSI = "st_kurir";
const MENIT = 60e3;
const HARI = 24 * 3600e3;
const LEPAS_GILIRAN = 5 * MENIT; // kurir yang diam selama ini dianggap mati, dan mesin lain boleh menggantikannya
const BASI = 2 * MENIT; // perintah yang tertahan lebih lama dari ini tidak dijalankan, orangnya sudah melihat pesan gagal
const SIMPAN = 7 * HARI;
const MAKS_KETERANGAN = 1024; // batas keterangan foto di WhatsApp
const GAMBAR_UJI = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#f3f5fa"/><text x="24" y="100" font-family="Plus Jakarta Sans, sans-serif" font-size="30" font-weight="700" fill="#04204c">Uji gambar</text></svg>';

/** Database penitip. Di mesin Google memakai akun mesinnya sendiri, yang diberi izin oleh pemilik project itu. */
export function sambungPenitip({ proyek, kunci = "" }) {
  if (!dikenal(proyek)) throw new Error("Project ini tidak terdaftar sebagai penitip.");
  const ada = getApps().find((a) => a.name === "kurir");
  const app = ada || initializeApp({ projectId: proyek, ...(process.env.FIRESTORE_EMULATOR_HOST ? {} : { credential: kunci ? cert(JSON.parse(readFileSync(kunci, "utf8"))) : applicationDefault() }) }, "kurir");
  const db = getFirestore(app);
  if (!ada) db.settings({ ignoreUndefinedProperties: true });
  return db;
}

/** Gambar PNG titipan menjadi foto JPEG siap kirim: { jpeg, lebar, tinggi, kecil }. Melempar galat bila bukan gambar yang wajar. */
export async function fotoTitipan(isi, buat = buatFoto) {
  const b = Buffer.from(isi || []);
  if (b.length < 32 || b.readUInt32BE(0) !== 0x89504e47) throw new Error("bukan gambar PNG");
  const [lebar, tinggi] = [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (lebar < 100 || tinggi < 100 || lebar > 2400 || tinggi > 6000) throw new Error(`ukuran gambar ${lebar}x${tinggi} tidak wajar`);
  return buat(`<svg xmlns="http://www.w3.org/2000/svg" width="${lebar}" height="${tinggi}" viewBox="0 0 ${lebar} ${tinggi}"><image width="${lebar}" height="${tinggi}" href="data:image/png;base64,${b.toString("base64")}"/></svg>`);
}

/** Tanda pengenal pesan WhatsApp. Titipan yang sama selalu memakai tanda yang sama, jadi percobaan ulang tetap tampil sekali. */
const idPesan = (...isi) => `3EB0${createHash("sha256").update(["kurir", ...isi].join("|")).digest("hex").slice(0, 18).toUpperCase()}`;
const ekor = (nomor) => (nomor ? `…${String(nomor).slice(-3)}` : "");

class PengirimKurir extends Pengirim {
  constructor(opsi) {
    super(opsi);
    // Nomornya bisa saja dipakai orang untuk chat pribadi. Yang diproses hanya tanda terima dari tujuan yang pernah dikirimi, selebihnya tidak dibuka sama sekali.
    this.opsiSambungan.abaikan = (jid) => !this.terkirim.keGrup(jid);
  }
  /** Nama yang tampil di menu Perangkat tertaut di HP nomor itu. Dipakai waktu menautkan. */
  sebut(nama) {
    this.opsiSambungan.peramban = [String(nama || "").replace(/[^\p{L}\p{N} .-]/gu, "").trim().slice(0, 30) || "Kurir Grafik", "Chrome", "120.0.0"];
  }
  /** Foto atau teks ke satu nomor WhatsApp, untuk mencoba hasilnya tanpa mengirim ke grup. Bentuk jawabannya sama dengan kirimGambar. */
  async kirimOrang(nomor, { foto, teks }, id) {
    const kendala = this.kendala();
    if (kendala) return { ok: false, semua: true, alasan: kendala };
    const { sock } = this;
    let pesan = { extendedTextMessage: { text: teks } };
    try {
      const [ada] = (await sock.onWhatsApp(nomor)) || [];
      if (!ada?.exists) return { ok: false, alasan: "Nomor tujuannya tidak terdaftar di WhatsApp" };
      if (foto)
        try {
          pesan = await prepareWAMessageMedia({ image: foto.jpeg, mimetype: "image/jpeg", caption: teks, width: foto.lebar, height: foto.tinggi, jpegThumbnail: foto.kecil }, { upload: sock.waUploadToServer, mediaUploadTimeoutMs: MENIT });
        } catch (e) {
          this.catat.warn({ err: e.message }, "gambar titipan tidak bisa diunggah");
          return { ok: false, gambar: true, alasan: "Gambar grafik tidak bisa diunggah ke WhatsApp" };
        }
      this.terkirim.catatPesan(id, ada.jid, teks, foto ? pesan : undefined);
      const { message } = generateWAMessageFromContent(ada.jid, pesan, { userJid: sock.user.id, messageId: id });
      await sock.relayMessage(ada.jid, message, { messageId: id, awaitServerAck: true });
      return { ok: true };
    } catch (e) {
      this.catat.warn({ err: e.message }, "titipan belum diterima WhatsApp");
      return { ok: false, alasan: "WhatsApp belum menjawab" };
    }
  }
}

export class Kurir {
  /**
   * db = database penitip. foto(isi) mengubah gambar titipan menjadi foto.
   * maksSehari membatasi kiriman dalam 24 jam, supaya kesalahan di aplikasi penitip tidak membuat nomornya mengirim terus-menerus.
   */
  constructor({ db, catat, folder, sambungan, jam = Date.now, foto = fotoTitipan, tidur, maksSehari = 60, waktu }) {
    Object.assign(this, { db, catat, jam, foto, maksSehari });
    this.tidur = tidur || (() => new Promise((ya) => setTimeout(ya, 3000 + Math.random() * 3000))); // jeda antar kiriman supaya tidak terbaca sebagai kirim massal
    this.utama = db.collection(KOLEKSI);
    this.kirim = db.collection(`${KOLEKSI}_kirim`);
    this.perintah = db.collection(`${KOLEKSI}_perintah`);
    this.keadaan = { status: "belum", galat: "", nomor: "" };
    this.tulisan = Promise.resolve();
    this.antrean = Promise.resolve();
    this.giliran = Promise.resolve();
    this.sedang = new Set(); // titipan dan perintah yang sedang dikerjakan atau mengantre
    this.pernah = false;
    this.tutup = false;
    this.pengirim = new PengirimKurir({
      folder, catat, jam, waktu, ...(sambungan ? { sambungan } : {}),
      saatStatus: (isi) => this.#aturStatus(isi),
      saatTaut: (isi) => void this.#tulis("taut", isi && { ...isi, at: this.jam() }),
      saatNomor: () => "",
      saatGrup: (daftar) => this.#tulis("grup", { daftar, at: this.jam() }),
    });
  }

  /* ---------- keadaan, untuk dilihat pemiliknya ---------- */
  /** Ditulis berurutan. isi null = dokumennya dihapus. Kegagalan hanya dicatat, karena laporan berikutnya menulis lagi. */
  #tulis(id, isi, pilihan = {}) {
    const ref = this.utama.doc(id);
    this.tulisan = this.tulisan.then(() => (isi ? ref.set(isi, pilihan) : ref.delete())).catch((e) => this.catat.warn({ err: e }, `${id} belum tersimpan`));
    return this.tulisan;
  }
  #aturStatus(isi) {
    const lama = this.keadaan;
    const baru = { status: isi.status ?? lama.status, galat: isi.galat ?? lama.galat, nomor: "nomor" in isi ? ekor(isi.nomor) : lama.nomor };
    if (Object.keys(baru).every((k) => baru[k] === lama[k])) return;
    this.keadaan = baru;
    this.#tulis("status", { ...baru, sejak: this.jam() }, { merge: true });
    if (baru.status === "tersambung" && lama.status !== "tersambung") this.susul();
  }

  /* ---------- titipan ---------- */
  /** Alasan titipan ini tidak dikirim, atau "". */
  #tolak(x) {
    if (!POLA.grup.test(x.tujuan || "") && !nomorSah(x.tujuan || "")) return "Tujuannya tidak dikenal";
    if (!x.gambar && !x.cadangan) return "Titipannya kosong";
    if (!(ms(x.sampai) > this.jam())) return "Titipannya sudah lewat waktu";
    const sehari = [...this.pengirim.terkirim.isiPesan.values()].filter((p) => p.at > this.jam() - HARI).length;
    return sehari >= this.maksSehari ? `Batas ${this.maksSehari} kiriman sehari sudah tercapai` : "";
  }
  /** Dipanggil untuk setiap titipan baru, dikerjakan satu per satu. lanjut = boleh meneruskan titipan yang sempat diambil sebelum kurir mati. */
  terima(ref, { lanjut = false } = {}) {
    if (this.sedang.has(ref.id)) return this.antrean;
    this.sedang.add(ref.id);
    this.antrean = this.antrean
      .then(() => (this.tutup ? undefined : this.#satu(ref, lanjut)))
      .catch((e) => this.catat.error({ err: e }, "titipan tidak bisa diproses"))
      .finally(() => this.sedang.delete(ref.id));
    return this.antrean;
  }
  async #satu(ref, lanjut) {
    const x = await this.db.runTransaction(async (t) => {
      const d = (await t.get(ref)).data();
      if (!(d?.status === "baru" || (lanjut && d?.status === "jalan"))) return null; // sudah dibatalkan penitipnya, atau sudah selesai
      const alasan = this.#tolak(d);
      if (alasan) return t.update(ref, this.#jawaban({ ok: false, alasan })), null;
      if (this.pengirim.kendala()) return null; // ditunggu: dikirim begitu nomornya tersambung, kecuali dibatalkan atau lewat waktu
      t.update(ref, { status: "jalan", diambil: this.jam() });
      return d;
    });
    if (!x) return;
    if (this.pernah) await this.tidur();
    this.pernah = true;
    const hasil = await this.#antar(ref.id, x);
    this.catat.info({ ok: hasil.ok, bentuk: hasil.bentuk, alasan: hasil.alasan || undefined }, "titipan selesai");
    await this.#jawab(ref, this.#jawaban(hasil));
  }
  #jawaban({ ok, alasan = "", bentuk = "" }) {
    return { status: ok ? "terkirim" : "gagal", alasan, bentuk, pada: this.jam(), gambar: FieldValue.delete() }; // gambarnya tidak perlu disimpan lagi
  }
  /** Jawabannya penting: tanpa itu penitip mengira pesannya belum terkirim. Gangguan sesaat dicoba lagi. */
  async #jawab(ref, isi) {
    for (let ke = 1; ; ke++) {
      try {
        return await ref.update(isi);
      } catch (e) {
        if (e.code === 5) return; // dokumennya sudah dihapus penitip
        if (ke >= 4) throw e;
        await this.tidur();
      }
    }
  }
  /** Fotonya dulu. Bila fotonya tidak bisa dibuat atau diunggah, pesan teks cadangannya yang dikirim. */
  async #antar(id, x) {
    const keGrup = POLA.grup.test(x.tujuan);
    const teks = String(x.teks || "").slice(0, MAKS_KETERANGAN);
    let alasan = "Titipannya tanpa gambar";
    if (x.gambar) {
      const foto = await this.foto(x.gambar).catch((e) => void this.catat.warn({ err: e.message }, "gambar titipan tidak bisa diolah"));
      if (foto) {
        const r = await this.#coba(() => (keGrup ? this.pengirim.kirimGambar(x.tujuan, { ...foto, teks }, idPesan(id, "foto")) : this.pengirim.kirimOrang(x.tujuan, { foto, teks }, idPesan(id, "foto"))));
        if (r.ok) return { ok: true, bentuk: "gambar" };
        if (!r.gambar) return { ok: false, alasan: r.alasan };
        alasan = r.alasan;
      } else alasan = "Gambarnya tidak bisa diolah";
    }
    if (!x.cadangan) return { ok: false, alasan };
    const isi = String(x.cadangan);
    const r = await this.#coba(() => (keGrup ? this.pengirim.kirim(x.tujuan, isi, idPesan(id, "teks")) : this.pengirim.kirimOrang(x.tujuan, { teks: isi }, idPesan(id, "teks"))));
    return r.ok ? { ok: true, bentuk: "teks", alasan } : { ok: false, alasan: r.alasan };
  }
  /** WhatsApp kadang terlambat menjawab. Dicoba sekali lagi dengan tanda pesan yang sama, jadi tetap tampil sekali. */
  async #coba(kerja) {
    const r = await kerja();
    if (r.ok || !/belum menjawab/.test(r.alasan || "")) return r;
    await this.tidur();
    return kerja();
  }
  /** Titipan yang tertahan selama nomornya terputus, dan yang sempat diambil sebelum kurir mati. */
  async susul() {
    try {
      const { docs } = await this.kirim.where("status", "in", ["baru", "jalan"]).get();
      for (const d of docs.sort((a, b) => ms(a.data().dibuat) - ms(b.data().dibuat))) this.terima(d.ref, { lanjut: true });
    } catch (e) {
      this.catat.warn({ err: e }, "titipan yang tertahan belum terbaca");
    }
  }

  /* ---------- perintah dari pemiliknya ---------- */
  #harusSiap() {
    const kendala = this.pengirim.kendala();
    if (kendala) throw new Tolak(`${kendala}.`);
  }
  #tautkan({ nomor = "", perangkat }) {
    if (this.pengirim.hidup) throw new Tolak("Nomor pengirim sudah tersambung. Putuskan dulu bila mau mengganti nomor.");
    this.pengirim.sebut(perangkat);
    return this.pengirim.mulai({ tautBaru: true, nomorKode: nomor });
  }
  #kerja = {
    "taut-qr": ({ perangkat }) => this.#tautkan({ perangkat }),
    "taut-kode": ({ nomor, perangkat }) => {
      if (!nomorSah(nomor || "")) throw new Tolak("Nomor WhatsApp-nya belum benar.");
      return this.#tautkan({ nomor, perangkat });
    },
    "batal-taut": () => (this.pengirim.sedangTaut() && !this.pengirim.hidup ? this.pengirim.lepas("belum") : undefined),
    sambung: () => {
      if (this.pengirim.hidup) return undefined;
      if (!this.pengirim.adaTautan()) throw new Tolak("Nomor pengirimnya belum ditautkan.");
      return this.pengirim.mulai();
    },
    putus: () => this.pengirim.putuskan("belum"),
    grup: async () => {
      this.#harusSiap();
      return { n: await this.pengirim.ambilGrup() };
    },
    // Mengunggah gambar kecil ke server WhatsApp tanpa mengirim pesan ke siapa pun.
    "uji-unggah": async () => {
      this.#harusSiap();
      if (!(await this.pengirim.ujiUnggah(await buatFoto(GAMBAR_UJI)))) throw new Tolak("WhatsApp menolak unggahan gambarnya.");
    },
  };
  terimaPerintah(ref) {
    const kunci = `perintah ${ref.id}`;
    if (this.sedang.has(kunci)) return this.giliran;
    this.sedang.add(kunci);
    this.giliran = this.giliran
      .then(() => (this.tutup ? undefined : this.#jalankan(ref)))
      .catch((e) => this.catat.error({ err: e }, "perintah tidak bisa diproses"))
      .finally(() => this.sedang.delete(kunci));
    return this.giliran;
  }
  async #jalankan(ref) {
    const p = await this.db.runTransaction(async (t) => {
      const d = (await t.get(ref)).data();
      if (d?.status !== "baru") return null;
      t.update(ref, { status: "jalan", nomor: FieldValue.delete() }); // nomor teleponnya tidak disimpan
      return d;
    });
    if (!p) return;
    let jawab;
    try {
      if (this.jam() - ms(p.dibuat) > BASI) throw new Tolak("Perintah ini sudah terlalu lama menunggu. Ulangi.");
      if (!Object.hasOwn(this.#kerja, p.jenis)) throw new Tolak("Perintah ini tidak dikenal.");
      const hasil = await this.#kerja[p.jenis](p);
      jawab = { status: "selesai", ...(Number.isFinite(hasil?.n) ? { n: hasil.n } : {}) };
    } catch (e) {
      this.catat.warn({ jenis: p.jenis, err: e }, "perintah gagal");
      jawab = { status: "gagal", galat: e instanceof Tolak ? e.message : "Kurir gagal menjalankannya. Coba lagi beberapa saat lagi." };
    }
    await this.#jawab(ref, jawab);
  }

  /** Titipan dan perintah yang lebih tua dari 7 hari dihapus. */
  async bersihkan() {
    let n = 0;
    for (const kol of [this.kirim, this.perintah]) {
      const { docs } = await kol.where("dibuat", "<", this.jam() - SIMPAN).limit(200).get();
      for (const d of docs) await d.ref.delete();
      n += docs.length;
    }
    return n;
  }
}

/** Tanda pengenal mesin ini, supaya dua kurir tidak mengirim dari nomor yang sama. */
function tandaMesin(folder) {
  const berkas = join(folder, "mesin.txt");
  if (!existsSync(berkas)) writeFileSync(berkas, randomUUID(), { mode: 0o600 });
  return readFileSync(berkas, "utf8").trim();
}

/**
 * Menyalakan kurir untuk satu project penitip. Hasilnya { kurir, tutup }. saatMati(alasan) dipanggil bila kurir harus dinyalakan ulang dari awal.
 * kunci = berkas kunci akun layanan, hanya untuk di luar Google Cloud. db, sambungan, foto, tidur, jam, dan waktu hanya diisi saat pengujian.
 */
export async function jalankanKurir({ proyek, kunci, folder, catat, db = sambungPenitip({ proyek, kunci }), jam = Date.now, waktu = {}, saatMati = () => {}, ...lain }) {
  const w = { denyut: 2 * MENIT, rapikan: 6 * 3600e3, ...waktu };
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const mesin = tandaMesin(folder);
  const kurir = new Kurir({ db, catat, folder, jam, waktu: waktu.perangkat, ...lain });
  const ref = kurir.utama.doc("status");
  const lapor = (isi = {}) =>
    db.runTransaction(async (t) => {
      const x = (await t.get(ref)).data() || {};
      if (x.mesin && x.mesin !== mesin && jam() - ms(x.at) < LEPAS_GILIRAN) throw new Error("Kurir lain masih menyala di mesin yang berbeda.");
      t.set(ref, { at: jam(), versi: VERSI, mesin, ...isi }, { merge: true });
    });
  // Keadaan sebelum mati tidak berlaku lagi. Yang benar menyusul begitu nomornya tersambung.
  const tertaut = kurir.pengirim.adaTautan();
  kurir.keadaan.status = tertaut ? "menyambung-ulang" : "belum";
  await lapor({ ...kurir.keadaan, sejak: jam() });
  await kurir.utama.doc("taut").delete(); // QR yang tertinggal waktu kurir mati sudah tidak berlaku
  catat.info({ versi: VERSI, tertaut }, "kurir menyala");

  const lepas = [];
  const jadwal = [];
  let berhenti = null;
  const mati = (alasan, e) => {
    if (berhenti) return;
    catat.error({ err: e }, alasan);
    saatMati(alasan);
  };
  /** Selesai setelah isi pertamanya diterima. Putus sebentar disambung lagi sendiri oleh pustaka Firestore. */
  const pantau = (sumber, saat) =>
    new Promise((ya, tidak) => {
      let siap = false;
      lepas.push(
        sumber.where("status", "==", "baru").onSnapshot(
          (s) => {
            if (berhenti) return;
            for (const c of s.docChanges()) if (c.type === "added") saat(c.doc.ref);
            siap = true;
            ya();
          },
          (e) => (siap ? mati("pemantau database berhenti", e) : tidak(e)),
        ),
      );
    });
  try {
    await Promise.all([pantau(kurir.kirim, (r) => kurir.terima(r)), pantau(kurir.perintah, (r) => kurir.terimaPerintah(r))]);
  } catch (e) {
    lepas.forEach((f) => f());
    throw e;
  }
  if (tertaut) kurir.pengirim.mulai().catch((e) => catat.error({ err: e }, "gagal menyambung"));

  const berkala = (jeda, nama, kerja) => jadwal.push(setInterval(() => void (berhenti || Promise.resolve().then(kerja).catch((e) => (/^Kurir lain/.test(e.message) ? mati(e.message, e) : catat.warn({ err: e }, `gagal: ${nama}`)))), jeda));
  berkala(w.denyut, "lapor menyala", () => lapor());
  berkala(w.rapikan, "merapikan titipan lama", () => kurir.bersihkan());

  function tutup() {
    berhenti ||= (async () => {
      jadwal.forEach(clearInterval);
      lepas.forEach((f) => f());
      kurir.tutup = true; // yang masih mengantre tetap berstatus baru, dan disusul sesudah menyala lagi
      await Promise.race([Promise.allSettled([kurir.giliran, kurir.antrean]), new Promise((ya) => setTimeout(ya, 30e3).unref())]); // yang sedang dikirim diselesaikan dulu
      await kurir.pengirim.berhenti();
      await kurir.tulisan;
      await ref.set({ mesin: "", at: 0 }, { merge: true }).catch(() => {}); // giliran dilepas, dan penitipnya tahu kurir sedang mati
      catat.info("kurir berhenti");
    })();
    return berhenti;
  }
  return { kurir, tutup };
}
