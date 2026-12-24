// Mengenali nomor internal tanpa diketik orang: nomor WhatsApp setiap toko, nomor pengirim laporan, dan anggota grup WhatsApp internal.
// Nomor yang chat ke banyak toko atau hampir setiap hari dicatat juga, tetapi hanya masuk "Perlu dicek".
// Hasilnya ditulis ke wtInternal/otomatis (dibaca aplikasi) dan wtInternal/grup (daftar grup untuk dipilih admin).
import { kataKena, tebakBagian } from "../../shared/engine.mjs";
import { MIN_SERING } from "./alur.mjs";

const MAKS_ANGGOTA = 200; // ASUMSI: grup yang lebih besar dari ini biasanya komunitas, bukan tim. Admin tetap bisa menyalakannya
const MAKS_NOMOR = 6000;
const MAKS_GRUP = 400;
// Nama grup yang berisi customer, walaupun beberapa toko ada di dalamnya.
const GRUP_CUSTOMER = ["promo*", "member*", "mitra*", "komunitas*", "reseller*", "grosir*", "tukang*", "customer*", "costumer*", "pelanggan*", "langganan*", "pembeli*", "konsumen*", "kontraktor*", "proyek*", "warga*", "alumni*", "keluarga*", "arisan*"];

/** Apakah grup ini internal menurut penghubung. Pilihan admin selalu menang. */
export function grupInternal({ nama, anggota, toko }, setelan) {
  if (kataKena(nama, GRUP_CUSTOMER) || kataKena(nama, setelan.kataNamaCustomer)) return false;
  if (anggota > MAKS_ANGGOTA) return false;
  if (toko.length >= 2) return true;
  const kata = kataKena(nama, setelan.kataNamaInternal);
  if (!kata) return false;
  // "IW" saja belum cukup: grup "IW - Pak Budi" bisa berisi customer. Harus ada kata tim seperti SCM, kru, gudang, atau admin.
  return !/^(iw|inti ?warna)$/.test(kata) || !!tebakBagian(nama);
}

