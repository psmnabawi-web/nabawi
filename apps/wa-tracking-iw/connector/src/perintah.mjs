// Perintah dari aplikasi (koleksi wtPerintah). Aturan akses database sudah menyaring siapa yang boleh menulis,
// di sini diperiksa sekali lagi dari data pengguna terbaru sebelum dijalankan.
import { FieldValue } from "firebase-admin/firestore";
import { nomorSah } from "../../shared/engine.mjs";
import { KODE_PENGIRIM, POLA } from "../../shared/defaults.mjs";
import { Tolak, ms } from "./galat.mjs";

const BASI = 2 * 60e3; // perintah yang tertahan lebih lama dari ini tidak dijalankan, orangnya sudah melihat pesan gagal
const HARI = 24 * 3600e3;
const PERANGKAT = new Set(["taut-qr", "taut-kode", "batal-taut", "sambung", "putus"]);
// Akun toko dipakai bersama di HP semua toko, jadi tidak bisa memutus. taut-benar dan taut-salah hanya untuk sambungan yang baru dibuatnya.
const AKUN_TOKO = new Set(["taut-qr", "taut-kode", "batal-taut", "sambung", "taut-benar", "taut-salah"]);
const ADMIN = new Set(["hitung-ulang", "grup", "tes-laporan", "hapus-pengguna", "sandi"]);

/** Alasan perintah ini ditolak, atau "" bila boleh. */
export function periksa(p, orang, { toko, kini }) {
  if (kini - ms(p.at) > BASI) return "Perintah ini sudah terlalu lama menunggu. Ulangi dari aplikasi.";
  if (!orang || orang.aktif !== true || orang.gantiPassword !== false) return "Akun ini tidak aktif.";
  if (PERANGKAT.has(p.jenis) || AKUN_TOKO.has(p.jenis)) {
    if (p.toko === KODE_PENGIRIM) {
      if (orang.peran !== "admin" || !PERANGKAT.has(p.jenis)) return "Nomor pengirim laporan hanya bisa diatur admin.";
    } else {
      const boleh = orang.peran === "penaut" ? AKUN_TOKO.has(p.jenis) : PERANGKAT.has(p.jenis) && ["admin", "leader"].includes(orang.peran) && (orang.toko === "ALL" || (orang.toko || []).includes(p.toko));
      if (!boleh) return "Akun ini tidak boleh mengatur WhatsApp toko ini.";
      const t = toko(p.toko);
      if (!t) return "Tokonya tidak ditemukan.";
      if (t.aktif === false && !["putus", "batal-taut"].includes(p.jenis)) return "Toko ini sedang tidak aktif. Aktifkan dulu di menu Toko.";
    }
    if (p.jenis === "taut-kode" && !nomorSah(p.nomor || "")) return "Nomor WhatsApp-nya belum benar.";
    return "";
  }
  if (!ADMIN.has(p.jenis)) return "Perintah ini tidak dikenal. Muat ulang aplikasinya.";
  if (orang.peran !== "admin") return "Perintah ini hanya untuk admin.";
  if (["hapus-pengguna", "sandi"].includes(p.jenis) && (typeof p.sasaran !== "string" || !/^[\w-]{8,128}$/.test(p.sasaran))) return "Akunnya tidak ditemukan.";
  if (p.jenis === "hapus-pengguna" && p.sasaran === p.uid) return "Akun sendiri tidak bisa dihapus.";
  if (p.jenis === "sandi" && (typeof p.sandi !== "string" || p.sandi.length < 8 || p.sandi.length > 72)) return "Kata sandi minimal 8 karakter.";
  if (["grup", "tes-laporan"].includes(p.jenis) && ![undefined, "nomor", "fonnte"].includes(p.lewat)) return "Cara kirimnya tidak dikenal. Muat ulang aplikasinya.";
  if (p.jenis === "tes-laporan" && !POLA.grup.test(p.grup || "")) return "Pilih grup tujuannya dulu.";
  return "";
}

export class Perintah {
  /** orang(uid) → isi wtPengguna, toko(kode) → isi wtToko, kerja = { jenis: async (perintah) => hasil } */
  constructor({ db, catat, orang, toko, kerja, jam = Date.now }) {
    Object.assign(this, { db, catat, orang, toko, kerja, jam });
    this.berjalan = new Map(); // id -> janji
  }
  /** Dipanggil untuk setiap dokumen berstatus baru. Boleh dipanggil dua kali untuk dokumen yang sama. */
  terima(ref) {
    if (this.berjalan.has(ref.id)) return this.berjalan.get(ref.id);
    const p = this.#jalankan(ref)
      .catch((e) => this.catat.error({ err: e }, "perintah tidak bisa diproses"))
      .finally(() => this.berjalan.delete(ref.id));
    this.berjalan.set(ref.id, p);
    return p;
  }
  async #jalankan(ref) {
    // Diambil sekali saja, dan kata sandinya langsung hilang dari database.
    const p = await this.db.runTransaction(async (t) => {
      const d = await t.get(ref);
      const x = d.data();
      if (x?.status !== "baru") return null;
      t.update(ref, { status: "jalan", ...("sandi" in x ? { sandi: FieldValue.delete() } : {}) });
      return x;
    });
    if (!p) return;
    let jawab;
    try {
      const tolak = periksa(p, this.orang(p.uid), { toko: this.toko, kini: this.jam() });
      if (tolak) throw new Tolak(tolak);
      jawab = { status: "selesai", hasil: { ok: true, ...((await this.kerja[p.jenis](p)) || {}) } };
      this.catat.info({ jenis: p.jenis, toko: p.toko || undefined }, "perintah selesai");
    } catch (e) {
      const boleh = e instanceof Tolak;
      this.catat.warn({ jenis: p.jenis, toko: p.toko || undefined, err: e }, "perintah gagal");
      jawab = { status: "gagal", galat: boleh ? e.message : "Penghubung gagal menjalankannya. Coba lagi beberapa saat lagi." };
    }
    // Orangnya bisa saja sudah membatalkan dan menghapus dokumennya.
    await ref.update(jawab).catch((e) => e.code !== 5 && Promise.reject(e));
  }
  /** Dokumen perintah lama tidak perlu disimpan. */
  async bersihkan() {
    let n = 0;
    for (;;) {
      const s = await this.db.collection("wtPerintah").where("at", "<", new Date(this.jam() - HARI)).limit(200).select().get();
      if (s.empty) return n;
      const b = this.db.batch();
      for (const d of s.docs) b.delete(d.ref);
      await b.commit();
      n += s.size;
      if (s.size < 200) return n;
    }
  }
  selesai() {
    return Promise.allSettled([...this.berjalan.values()]);
  }
}
