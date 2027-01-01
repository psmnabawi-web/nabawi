import test from "node:test";
import assert from "node:assert/strict";
import { LAPORAN_AWAL, SETELAN_AWAL, TOKO_AWAL } from "../shared/defaults.mjs";
import { dariWib, hitungSesi } from "../shared/engine.mjs";
import { angkaTren, rataResponHari, rentangTren, pencariToko } from "../shared/harian.mjs";
import { kirimanBerikutnya, kirimanPagi, rentangPendek, teksLaporanPagi } from "../shared/laporan.mjs";
import { skalaTren, svgTren } from "../shared/grafik-tren.mjs";

const T = (tgl, hhmm) => dariWib(tgl, hhmm);
const toko = TOKO_AWAL.slice(0, 3);
let urut = 0;
/** Satu chat customer. balas = menit sampai toko membalas, null = tidak dibalas. */
function chat(kode, tgl, jam, balas, teks = "ada cat jotun? berapa harganya") {
  const at = T(tgl, jam);
  const nomor = `62812000${String(++urut).padStart(5, "0")}`;
  const pesan = [{ id: `m${urut}`, arah: "masuk", tipe: "teks", teks, at }];
  if (balas !== null) pesan.push({ id: `k${urut}`, arah: "keluar", tipe: "teks", teks: "Ada kak, ready", at: at + balas * 60e3 });
  return { id: `${kode}_${nomor}_${at}`, toko: kode, kontak: `${kode}_${nomor}`, nomor, nama: `Customer ${urut}`, namaWa: "", kontakBaru: false, jenis: "customer", ...hitungSesi(pesan, toko.find((t) => t.kode === kode), SETELAN_AWAL) };
}
const sesi = [
  chat("ARIFIN", "2026-12-29", "09:00", 4),
  chat("ARIFIN", "2026-12-29", "10:00", 16),
  chat("ARIFIN", "2026-12-30", "09:00", 2),
  chat("ARIFIN", "2026-12-30", "20:00", 5 + 12 * 60), // masuk selagi toko tutup, dibalas 08.05 besoknya: 5 menit, dihitung 31 Des
  chat("ARIFIN", "2026-12-31", "16:00", null), // tidak dibalas: dihitung sampai toko tutup 17.00, yaitu 60 menit
  chat("TJ", "2026-12-31", "11:00", 30),
  chat("ARIFIN", "2026-12-20", "09:00", 50), // sebelum aplikasi dipakai: tidak ikut
];
const pagi = T("2027-01-01", "08:00");
const mnt = (x) => (x.n ? Math.round(x.rata / 60) : null);

test("rentang grafik tren: sejak aplikasi dipakai di bulan pasang dan bulan sesudahnya, lalu bulan berjalan", () => {
  assert.deepEqual(rentangTren("2026-12-31"), { dari: "2026-12-24", sampai: "2026-12-31", sejakPakai: true });
  assert.deepEqual(rentangTren("2027-01-31"), { dari: "2026-12-24", sampai: "2027-01-31", sejakPakai: true }, "Januari tidak dipotong di tanggal 1");
  assert.deepEqual(rentangTren("2027-02-01"), { dari: "2027-02-01", sampai: "2027-02-01", sejakPakai: false });
  assert.deepEqual(rentangTren("2027-03-17"), { dari: "2027-03-01", sampai: "2027-03-17", sejakPakai: false });
  assert.deepEqual(rentangTren("2026-12-20"), { dari: "2026-12-20", sampai: "2026-12-20", sejakPakai: false }, "sebelum hari pakai: hari itu saja");
  assert.equal(rentangPendek("2026-12-24", "2026-12-31"), "24-31 Des 2026");
  assert.equal(rentangPendek("2026-12-24", "2027-01-06"), "24 Des 2026 - 6 Jan 2027");
  assert.equal(rentangPendek("2027-02-01", "2027-02-01"), "1 Feb 2027");
});

