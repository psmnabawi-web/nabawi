// Rata-rata waktu respon satu hari, dengan hitungan yang sama dengan laporan grup:
// chat customer yang belum dibalas ikut dirata-rata, lamanya dihitung sampai `now` di jam buka (lihat responBerjalan di shared/engine.mjs).
import { dariWib, mulaiDihitung, responBerjalan } from "../../shared/engine.mjs";

const SEHARI = 24 * 3600e3;

/**
 * Chat yang mulai dihitung di tanggal itu: chat yang masuk selagi toko tutup dihitung sejak toko buka, jadi chat semalam ikut hari berikutnya.
 * Untuk hari yang sudah lewat, chat yang belum dibalas dihitung sampai akhir hari itu.
 * Hasilnya { rata, dibalas, belum, n }: rata dalam detik, null bila belum ada chat customer.
 */
export function rataResponHari(sesi, tanggal, cariToko, setelan, now = Date.now()) {
  const dari = dariWib(tanggal, "00:00");
  const isi = sesi.filter((s) => {
    if (!Number.isFinite(s.mulai)) return s.tanggal === tanggal;
    const m = mulaiDihitung(s.mulai, cariToko(s.toko), setelan);
    return m >= dari && m < dari + SEHARI;
  });
  return responBerjalan(isi, cariToko, setelan, Math.min(now, dari + SEHARI));
}
