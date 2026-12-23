// Laporan ke grup WhatsApp lewat Fonnte: dikirim nomor Fonnte, bukan nomor toko.
// Teksnya dibuat mesin yang sama dengan pratinjau di aplikasi (shared/laporan.mjs), jadi isinya selalu sama.
import { dariWib, kenaliSemua, namaWaktu, tambahHari, wib } from "../../shared/engine.mjs";
import { LAPORAN_AWAL, POLA } from "../../shared/defaults.mjs";
import { tanggalPanjang, teksLaporanManajemen, teksLaporanToko } from "../../shared/laporan.mjs";
import { Tolak } from "./galat.mjs";

const MENIT = 60e3;
const ALAMAT = "https://api.fonnte.com";
const BATAS_TELAT = { harian: 180 * MENIT, waktu: 120 * MENIT }; // penghubung baru menyala lagi: laporan yang telat lebih dari ini tidak dikirim
const SETELAH_WAKTU = 10 * MENIT; // laporan per waktu dikirim 10 menit setelah waktunya selesai, supaya chat terakhir sempat dibalas
const MAKS_COBA = 3;
const JEDA_COBA = 5 * MENIT;
const MAKS_LOG = 25;
const SEGARKAN_GRUP = 10 * MENIT; // menurut Fonnte, terlalu sering memperbarui daftar grup bisa membuat nomornya diblokir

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
  const hari = wib(kini).tanggal;
  const hasil = [];
  for (const tanggal of [tambahHari(hari, -1), hari]) {
    const daftar =
      config.jadwal === "waktu"
        ? (setelan.waktu || []).map((w) => ({ blok: w.kode, pada: dariWib(tanggal, w.selesai) + SETELAH_WAKTU, batas: BATAS_TELAT.waktu }))
        : [{ blok: "", pada: dariWib(tanggal, POLA.jam.test(config.jam) ? config.jam : LAPORAN_AWAL.jam), batas: BATAS_TELAT.harian }];
    for (const { batas, ...x } of daftar) if (kini >= x.pada && kini < x.pada + batas) hasil.push({ kunci: `${tanggal}_${x.blok || "harian"}`, tanggal, ...x });
  }
  return hasil;
}

const SESI_KOSONG = { hasil: "", alasan: "", nilai: 0, catatan: "", kru: "", suhuManual: "", kontakBaru: false, nama: "", namaWa: "", nomor: "", teksAkhir: "", alasanSuhu: [], review: null };

