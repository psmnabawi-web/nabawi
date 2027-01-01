// Buku kontak satu HP toko: nama yang disimpan kru di HP, dan nama yang ditulis orangnya sendiri di WhatsApp.
// Disimpan di disk mesin penghubung, bukan di database. Hanya nama orang yang pernah chat yang ikut naik ke database.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const MIRIP_NOMOR = /^[+~\d\s().\-\u2010-\u2015\u2022\u2219*]+$/;
export const rapikanNama = (s) => {
  const t = String(s || "").replace(/\s+/g, " ").trim().slice(0, 60);
  return !t || MIRIP_NOMOR.test(t) ? "" : t;
};

export class BukuKontak {
  /** saatGanti(kunci) dipanggil bila nama orang yang pernah chat berubah. */
  constructor({ berkas = "", saatGanti = () => {}, catat }) {
    this.berkas = berkas;
    this.saatGanti = saatGanti;
    this.catat = catat;
    this.isi = new Map(); // kunci -> [nama di HP toko, nama WhatsApp, pernah chat]
    this.jadwal = null;
    if (berkas && existsSync(berkas))
      try {
        this.isi = new Map(Object.entries(JSON.parse(readFileSync(berkas, "utf8"))));
      } catch (e) {
        catat?.warn({ err: e.message }, "buku kontak rusak, dimulai dari kosong");
      }
  }
  ambil(kunci) {
    const [disimpan = "", wa = ""] = this.isi.get(kunci) || [];
    return { disimpan, wa };
  }
  /** Nama yang dipakai aplikasi: nama di HP toko, atau nama WhatsApp bila nomornya tidak disimpan. */
  nama(kunci) {
    const { disimpan, wa } = this.ambil(kunci);
    return { nama: disimpan || wa, namaWa: wa };
  }
  catatNama(kunci, { disimpan, wa } = {}) {
    if (!kunci) return false;
    const lama = this.isi.get(kunci) || ["", "", 0];
    const baru = [rapikanNama(disimpan) || lama[0], rapikanNama(wa) || lama[1], lama[2] || 0];
    if (baru[0] === lama[0] && baru[1] === lama[1]) return false;
    this.isi.set(kunci, baru);
    this.#simpanNanti();
    if (baru[2]) this.saatGanti(kunci);
    return true;
  }
  pernahChat(kunci) {
    return !!this.isi.get(kunci)?.[2];
  }
  tandaiPernahChat(kunci) {
    const lama = this.isi.get(kunci) || ["", "", 0];
    if (lama[2]) return;
    this.isi.set(kunci, [lama[0], lama[1], 1]);
    this.#simpanNanti();
  }
  /** Nomor yang tadinya tersembunyi sekarang diketahui: namanya ikut pindah. */
  pindah(dari, ke) {
    const lama = this.isi.get(dari);
    if (!lama || dari === ke) return;
    const baru = this.isi.get(ke) || ["", "", 0];
    this.isi.set(ke, [baru[0] || lama[0], baru[1] || lama[1], baru[2] || lama[2]]);
    this.#simpanNanti();
  }
  #simpanNanti() {
    if (!this.berkas || this.jadwal) return;
    this.jadwal = setTimeout(() => this.simpan(), 4000);
    this.jadwal.unref?.();
  }
  simpan() {
    clearTimeout(this.jadwal);
    this.jadwal = null;
    if (!this.berkas) return;
    try {
      writeFileSync(`${this.berkas}.baru`, JSON.stringify(Object.fromEntries(this.isi)), { mode: 0o600 });
      renameSync(`${this.berkas}.baru`, this.berkas);
    } catch (e) {
      this.catat?.error({ err: e.message }, "buku kontak tidak bisa disimpan");
    }
  }
  /** HP toko dilepas: buku kontaknya ikut dihapus dari mesin ini. */
  hapus() {
    clearTimeout(this.jadwal);
    this.jadwal = null;
    this.isi.clear();
    if (this.berkas) rmSync(this.berkas, { force: true });
  }
}
