// Laporan ke grup WhatsApp, lewat nomor pengirim yang ditautkan di aplikasi atau lewat Fonnte. Tidak pernah dari nomor toko.
// Teksnya dibuat mesin yang sama dengan pratinjau di aplikasi (shared/laporan.mjs), jadi isinya selalu sama.
import { createHash, randomUUID } from "node:crypto";
import { kenaliSemua, namaWaktu, tambahHari, wib } from "../../shared/engine.mjs";
import { LAPORAN_AWAL, POLA } from "../../shared/defaults.mjs";
import { belumTaut, grupRekap, jadwalKirim, rentangKini, tanggalPanjang, teksLaporanManajemen, teksLaporanToko } from "../../shared/laporan.mjs";
import { Tolak } from "./galat.mjs";

const MENIT = 60e3;
const ALAMAT = "https://api.fonnte.com";
const BATAS_TELAT = { harian: 90 * MENIT, waktu: 120 * MENIT }; // penghubung atau nomor pengirim baru menyala lagi: laporan yang telat lebih dari ini tidak dikirim
const MAKS_COBA = 3;
const JEDA_COBA = 5 * MENIT;
const MAKS_LOG = 25;
const SEGARKAN_GRUP = 10 * MENIT; // menurut Fonnte, terlalu sering memperbarui daftar grup bisa membuat nomornya diblokir

const jamTitik = (ms) => wib(ms).hhmm.replace(":", ".");
/** Tanda pengenal pesan WhatsApp. Laporan yang sama selalu memakai tanda yang sama, jadi percobaan ulang tetap tampil sekali di grup. */
const idPesan = (...isi) => `3EB0${createHash("sha256").update(isi.join("|")).digest("hex").slice(0, 18).toUpperCase()}`;

/** Satu panggilan ke Fonnte. Tidak pernah melempar galat, dan token tidak pernah ikut di pesannya. */
export async function panggilFonnte(token, jalur, isi = {}) {
  try {
    const r = await fetch(ALAMAT + jalur, { method: "POST", headers: { Authorization: token }, body: new URLSearchParams(isi), signal: AbortSignal.timeout(30e3) });
    const teks = await r.text();
    try {
      return JSON.parse(teks);
    } catch {
      return { status: false, reason: `HTTP ${r.status}` };
    }
  } catch {
    return { status: false, reason: "tidak bisa dihubungi" };
  }
}
/** Alasan gagal dari Fonnte, dalam bahasa yang dipahami admin. */
export function alasanFonnte(r) {
  const t = String(r?.reason || r?.detail || "tidak ada keterangan").slice(0, 120);
  if (/token/i.test(t)) return "Token Fonnte salah atau sudah diganti";
  if (/disconnect/i.test(t)) return "Nomor Fonnte sedang tidak tersambung";
  if (/quota/i.test(t)) return "Kuota Fonnte habis";
  if (/expired/i.test(t)) return "Paket Fonnte sudah berakhir";
  if (/no whatsapp group/i.test(t)) return "Nomor Fonnte belum masuk ke grup mana pun";
  return `Fonnte: ${t}`;
}

/** Galat yang pasti sama untuk semua grup, jadi sisanya tidak perlu dicoba satu per satu. */
const UNTUK_SEMUA = /^(Token|Nomor|Kuota|Paket)/;

/** Laporan yang waktunya sedang tiba. Yang kemarin ikut diperiksa, untuk jam kirim menjelang tengah malam. */
export function jadwalTiba(config, setelan, kini) {
  const perWaktu = config.jadwal === "waktu";
  const batas = BATAS_TELAT[perWaktu ? "waktu" : "harian"];
  const hari = wib(kini).tanggal;
  return [tambahHari(hari, -1), hari].flatMap((tanggal) => {
    // Setiap laporan berisi jamnya sendiri, jadi laporan yang tertahan tetap menyusul walaupun jam kirim berikutnya sudah tiba.
    return jadwalKirim(config, setelan, tanggal).filter((x) => kini >= x.pada && kini < x.pada + batas).map((x) => ({ ...x, sampai: x.pada + batas }));
  });
}

const SESI_KOSONG = { hasil: "", alasan: "", nilai: 0, catatan: "", kru: "", suhuManual: "", kontakBaru: false, nama: "", namaWa: "", nomor: "", teksAkhir: "", alasanSuhu: [], review: null };

