// Angka harian untuk rekap pagi dan kartu rata-rata respon: rata-rata waktu respon per toko per hari.
// Hitungannya sama dengan laporan grup (responBerjalan): chat customer yang belum dibalas ikut dirata-rata.
// Untuk hari yang sudah lewat, yang belum dibalas dihitung sampai toko tutup hari itu, jadi angka sebuah hari tidak berubah lagi.
import { daftarTanggal, dariWib, detikBuka, mulaiDihitung, rekap, responBerjalan, tambahHari, wib } from "./engine.mjs";
import { MULAI_PAKAI } from "./defaults.mjs";

const SEHARI = 24 * 3600e3;
const MIN_HARI = 7; // tren tidak pernah lebih pendek dari ini, supaya di awal bulan gambarnya tidak tinggal satu atau dua hari

export const pencariToko = (toko) => {
  const cari = new Map(toko.map((t) => [t.kode, t]));
  return (kode) => cari.get(kode);
};
/** Tanggal sebuah chat dihitung: chat yang masuk selagi toko tutup ikut hari toko buka berikutnya, sama dengan cara waktu respon dihitung. */
export function tanggalHitung(s, cariToko, setelan) {
  return Number.isFinite(s.mulai) ? wib(mulaiDihitung(s.mulai, cariToko(s.toko), setelan)).tanggal : s.tanggal;
}
/**
 * Rata-rata respon chat yang dihitung di satu tanggal. Hari yang masih berjalan: sama dengan laporan grup saat itu.
 * Hari yang sudah lewat: seperti keadaannya waktu toko tutup hari itu. Chat yang baru dibalas hari berikutnya, termasuk yang balasannya
 * tercatat di chat berikutnya, dihitung belum dibalas sampai toko tutup. Jadi angka sebuah tanggal sama dengan laporan sore hari itu,
 * dan tidak berubah lagi sesudahnya.
 */
function responSatuHari(isi, tanggal, cariToko, setelan, now) {
  const akhir = dariWib(tanggal, "00:00") + SEHARI;
  if (now <= akhir) return responBerjalan(isi, cariToko, setelan, now);
  const waktuTutup = isi.map((s) => {
    if (!Number.isFinite(s.respon)) return s.dilanjutkan ? { ...s, dilanjutkan: false } : s;
    return s.respon <= detikBuka(s.mulai, akhir, cariToko(s.toko), setelan) ? s : { ...s, respon: null, menunggu: true, menungguSejak: s.mulai, dilanjutkan: false };
  });
  return responBerjalan(waktuTutup, cariToko, setelan, akhir);
}
/**
 * Rata-rata waktu respon satu hari. Hasilnya { rata, dibalas, belum, n }: rata dalam detik jam buka, null bila belum ada chat customer.
 */
export function rataResponHari(sesi, tanggal, cariToko, setelan, now = Date.now()) {
  const isi = sesi.filter((s) => tanggalHitung(s, cariToko, setelan) === tanggal);
  return responSatuHari(isi, tanggal, cariToko, setelan, now);
}

/**
 * Rentang tren untuk laporan hari `hari`: { dari, sampai, jenis }.
 *   pakai  = sejak aplikasi dipasang. Berlaku di bulan pasang dan bulan sesudahnya.
 *   bulan  = bulan berjalan, dari tanggal 1.
 *   minggu = 7 hari terakhir, di awal bulan sebelum bulan berjalannya genap 7 hari.
 *   hari   = hari itu saja, hanya untuk hari sebelum aplikasi dipasang.
 */
export function rentangTren(hari, pakai = MULAI_PAKAI) {
  if (hari < pakai) return { dari: hari, sampai: hari, jenis: "hari" };
  const bulan = hari.slice(0, 7);
  const bulanPakai = pakai.slice(0, 7);
  if (bulan === bulanPakai || bulan === tambahHari(`${bulanPakai}-28`, 7).slice(0, 7)) return { dari: pakai, sampai: hari, jenis: "pakai" };
  const tanggal1 = `${bulan}-01`;
  const seminggu = tambahHari(hari, 1 - MIN_HARI);
  return seminggu < tanggal1 ? { dari: seminggu, sampai: hari, jenis: "minggu" } : { dari: tanggal1, sampai: hari, jenis: "bulan" };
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
 *   { dari, sampai, jenis, tanggal: [..], toko: [{ kode, nama, warna, harian: [{ rata, n, .. }], periode, akhir, jumlah }], semua: { harian, periode, akhir, jumlah } }
 * periode = seluruh rentang (dirata-rata per chat, bukan per hari), akhir = hari terakhir, jumlah = rekap seluruh rentang (leads, closing).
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
    const harian = per.get(t.kode).map((isi, i) => responSatuHari(isi, tanggal[i], cari, setelan, now));
    return { kode: t.kode, nama: t.pendek || t.nama, warna: t.warna || "", harian, periode: gabung(harian), akhir: harian.at(-1), jumlah: rekap(per.get(t.kode).flat(), setelan, now) };
  });
  const harian = tanggal.map((_, i) => gabung(baris.map((b) => b.harian[i])));
  return { ...rentang, tanggal, toko: baris, semua: { harian, periode: gabung(harian), akhir: harian.at(-1), jumlah: rekap([...per.values()].flat(2), setelan, now) } };
}
