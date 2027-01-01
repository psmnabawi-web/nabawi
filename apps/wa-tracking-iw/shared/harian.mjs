// Angka harian untuk rekap pagi dan kartu rata-rata respon: rata-rata waktu respon per toko per hari.
// Hitungannya sama dengan laporan grup (responBerjalan): chat customer yang belum dibalas ikut dirata-rata.
// Untuk hari yang sudah lewat, yang belum dibalas dihitung sampai toko tutup hari itu, jadi angka sebuah hari tidak membesar terus.
import { daftarTanggal, dariWib, mulaiDihitung, responBerjalan, tambahHari, wib } from "./engine.mjs";
import { MULAI_PAKAI } from "./defaults.mjs";

const SEHARI = 24 * 3600e3;

export const pencariToko = (toko) => {
  const cari = new Map(toko.map((t) => [t.kode, t]));
  return (kode) => cari.get(kode);
};
/** Tanggal sebuah chat dihitung: chat yang masuk selagi toko tutup ikut hari toko buka berikutnya, sama dengan cara waktu respon dihitung. */
export function tanggalHitung(s, cariToko, setelan) {
  return Number.isFinite(s.mulai) ? wib(mulaiDihitung(s.mulai, cariToko(s.toko), setelan)).tanggal : s.tanggal;
}
/** Saat hitungan sebuah hari berhenti: sekarang bila harinya masih berjalan, selain itu akhir hari itu. */
const batasHari = (tanggal, now) => Math.min(now, dariWib(tanggal, "00:00") + SEHARI);
/**
 * Rata-rata waktu respon satu hari. Hasilnya { rata, dibalas, belum, n }: rata dalam detik jam buka, null bila belum ada chat customer.
 */
export function rataResponHari(sesi, tanggal, cariToko, setelan, now = Date.now()) {
  const isi = sesi.filter((s) => tanggalHitung(s, cariToko, setelan) === tanggal);
  return responBerjalan(isi, cariToko, setelan, batasHari(tanggal, now));
}

/**
 * Rentang grafik tren untuk laporan hari `hari`: bulan berjalan, dari tanggal 1 sampai hari itu.
 * Di bulan aplikasi mulai dipakai dan bulan sesudahnya, rentangnya dimulai dari hari aplikasi dipakai, supaya trennya tidak terputus di awal bulan.
 */
export function rentangTren(hari, pakai = MULAI_PAKAI) {
  const bulanPakai = pakai.slice(0, 7);
  const bulanSesudah = tambahHari(`${bulanPakai}-28`, 7).slice(0, 7);
  const awal = [bulanPakai, bulanSesudah].includes(hari.slice(0, 7)) ? pakai : `${hari.slice(0, 7)}-01`;
  return { dari: awal > hari ? hari : awal, sampai: hari, sejakPakai: awal === pakai && awal <= hari };
}

const gabung = (daftar) => {
  let n = 0, total = 0, dibalas = 0, belum = 0;
  for (const x of daftar) {
    if (!x.n) continue;
    n += x.n;
    total += x.rata * x.n;
    dibalas += x.dibalas;
    belum += x.belum;
  }
  return { rata: n ? total / n : null, dibalas, belum, n };
};
/**
 * Rata-rata respon harian setiap toko untuk rentang grafik tren yang berakhir di `hari`.
 * `sesi` harus memuat chat sejak sehari sebelum rentangnya. Hasilnya:
 *   { dari, sampai, sejakPakai, tanggal: [..], toko: [{ kode, nama, warna, harian: [{ rata, n, .. }], periode, akhir }], semua: { harian, periode, akhir } }
 * periode = seluruh rentang (dirata-rata per chat, bukan per hari), akhir = hari terakhir.
 */
export function angkaTren({ toko, sesi, setelan, hari, now = Date.now(), pakai = MULAI_PAKAI }) {
  const aktif = toko.filter((t) => t.aktif !== false);
  const cari = pencariToko(aktif);
  const rentang = rentangTren(hari, pakai);
  const tanggal = daftarTanggal(rentang.dari, rentang.sampai);
  const urut = new Map(tanggal.map((t, i) => [t, i]));
  const per = new Map(aktif.map((t) => [t.kode, tanggal.map(() => [])]));
  for (const s of sesi) {
    const i = per.has(s.toko) ? urut.get(tanggalHitung(s, cari, setelan)) : undefined;
    if (i !== undefined) per.get(s.toko)[i].push(s);
  }
  const baris = aktif.map((t) => {
    const harian = per.get(t.kode).map((isi, i) => responBerjalan(isi, cari, setelan, batasHari(tanggal[i], now)));
    return { kode: t.kode, nama: t.pendek || t.nama, warna: t.warna || "", harian, periode: gabung(harian), akhir: harian.at(-1) };
  });
  const harian = tanggal.map((_, i) => gabung(baris.map((b) => b.harian[i])));
  return { ...rentang, tanggal, toko: baris, semua: { harian, periode: gabung(harian), akhir: harian.at(-1) } };
}