test("angka tren: rata-rata per toko per hari, yang belum dibalas dihitung sampai toko tutup, chat malam ikut hari berikutnya", () => {
  const t = angkaTren({ toko, sesi, setelan: SETELAN_AWAL, hari: "2026-12-31", now: pagi });
  assert.equal(t.tanggal.length, 8);
  assert.deepEqual([t.tanggal[0], t.tanggal.at(-1)], ["2026-12-24", "2026-12-31"]);
  const arifin = t.toko.find((x) => x.kode === "ARIFIN");
  assert.deepEqual(arifin.harian.map(mnt), [null, null, null, null, null, 10, 2, 33], "29 Des (4+16)/2, 30 Des 2, 31 Des (5+60)/2");
  assert.deepEqual([arifin.akhir.n, arifin.akhir.dibalas, arifin.akhir.belum], [2, 1, 1]);
  assert.equal(mnt(arifin.periode), 17, "(4+16+2+5+60)/5, dirata-rata per chat");
  assert.deepEqual(t.toko.find((x) => x.kode === "TJ").harian.map(mnt), [null, null, null, null, null, null, null, 30]);
  assert.equal(t.toko.find((x) => x.kode === "AF").periode.n, 0);
  assert.equal(mnt(t.semua.akhir), 32, "(5+60+30)/3");
  assert.equal(t.semua.periode.n, 6, "chat 20 Des tidak ikut");
  // Angka sebuah hari sama dengan kartu rata-rata respon di Beranda untuk hari itu.
  const kartu = rataResponHari(sesi, "2026-12-31", pencariToko(toko), SETELAN_AWAL, pagi);
  assert.equal(Math.round(kartu.rata), Math.round(t.semua.akhir.rata));
  // Dihitung seminggu kemudian pun angkanya tetap: yang belum dibalas berhenti dihitung saat toko tutup hari itu.
  const nanti = angkaTren({ toko, sesi, setelan: SETELAN_AWAL, hari: "2026-12-31", now: T("2027-01-08", "08:00") });
  assert.equal(mnt(nanti.toko[0].akhir), 33);
});

test("rekap pagi: sehari penuh kemarin, per toko, dan rata-rata periodenya", () => {
  const teks = teksLaporanPagi({ toko, sesi, perangkat: { ARIFIN: { status: "tersambung" }, TJ: { status: "tersambung" }, AF: { status: "tersambung" } }, hari: "2026-12-31", setelan: SETELAN_AWAL, now: pagi });
  assert.match(teks, /^\*Rekap Harian WA Inti Warna\*\nKamis, 31 Des 2026, sehari penuh\n\nLeads: 3 customer bertanya\n/);
  assert.match(teks, /Rata-rata respon: 32 mnt \(target 5 mnt\)\nDari 3 chat customer: 2 dibalas, 1 belum dibalas \(ikut dihitung\)\nMenunggu balasan sekarang: 1 chat\n/);
  assert.match(teks, /\n\n\*Per toko\*\nArifin: 2 leads, respon 33 mnt, menunggu 1, closing 0\nTunas Jaya: 1 leads, respon 30 mnt, closing 0\n/);
  assert.match(teks, /Belum ada chat hari itu: Al Fatih/);
  assert.match(teks, /\n\n\*Rata-rata respon 24-31 Des 2026\*: 20 mnt$/);
  assert.equal(/Customer \d|6281/.test(teks), false, "nama dan nomor customer tidak ditulis");
  // Sepuluh toko yang semuanya ramai, lambat, dan punya chat menunggu tetap muat sebagai keterangan satu foto (batas WhatsApp 1024).
  const ramai = TOKO_AWAL.flatMap((t) => Array.from({ length: 24 }, (_, i) => {
    const s = chat("ARIFIN", "2026-12-31", `${String(8 + (i % 8)).padStart(2, "0")}:${String(i + 10)}`, i < 12 ? null : 75);
    return { ...s, toko: t.kode, kontakBaru: true };
  }));
  const penuh = teksLaporanPagi({ toko: TOKO_AWAL, sesi: ramai, perangkat: Object.fromEntries(TOKO_AWAL.map((t) => [t.kode, { status: "tersambung" }])), hari: "2026-12-31", setelan: SETELAN_AWAL, now: pagi });
  assert.match(penuh, /Pasir Pengaraian: 24 leads, respon \d jam \d+ mnt, menunggu 12, closing 0/);
  assert.ok(penuh.length <= 1024, `muat sebagai keterangan foto, panjangnya ${penuh.length}`);
  const sepi = teksLaporanPagi({ toko, sesi: [], hari: "2026-12-31", setelan: SETELAN_AWAL, now: pagi });
  assert.match(sepi, /Belum ada chat yang tercatat\./);
  assert.equal(/Rata-rata respon/.test(sepi), false);
});