export class Laporan {
  /**
   * setelan(), toko() daftar toko, perangkat() { kode: status WhatsApp }, daftar() penanda internal
   * pengirim() nomor pengirim laporan: { kendala(), kirim(grup, teks, id), ambilGrup() }
   * sebelumBaca() dipanggil sebelum angka dibaca, supaya chat yang masih di antrean ikut dihitung
   */
  constructor({ db, catat, setelan, toko, perangkat = () => ({}), daftar = () => ({}), pengirim, sebelumBaca = async () => {}, panggil = panggilFonnte, jam = Date.now, tidur }) {
    Object.assign(this, { db, catat, setelan, toko, perangkat, daftar, pengirim, sebelumBaca, panggil, jam });
    this.tidur = tidur || (() => new Promise((ya) => setTimeout(ya, 4000 + Math.random() * 4000))); // jeda antar grup supaya tidak terbaca sebagai kirim massal
    this.config = { ...LAPORAN_AWAL }; // diisi pemantau wtLaporan/config, diubahAt dalam milidetik
    this.status = { log: [], terkirim: {} };
    this.coba = new Map(); // "kunci|tujuan" -> { n, lagi }
    this.ditahan = new Set(); // jadwal yang sudah dicatat sedang menunggu nomor pengirim
    this.grupPada = 0;
    this.namaGrup = new Map(); // id grup -> nama, untuk riwayat kirim
    this.sibuk = false;
  }
  #ref(id) {
    return this.db.collection("wtLaporan").doc(id);
  }
  async muat() {
    const [status, grup] = await Promise.all([this.#ref("status").get(), this.#ref("grup").get()]);
    const x = status.data() || {};
    this.status = { log: x.log || [], terkirim: x.terkirim || {} };
    this.#ingatGrup(grup.data()?.daftar);
  }
  #ingatGrup(daftar) {
    this.namaGrup = new Map((Array.isArray(daftar) ? daftar : []).map((g) => [g.id, g.nama]));
  }
  async #token() {
    return String((await this.db.collection("wtRahasia").doc("fonnte").get()).data()?.token || "").trim();
  }
  /** Jalan kirimnya: { kendala: "" bila siap, kirim(grup, teks, id) → { ok, alasan, semua } }. semua = alasannya sama untuk semua grup. */
  async #jalan(lewat) {
    if (lewat !== "fonnte") {
      const p = this.pengirim();
      return { kendala: p.kendala(), kirim: (grup, teks, id) => p.kirim(grup, teks, id) };
    }
    const token = await this.#token();
    return {
      kendala: token ? "" : "Token Fonnte belum diisi",
      kirim: async (grup, teks) => {
        const r = await this.panggil(token, "/send", { target: grup, message: teks });
        const alasan = r?.status === true ? "" : alasanFonnte(r);
        return { ok: !alasan, alasan, semua: UNTUK_SEMUA.test(alasan) };
      },
    };
  }
  async #simpan(baris) {
    if (baris) this.status.log = [{ at: this.jam(), ...baris }, ...this.status.log].slice(0, MAKS_LOG);
    const batas = tambahHari(wib(this.jam()).tanggal, -3);
    for (const k of Object.keys(this.status.terkirim)) if (k.slice(0, 10) < batas) delete this.status.terkirim[k];
    for (const k of this.coba.keys()) if (k.slice(0, 10) < batas) this.coba.delete(k);
    await this.#ref("status").set(this.status).catch((e) => this.catat.warn({ err: e }, "riwayat laporan belum tersimpan"));
  }

  /* ---------- isi ---------- */
  /** Sesi hari itu dan 2 hari sebelumnya: chat yang masih menunggu, dan chat yang masuk malam sebelumnya selagi toko tutup. */
  async #sesi(tanggal) {
    await this.sebelumBaca();
    const awal = tambahHari(tanggal, -2);
    const s = await this.db.collection("wtSesi").where("tanggal", ">=", awal).where("tanggal", "<=", tanggal).get();
    return kenaliSemua(s.docs.map((d) => ({ ...SESI_KOSONG, ...d.data(), id: d.id })), this.daftar(), this.setelan());
  }
  #teks(sesi, ke, { tanggal, rentang, nilai = this.config.nilai }) {
    const umum = { sesi, tanggal, rentang, nilai: nilai === true, setelan: this.setelan(), now: this.jam() };
    if (ke === "manajemen") return teksLaporanManajemen({ ...umum, toko: this.toko(), perangkat: this.perangkat() });
    return teksLaporanToko({ ...umum, toko: this.toko().find((t) => t.kode === ke), putus: this.perangkat()[ke]?.status !== "tersambung" });
  }
  /** Nama tujuan di riwayat kirim. Rekap yang dikirim ke beberapa grup disebut dengan nama grupnya. */
  #nama({ ke, grup }) {
    if (ke !== "manajemen") {
      const t = this.toko().find((x) => x.kode === ke);
      return t?.pendek || t?.nama || ke;
    }
    const semua = grupRekap(this.config);
    if (semua.length < 2 || !semua.includes(grup)) return "Rekap semua toko";
    return `Rekap semua toko ke ${this.namaGrup.get(grup) || `grup ke-${semua.indexOf(grup) + 1}`}`;
  }
  /**
   * Tujuan kiriman: { ke, grup, tanda }. tanda = kunci catatan "sudah terkirim" dan hitungan percobaan.
   * Grup rekap yang pertama tetap memakai tanda "manajemen", supaya kiriman yang dicatat versi sebelumnya tidak terulang.
   */
  #tujuan() {
    const t = grupRekap(this.config).map((grup, i) => ({ ke: "manajemen", grup, tanda: i ? `manajemen-${grup.split("@")[0]}` : "manajemen" }));
    const { grupToko } = this.config;
    for (const x of this.toko()) if (x.aktif !== false && grupToko?.[x.kode]) t.push({ ke: x.kode, grup: grupToko[x.kode], tanda: x.kode });
    return t;
  }
  /** Belum ada yang bisa dilaporkan: WhatsApp tokonya belum ditautkan, dan belum ada chat yang pernah tercatat. */
  #kosong(ke, sesi) {
    const milik = this.toko().filter((t) => (ke === "manajemen" ? t.aktif !== false : t.kode === ke));
    return milik.every((t) => belumTaut(this.perangkat()[t.kode]) && !sesi.some((s) => s.toko === t.kode));
  }
  /** "Laporan jam 10.00, Kamis, 24 Des 2026" */
  #judul(x) {
    return `Laporan ${x.blok ? namaWaktu(x.blok, this.setelan()).toLowerCase() : `jam ${jamTitik(x.pada)}`}, ${tanggalPanjang(x.tanggal)}`;
  }

  /* ---------- otomatis ---------- */
  /** Dipanggil setiap menit. */
  async cek() {
    if (this.sibuk || !this.config.aktif) return 0;
    this.sibuk = true;
    try {
      let n = 0;
      // Laporan yang baru dinyalakan atau diubah setelah jamnya lewat menunggu jadwal berikutnya.
      for (const x of jadwalTiba(this.config, this.setelan(), this.jam())) if (!(this.config.diubahAt > x.pada)) n += await this.#kirimSemua(x);
      return n;
    } finally {
      this.sibuk = false;
    }
  }
  /** Nomor pengirimnya belum siap: ditunggu tanpa menghabiskan jatah percobaan, dan dicatat sekali supaya kelihatan di aplikasi. */
  async #tahan(x, kendala) {
    if (this.jam() < x.pada + JEDA_COBA || this.ditahan.has(x.kunci)) return 0;
    this.ditahan.add(x.kunci);
    await this.#simpan({ ok: false, teks: `${this.#judul(x)}: belum terkirim. ${kendala}. Dikirim begitu siap, paling lambat jam ${jamTitik(x.sampai)}` });
    return 0;
  }
  async #kirimSemua(x) {
    const sudah = (this.status.terkirim[x.kunci] ||= {});
    const kunci = (tanda) => `${x.kunci}|${tanda}`;
    const belum = this.#tujuan().filter(({ tanda }) => {
      const c = this.coba.get(kunci(tanda));
      return !sudah[tanda] && (!c || (c.n < MAKS_COBA && this.jam() >= c.lagi));
    });
    if (!belum.length) return 0;
    const jalan = await this.#jalan(this.config.lewat);
    if (jalan.kendala) return this.#tahan(x, jalan.kendala);
    const sesi = await this.#sesi(x.tanggal);
    // Isinya disusun sekali per laporan, jadi semua grup yang menerima rekap yang sama membaca angka dan jam yang sama.
    const isi = new Map();
    const teksUntuk = (ke) => isi.get(ke) ?? isi.set(ke, this.#teks(sesi, ke, x)).get(ke);
    const gagal = new Map(); // alasan -> nama tujuan
    const dilewati = [];
    let semua = "";
    let ok = 0;
    for (const t of belum) {
      const { ke, grup, tanda } = t;
      if (this.#kosong(ke, sesi)) {
        sudah[tanda] = this.jam();
        dilewati.push(this.#nama(t));
        continue;
      }
      let alasan = semua;
      if (!alasan) {
        if (ok || gagal.size) await this.tidur();
        const r = await jalan.kirim(grup, teksUntuk(ke), idPesan(x.kunci, ke, grup));
        if (r.ok) {
          sudah[tanda] = this.jam();
          ok++;
          await this.#simpan(); // langsung dicatat, supaya tidak terkirim dua kali bila penghubung dinyalakan ulang di tengah jalan
          continue;
        }
        alasan = r.alasan;
        if (r.semua) semua = alasan;
      }
      this.coba.set(kunci(tanda), { n: (this.coba.get(kunci(tanda))?.n || 0) + 1, lagi: this.jam() + JEDA_COBA });
      gagal.set(alasan, [...(gagal.get(alasan) || []), this.#nama(t)]);
    }
    const ringkas = (nama) => (nama.length > 4 ? `${nama.length} grup` : nama.join(", "));
    const habis = belum.every(({ tanda }) => sudah[tanda] || (this.coba.get(kunci(tanda))?.n || 0) >= MAKS_COBA);
    const teks = ok || gagal.size ? [`${ok} grup terkirim`] : [];
    for (const [alasan, nama] of gagal) teks.push(`Gagal ke ${ringkas(nama)}: ${alasan}`);
    if (gagal.size) teks.push(habis ? "Tidak dicoba lagi, kirim lewat tombol Kirim tes bila perlu" : "Dicoba lagi 5 menit lagi");
    if (dilewati.length) teks.push(`${ringkas(dilewati)} dilewati karena belum ada WhatsApp toko yang ditautkan`);
    await this.#simpan({ ok: !gagal.size, ...(ok || gagal.size ? {} : { lewati: true }), teks: `${this.#judul(x)}: ${teks.join(". ")}` });
    this.catat.info({ ok, gagal: belum.length - ok - dilewati.length, dilewati: dilewati.length }, "laporan grup dikirim");
    return ok;
  }

  /* ---------- diminta dari aplikasi ---------- */
  /** lewat dan nilai mengikuti pilihan di layar, walaupun belum disimpan, supaya yang terkirim sama dengan pratinjaunya. */
  async tes({ ke, grup, lewat = this.config.lewat, nilai = this.config.nilai }) {
    if (ke !== "manajemen" && !this.toko().some((t) => t.kode === ke)) throw new Tolak("Tokonya tidak ditemukan.");
    const jalan = await this.#jalan(lewat);
    if (jalan.kendala) throw new Tolak(`${jalan.kendala}.`);
    const tanggal = wib(this.jam()).tanggal;
    const r = await jalan.kirim(grup, this.#teks(await this.#sesi(tanggal), ke, { tanggal, rentang: rentangKini(this.config, this.setelan(), this.jam()), nilai }), idPesan("tes", randomUUID()));
    await this.#simpan({ ok: r.ok, teks: `Tes ${this.#nama({ ke, grup })}: ${r.ok ? "terkirim" : `gagal. ${r.alasan}`}` });
    if (!r.ok) throw new Tolak(`${r.alasan}.`);
    return { ok: true };
  }
  /** Daftar grup yang bisa dipilih di aplikasi. */
  simpanGrup(daftar) {
    this.#ingatGrup(daftar);
    return this.#ref("grup").set({ daftar, at: this.jam() });
  }
  /** Baca ulang daftar grup yang diikuti nomor pengirim atau nomor Fonnte. Hasilnya jumlah grup. */
  async ambilGrup({ lewat = this.config.lewat } = {}) {
    if (lewat !== "fonnte") {
      const p = this.pengirim();
      if (p.kendala()) throw new Tolak(`${p.kendala()}.`);
      return p.ambilGrup(); // hasilnya masuk lewat simpanGrup
    }
    const token = await this.#token();
    if (!token) throw new Tolak("Token Fonnte belum diisi.");
    if (this.jam() - this.grupPada > SEGARKAN_GRUP) {
      const r = await this.panggil(token, "/fetch-group");
      if (r?.status !== true) throw new Tolak(`${alasanFonnte(r)}.`);
      this.grupPada = this.jam();
    }
    const r = await this.panggil(token, "/get-whatsapp-group");
    if (r?.status !== true) throw new Tolak(`${alasanFonnte(r)}.`);
    const daftar = (Array.isArray(r.data) ? r.data : [])
      .filter((g) => POLA.grup.test(g?.id || ""))
      .map((g) => ({ id: g.id, nama: String(g.name || "Tanpa nama").replace(/\s+/g, " ").trim().slice(0, 80) }))
      .sort((a, b) => a.nama.localeCompare(b.nama))
      .slice(0, 400);
    await this.simpanGrup(daftar);
    return daftar.length;
  }
}