export class Laporan {
  /**
   * setelan(), toko() daftar toko, perangkat() { kode: status WhatsApp }, daftar() penanda internal
   * sebelumBaca() dipanggil sebelum angka dibaca, supaya chat yang masih di antrean ikut dihitung
   */
  constructor({ db, catat, setelan, toko, perangkat = () => ({}), daftar = () => ({}), sebelumBaca = async () => {}, panggil = panggilFonnte, jam = Date.now, tidur }) {
    Object.assign(this, { db, catat, setelan, toko, perangkat, daftar, sebelumBaca, panggil, jam });
    this.tidur = tidur || (() => new Promise((ya) => setTimeout(ya, 4000 + Math.random() * 4000))); // jeda antar grup supaya tidak terbaca sebagai kirim massal
    this.config = { ...LAPORAN_AWAL }; // diisi pemantau wtLaporan/config, diubahAt dalam milidetik
    this.status = { log: [], terkirim: {} };
    this.coba = new Map(); // "kunci|tujuan" -> { n, lagi }
    this.grupPada = 0;
    this.sibuk = false;
  }
  #ref(id) {
    return this.db.collection("wtLaporan").doc(id);
  }
  async muat() {
    const x = (await this.#ref("status").get()).data() || {};
    this.status = { log: x.log || [], terkirim: x.terkirim || {} };
  }
  async #token() {
    return String((await this.db.collection("wtRahasia").doc("fonnte").get()).data()?.token || "").trim();
  }
  async #simpan(baris) {
    if (baris) this.status.log = [{ at: this.jam(), ...baris }, ...this.status.log].slice(0, MAKS_LOG);
    const batas = tambahHari(wib(this.jam()).tanggal, -3);
    for (const k of Object.keys(this.status.terkirim)) if (k.slice(0, 10) < batas) delete this.status.terkirim[k];
    for (const k of this.coba.keys()) if (k.slice(0, 10) < batas) this.coba.delete(k);
    await this.#ref("status").set(this.status).catch((e) => this.catat.warn({ err: e }, "riwayat laporan belum tersimpan"));
  }

  /* ---------- isi ---------- */
  /** Sesi sejak awal bulan, minimal 2 hari ke belakang supaya chat yang masih menunggu ikut terbaca di awal bulan. */
  async #sesi(tanggal) {
    await this.sebelumBaca();
    const awal = [`${tanggal.slice(0, 7)}-01`, tambahHari(tanggal, -2)].sort()[0];
    const s = await this.db.collection("wtSesi").where("tanggal", ">=", awal).where("tanggal", "<=", tanggal).get();
    return kenaliSemua(s.docs.map((d) => ({ ...SESI_KOSONG, ...d.data(), id: d.id })), this.daftar(), this.setelan());
  }
  #teks(sesi, ke, { tanggal, blok }) {
    const umum = { sesi, tanggal, blok, setelan: this.setelan(), now: this.jam() };
    if (ke === "manajemen") return teksLaporanManajemen({ ...umum, toko: this.toko(), perangkat: this.perangkat() });
    return teksLaporanToko({ ...umum, toko: this.toko().find((t) => t.kode === ke), putus: this.perangkat()[ke]?.status !== "tersambung" });
  }
  #nama(ke) {
    if (ke === "manajemen") return "Manajemen";
    const t = this.toko().find((x) => x.kode === ke);
    return t?.pendek || t?.nama || ke;
  }
  #tujuan() {
    const { grupManajemen, grupToko } = this.config;
    const t = grupManajemen ? [{ ke: "manajemen", grup: grupManajemen }] : [];
    for (const x of this.toko()) if (x.aktif !== false && grupToko?.[x.kode]) t.push({ ke: x.kode, grup: grupToko[x.kode] });
    return t;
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
  async #kirimSemua(x) {
    const sudah = (this.status.terkirim[x.kunci] ||= {});
    const kunci = (ke) => `${x.kunci}|${ke}`;
    const belum = this.#tujuan().filter(({ ke }) => {
      const c = this.coba.get(kunci(ke));
      return !sudah[ke] && (!c || (c.n < MAKS_COBA && this.jam() >= c.lagi));
    });
    if (!belum.length) return 0;
    const token = await this.#token();
    const sesi = token ? await this.#sesi(x.tanggal) : [];
    const gagal = new Map(); // alasan -> nama tujuan
    let semua = token ? "" : "Token Fonnte belum diisi";
    let ok = 0;
    for (const [i, { ke, grup }] of belum.entries()) {
      let alasan = semua;
      if (!alasan) {
        if (i) await this.tidur();
        const r = await this.panggil(token, "/send", { target: grup, message: this.#teks(sesi, ke, x) });
        if (r?.status === true) {
          sudah[ke] = this.jam();
          ok++;
          await this.#simpan(); // langsung dicatat, supaya tidak terkirim dua kali bila penghubung dinyalakan ulang di tengah jalan
          continue;
        }
        alasan = alasanFonnte(r);
        if (UNTUK_SEMUA.test(alasan)) semua = alasan;
      }
      this.coba.set(kunci(ke), { n: (this.coba.get(kunci(ke))?.n || 0) + 1, lagi: this.jam() + JEDA_COBA });
      gagal.set(alasan, [...(gagal.get(alasan) || []), this.#nama(ke)]);
    }
    const habis = belum.every(({ ke }) => sudah[ke] || (this.coba.get(kunci(ke))?.n || 0) >= MAKS_COBA);
    const teks = [`Laporan ${x.blok ? `${namaWaktu(x.blok, this.setelan()).toLowerCase()} ` : ""}${tanggalPanjang(x.tanggal)}: ${ok} grup terkirim`];
    for (const [alasan, nama] of gagal) teks.push(`Gagal ke ${nama.length > 4 ? `${nama.length} grup` : nama.join(", ")}: ${alasan}`);
    if (gagal.size) teks.push(habis ? "Tidak dicoba lagi, kirim lewat tombol tes bila perlu" : "Dicoba lagi 5 menit lagi");
    await this.#simpan({ ok: !gagal.size, teks: teks.join(". ") });
    this.catat.info({ ok, gagal: belum.length - ok }, "laporan grup dikirim");
    return ok;
  }

  /* ---------- diminta dari aplikasi ---------- */
  async tes({ ke, grup }) {
    if (ke !== "manajemen" && !this.toko().some((t) => t.kode === ke)) throw new Tolak("Tokonya tidak ditemukan.");
    const token = await this.#token();
    if (!token) throw new Tolak("Token Fonnte belum diisi.");
    const tanggal = wib(this.jam()).tanggal;
    const r = await this.panggil(token, "/send", { target: grup, message: this.#teks(await this.#sesi(tanggal), ke, { tanggal, blok: "" }) });
    const ok = r?.status === true;
    await this.#simpan({ ok, teks: `Tes laporan ${this.#nama(ke)}: ${ok ? "terkirim" : `gagal. ${alasanFonnte(r)}`}` });
    if (!ok) throw new Tolak(`${alasanFonnte(r)}.`);
    return { ok: true };
  }
  /** Daftar grup yang diikuti nomor Fonnte, untuk pilihan grup tujuan. */
  async ambilGrup() {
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
    await this.#ref("grup").set({ daftar });
    return daftar.length;
  }
}