test("gambar tren: satu baris per toko, skala sama, tanpa nama atau nomor customer", () => {
  const t = angkaTren({ toko, sesi, setelan: SETELAN_AWAL, hari: "2026-12-31", now: pagi });
  const g = svgTren(t, { target: 5 });
  assert.equal(g.lebar, 1080);
  assert.ok(g.tinggi > 700 && g.tinggi < 1100, `tinggi ${g.tinggi}`);
  assert.match(g.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1080" height="\d+" viewBox="0 0 1080 \d+"/);
  for (const nama of ["Arifin", "Tunas Jaya", "Al Fatih", "24-31 Des 2026, sejak aplikasi dipakai", "KEMARIN, 31 DES", "33 mnt", "rata-rata 17 mnt", "belum ada chat customer", "2 dari 2 toko"]) assert.ok(g.svg.includes(nama), nama);
  assert.equal(/Customer|6281|<script|href=/.test(g.svg), false);
  assert.equal((g.svg.match(/stroke-dasharray/g) || []).length, 3, "garis target di setiap baris");
  // Nama toko yang memuat tanda khusus tidak merusak gambarnya.
  const aneh = svgTren({ ...t, toko: t.toko.map((x, i) => (i ? x : { ...x, nama: 'Toko <A> & "B"' })) }, { target: 5 });
  assert.ok(aneh.svg.includes("Toko &lt;A&gt; &amp; &quot;B&quot;"));
});

test("skala gambar tren: satu hari yang sangat lambat tidak membuat toko lain jadi garis datar", () => {
  assert.deepEqual(skalaTren([], 5), { maks: 10, potong: false });
  assert.deepEqual(skalaTren([3, 8, 12, 26], 5), { maks: 30, potong: false });
  assert.deepEqual(skalaTren([...Array(60).fill(8), 14, 400], 5), { maks: 20, potong: true }, "400 menit digambar terpotong");
  assert.deepEqual(skalaTren([...Array(60).fill(8), 14, 30], 5), { maks: 30, potong: false }, "yang tidak terlalu jauh tetap digambar utuh");
});

test("jadwal rekap pagi: sekali sehari, berisi hari sebelumnya, dan ikut dihitung sebagai kiriman berikutnya", () => {
  assert.equal(kirimanPagi(LAPORAN_AWAL, "2027-01-02"), null, "bawaannya tidak dikirim");
  assert.equal(kirimanPagi({ ...LAPORAN_AWAL, jamPagi: "8.00" }, "2027-01-02"), null);
  const c = { ...LAPORAN_AWAL, jamPagi: "08:00" };
  assert.deepEqual(kirimanPagi(c, "2027-01-02"), { kunci: "2027-01-02_harian", jenis: "pagi", tanggal: "2027-01-02", hari: "2027-01-01", blok: "", pada: T("2027-01-02", "08:00") });
  assert.equal(kirimanBerikutnya(c, SETELAN_AWAL, T("2027-01-01", "17:30")).kunci, "2027-01-02_harian");
  assert.equal(kirimanBerikutnya(c, SETELAN_AWAL, T("2027-01-02", "08:00")).kunci, "2027-01-02_12:00");
  assert.equal(kirimanBerikutnya(LAPORAN_AWAL, SETELAN_AWAL, T("2027-01-01", "17:30")).kunci, "2027-01-02_12:00");
});