export class DaftarInternal {
  constructor({ db, catat, setelan, namaToko = () => ({}), jeda = 4000 }) {
    Object.assign(this, { db, catat, setelan, namaToko, jeda });
    this.manual = { isi: {}, customer: {} };
    this.pilihan = {};
    this.tokoIw = {};
    this.pengirim = []; // nomor yang mengirim laporan ke grup, termasuk alamat tersembunyinya
    this.multi = {}; // nomor -> chat ke berapa toko dalam 30 hari
    this.sering = {}; // nomor -> berapa kali chat dengan toko yang paling sering, dalam 30 hari
    this.perToko = new Map(); // kode -> [{ id, nama, jumlah, anggota: [[kunci, …], …] }], hanya dari HP yang sudah menyala
    this.lama = { grup: {}, daftar: [] }; // hasil sebelum penghubung dinyalakan ulang, dipakai sampai HP toko itu melapor lagi
    this.tertulis = {};
    this.jadwal = null;
  }
  #ref(id) {
    return this.db.collection("wtInternal").doc(id);
  }
  async muat() {
    const [otomatis, grup] = await Promise.all([this.#ref("otomatis").get(), this.#ref("grup").get()]);
    const o = otomatis.data() || {};
    this.tokoIw = o.tokoIw || {};
    this.pengirim = o.pengirim || [];
    this.multi = o.multi || {};
    this.sering = o.sering || {};
    this.lama = { grup: o.grup || {}, daftar: grup.data()?.daftar || [] };
    this.tertulis = { otomatis: rapi({ tokoIw: this.tokoIw, ...this.#isiPengirim(), grup: this.lama.grup, multi: this.multi, sering: this.sering }), grup: rapi({ daftar: this.lama.daftar }) };
  }

  /* ---------- sumber ---------- */
  /** Nomor WhatsApp yang dipakai toko ini. Nomor lamanya dilepas bila toko berganti nomor. */
  aturNomorToko(kode, kunci) {
    const baru = kunci.filter(Boolean);
    if (!baru.length) return;
    const ada = Object.keys(this.tokoIw).filter((n) => this.tokoIw[n] === kode);
    if (ada.length === baru.length && baru.every((n) => ada.includes(n))) return;
    for (const n of ada) delete this.tokoIw[n];
    for (const n of baru) this.tokoIw[n] = kode;
    this.simpanNanti();
  }
  /** Nomor pengirim laporan juga bukan customer. Bila berganti nomor, yang lama dilepas. */
  aturPengirim(kunci) {
    const baru = kunci.filter(Boolean).sort();
    if (!baru.length || baru.join() === this.pengirim.join()) return;
    this.pengirim = baru;
    this.simpanNanti();
  }
  #isiPengirim() {
    return this.pengirim.length ? { pengirim: this.pengirim } : {};
  }
  /** Grup di HP satu toko: [{ id, nama, anggota: [[kunci nomor, kunci tersembunyi], …] }]. */
  aturGrup(kode, daftar) {
    this.perToko.set(kode, daftar.map((g) => ({ id: g.id, nama: String(g.nama || "").replace(/\s+/g, " ").trim().slice(0, 80) || "Tanpa nama", anggota: g.anggota })));
    this.simpanNanti();
  }
  aturBanyak(nomor, jumlahToko) {
    if (this.tokoIw[nomor]) return;
    if ((this.multi[nomor] || 0) === jumlahToko || (jumlahToko < 2 && !this.multi[nomor])) return;
    if (jumlahToko < 2) delete this.multi[nomor];
    else this.multi[nomor] = jumlahToko;
    this.simpanNanti();
  }
  /** tepat = hasil hitungan ulang harian. Selain itu hanya angka yang lebih besar yang dipakai, karena yang dilaporkan baru satu toko. */
  aturSering(nomor, jumlahChat, { tepat = false } = {}) {
    const lama = this.sering[nomor] || 0;
    const pasti = this.tokoIw[nomor] || this.manual.isi[nomor] || this.manual.customer[nomor];
    const baru = pasti || jumlahChat < MIN_SERING ? (tepat || pasti ? 0 : lama) : tepat ? jumlahChat : Math.max(lama, jumlahChat);
    if (baru === lama) return;
    if (baru) this.sering[nomor] = baru;
    else delete this.sering[nomor];
    this.simpanNanti();
  }

  /* ---------- hasil ---------- */
  /** Semua grup dari semua HP toko, digabung per grup. */
  #gabungGrup() {
    const m = new Map();
    for (const [kode, daftar] of this.perToko)
      for (const g of daftar) {
        if (!m.has(g.id)) m.set(g.id, { id: g.id, nama: g.nama, toko: new Set(), orang: [] });
        const x = m.get(g.id);
        x.toko.add(kode);
        if (g.anggota.length > x.orang.length) x.orang = g.anggota;
      }
    for (const x of m.values()) for (const orang of x.orang) for (const n of orang) if (this.tokoIw[n]) x.toko.add(this.tokoIw[n]);
    return m;
  }
  susun() {
    const setelan = this.setelan();
    const grup = [];
    const anggota = {};
    const calon = [];
    const segar = this.#gabungGrup();
    for (const g of segar.values()) {
      const x = { id: g.id, nama: g.nama, anggota: g.orang.length, toko: [...g.toko].sort() };
      x.otomatis = grupInternal(x, setelan);
      grup.push(x);
      if (this.pilihan[g.id] ?? x.otomatis) calon.push({ nama: g.nama, n: g.orang.length, kunci: g.orang.flat() });
    }
    // HP toko yang belum menyala lagi: pakai catatan terakhirnya, supaya kru tidak mendadak dihitung customer.
    for (const g of this.lama.daftar) {
      if (segar.has(g.id) || (g.toko || []).some((k) => this.perToko.has(k))) continue;
      grup.push(g);
      if (this.pilihan[g.id] ?? g.otomatis) calon.push({ nama: g.nama, n: g.anggota, kunci: Object.keys(this.lama.grup).filter((n) => this.lama.grup[n] === g.nama) });
    }
    // Orang yang ada di beberapa grup memakai grup yang paling menjelaskan bagiannya, lalu yang paling kecil.
    calon.sort((a, b) => !!tebakBagian(b.nama) - !!tebakBagian(a.nama) || a.n - b.n);
    let n = 0;
    for (const g of calon)
      for (const k of g.kunci) {
        if (anggota[k] || this.tokoIw[k] || n >= MAKS_NOMOR) continue;
        anggota[k] = g.nama;
        n++;
      }
    grup.sort((a, b) => b.toko.length - a.toko.length || a.nama.localeCompare(b.nama));
    // Kru yang sudah dikenali dari grupnya tidak perlu ikut di daftar yang sering chat.
    const sering = Object.fromEntries(Object.entries(this.sering).filter(([k]) => !anggota[k] && !this.tokoIw[k]));
    return { otomatis: { tokoIw: this.tokoIw, ...this.#isiPengirim(), grup: anggota, multi: this.multi, sering }, grup: { daftar: grup.slice(0, MAKS_GRUP) } };
  }
  /** Bentuk yang dipakai kenaliSemua, sama persis dengan yang dipakai web. */
  untukKenali() {
    const { otomatis } = this.susun();
    return { isi: this.manual.isi, customer: this.manual.customer, ...otomatis, namaToko: this.namaToko() };
  }

  /* ---------- menulis ---------- */
  simpanNanti() {
    if (this.jadwal) return;
    this.jadwal = setTimeout(() => this.simpan().catch((e) => { this.catat.error({ err: e.message }, "daftar nomor internal belum tersimpan"); this.simpanNanti(); }), this.jeda);
    this.jadwal.unref?.();
  }
  async simpan() {
    clearTimeout(this.jadwal);
    this.jadwal = null;
    const isi = this.susun();
    for (const id of ["otomatis", "grup"]) {
      const teks = rapi(isi[id]);
      if (teks === this.tertulis[id]) continue; // setiap tulisan dibaca semua layar yang terbuka, jadi hanya bila berubah
      await this.#ref(id).set(isi[id]);
      this.tertulis[id] = teks;
    }
  }
}

/** Teks yang sama untuk isi yang sama, apa pun urutan kuncinya. */
function rapi(x) {
  return JSON.stringify(x, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
}
