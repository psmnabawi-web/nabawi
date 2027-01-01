import test from "node:test";
import assert from "node:assert/strict";
import { LAPORAN_AWAL, SETELAN_AWAL, TOKO_AWAL } from "../shared/defaults.mjs";
import { dariWib, hitungSesi, kenaliSemua, rekap, responBerjalan, tambahHari } from "../shared/engine.mjs";
import { angkaTren, rataResponHari, rentangTren, pencariToko } from "../shared/harian.mjs";
import { kirimanBerikutnya, kirimanPagi, rentangPendek, sebutRentang, teksLaporanPagi } from "../shared/laporan.mjs";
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

test("rentang grafik tren: sejak aplikasi dipasang, lalu bulan berjalan, dan tidak pernah kurang dari 7 hari", () => {
  assert.deepEqual(rentangTren("2026-12-31"), { dari: "2026-12-24", sampai: "2026-12-31", jenis: "pakai" });
  assert.deepEqual(rentangTren("2027-01-01"), { dari: "2026-12-24", sampai: "2027-01-01", jenis: "pakai" }, "1 Januari tidak memulai dari nol");
  assert.deepEqual(rentangTren("2027-01-31"), { dari: "2026-12-24", sampai: "2027-01-31", jenis: "pakai" }, "Januari tidak dipotong di tanggal 1");
  assert.deepEqual(rentangTren("2027-02-01"), { dari: "2027-01-26", sampai: "2027-02-01", jenis: "minggu" }, "awal bulan: 7 hari terakhir, bukan satu hari");
  assert.deepEqual(rentangTren("2027-02-06"), { dari: "2027-01-31", sampai: "2027-02-06", jenis: "minggu" });
  assert.deepEqual(rentangTren("2027-02-07"), { dari: "2027-02-01", sampai: "2027-02-07", jenis: "bulan" });
  assert.deepEqual(rentangTren("2027-03-17"), { dari: "2027-03-01", sampai: "2027-03-17", jenis: "bulan" });
  assert.deepEqual(rentangTren("2026-12-20"), { dari: "2026-12-20", sampai: "2026-12-20", jenis: "hari" }, "sebelum hari pasang: hari itu saja");
  const sebut = (hari) => sebutRentang(angkaTren({ toko, sesi: [], setelan: SETELAN_AWAL, hari }));
  assert.equal(sebut("2026-12-31"), "24-31 Des 2026, 8 hari sejak aplikasi dipasang");
  assert.equal(sebut("2027-01-06"), "24 Des 2026 - 6 Jan 2027, 14 hari sejak aplikasi dipasang");
  assert.equal(sebut("2027-02-01"), "26 Jan - 1 Feb 2027, 7 hari terakhir");
  assert.equal(sebut("2027-02-14"), "1-14 Feb 2027, 14 hari di bulan berjalan");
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
  assert.deepEqual([t.semua.jumlah.leads, arifin.jumlah.leads, t.toko.find((x) => x.kode === "TJ").jumlah.leads], [6, 5, 1], "leads seluruh rentang");
  assert.equal(t.semua.jumlah.leads, rekap(sesi.filter((s) => s.tanggal >= "2026-12-24"), SETELAN_AWAL, pagi).leads, "sama dengan Dashboard untuk rentang itu");
  // Angka sebuah hari sama dengan kartu rata-rata respon di Beranda untuk hari itu.
  const kartu = rataResponHari(sesi, "2026-12-31", pencariToko(toko), SETELAN_AWAL, pagi);
  assert.equal(Math.round(kartu.rata), Math.round(t.semua.akhir.rata));
  // Dihitung seminggu kemudian pun angkanya tetap: yang belum dibalas berhenti dihitung saat toko tutup hari itu.
  const nanti = angkaTren({ toko, sesi, setelan: SETELAN_AWAL, hari: "2026-12-31", now: T("2027-01-08", "08:00") });
  assert.equal(mnt(nanti.toko[0].akhir), 33);
});

test("angka tanggal yang sudah lewat sama dengan laporan sore hari itu, dan tidak berubah walaupun chatnya baru dibalas besoknya", () => {
  const cari = pencariToko(toko);
  const hitungan = (daftar, tanggal, now) => {
    const r = rataResponHari(daftar, tanggal, cari, SETELAN_AWAL, now);
    return [mnt(r), r.dibalas, r.belum];
  };
  // Dua chat 30 Des: satu dibalas 10 menit, satu masuk 15.00 dan belum dibalas sampai toko tutup 17.00.
  const sore = [chat("ARIFIN", "2026-12-30", "09:00", 10), chat("ARIFIN", "2026-12-30", "15:00", null)];
  assert.equal(mnt(responBerjalan(sore, cari, SETELAN_AWAL, T("2026-12-30", "17:00"))), 65);
  // Besoknya jam 10.00 baru dibalas. Waktu responnya sendiri jadi 4 jam, tetapi angka 30 Des tetap seperti waktu toko tutup.
  const dibalas = [sore[0], chat("ARIFIN", "2026-12-30", "15:00", 19 * 60)];
  assert.equal(dibalas[1].respon, 240 * 60);
  for (const now of [T("2026-12-31", "08:00"), T("2026-12-31", "12:00"), T("2027-01-08", "08:00")]) assert.deepEqual(hitungan(now < T("2026-12-31", "10:00") ? sore : dibalas, "2026-12-30", now), [65, 1, 1]);
  // Dibalas sesudah toko tutup tetapi masih hari itu: dihitung dibalas.
  assert.deepEqual(hitungan([chat("ARIFIN", "2026-12-30", "16:50", 30)], "2026-12-30", pagi), [10, 1, 0]);
  // Toko baru menulis lagi 19 jam kemudian sehingga tercatat sebagai chat baru: chat lamanya tetap ikut rata-rata hari itu.
  const lama = chat("ARIFIN", "2026-12-28", "15:00", null);
  const at = T("2026-12-29", "10:00");
  const baru = { ...lama, id: "baru", ...hitungSesi([{ id: "b1", arah: "keluar", tipe: "teks", teks: "Maaf baru balas kak, ready", at }], toko[0], SETELAN_AWAL) };
  const berlanjut = kenaliSemua([lama, baru], {}, SETELAN_AWAL);
  assert.equal(berlanjut[0].dilanjutkan, true);
  assert.deepEqual(hitungan(berlanjut, "2026-12-28", pagi), [120, 0, 1]);
  assert.equal(responBerjalan(berlanjut, cari, SETELAN_AWAL, at).n, 0, "di laporan grup yang sedang berjalan tetap tidak dihitung dua kali");
});

test("rekap pagi: seluruh rentang dulu, lalu kemarin sehari penuh, lalu kemarin per toko", () => {
  const teks = teksLaporanPagi({ toko, sesi, perangkat: { ARIFIN: { status: "tersambung" }, TJ: { status: "tersambung" }, AF: { status: "tersambung" } }, hari: "2026-12-31", setelan: SETELAN_AWAL, now: pagi });
  assert.match(teks, /^\*Rekap Harian WA Inti Warna\*\n24-31 Des 2026, 8 hari sejak aplikasi dipasang\nLeads: 6 customer bertanya\nRata-rata respon: 20 mnt \(target 5 mnt\)\nClosing: 0 \(0%\), target 30%\n\n/);
  assert.match(teks, /\n\n\*Kemarin, Kamis 31 Des 2026\*\nLeads: 3\nRata-rata respon: 32 mnt\nDari 3 chat: 2 dibalas, 1 belum \(ikut dihitung\)\nClosing: 0 \(0%\)\nMenunggu balasan sekarang: 1 chat\n\n/);
  assert.match(teks, /\n\n\*Per toko kemarin\*\nArifin: 2 leads, respon 33 mnt, menunggu 1, closing 0\nTunas Jaya: 1 leads, respon 30 mnt, closing 0\n/);
  assert.match(teks, /\n\nBelum ada chat kemarin: Al Fatih$/);
  assert.equal(/Customer \d|6281/.test(teks), false, "nama dan nomor customer tidak ditulis");
  const sepi = teksLaporanPagi({ toko, sesi: [], hari: "2026-12-31", setelan: SETELAN_AWAL, now: pagi });
  assert.match(sepi, /\*Kemarin, Kamis 31 Des 2026\*\nBelum ada chat yang tercatat\./);
  assert.equal(/Rata-rata respon|Leads/.test(sepi), false);
  // Hari pertama dipasang: rentangnya sehari, jadi angkanya cukup ditulis sekali.
  const awal = teksLaporanPagi({ toko, sesi: [chat("ARIFIN", "2026-12-24", "09:00", 4)], hari: "2026-12-24", setelan: SETELAN_AWAL, now: T("2026-12-25", "08:00") });
  assert.match(awal, /^\*Rekap Harian WA Inti Warna\*\n24 Des 2026, 1 hari sejak aplikasi dipasang\n\n\*Kemarin, Kamis 24 Des 2026\*\nLeads: 1\nRata-rata respon: 4 mnt\n/);
});

test("rekap pagi: sepuluh toko yang semuanya ramai dan lambat muat sebagai keterangan satu foto di rentang terpanjang", () => {
  const ramai = TOKO_AWAL.flatMap((t) => Array.from({ length: 24 * 39 }, (_, i) => {
    const s = chat("ARIFIN", tambahHari("2026-12-24", Math.floor(i / 24)), `${String(8 + (i % 8)).padStart(2, "0")}:${String((i % 24) + 10)}`, i % 24 < 12 ? null : 75);
    return { ...s, toko: t.kode, kontakBaru: true, hasil: i % 24 > 12 ? "closing" : "" };
  }));
  const penuh = teksLaporanPagi({ toko: TOKO_AWAL, sesi: ramai, perangkat: Object.fromEntries(TOKO_AWAL.map((t) => [t.kode, { status: "tersambung" }])), hari: "2027-01-31", setelan: SETELAN_AWAL, now: T("2027-02-01", "08:00") });
  assert.match(penuh, /\n24 Des 2026 - 31 Jan 2027, 39 hari sejak aplikasi dipasang\nLeads: 9\.360 customer bertanya\n/);
  assert.match(penuh, /Pasir Pengaraian: 24 leads, respon \d{3} mnt, menunggu \d+, closing 11/);
  assert.ok(penuh.length <= 1024, `batas keterangan foto WhatsApp 1024, panjangnya ${penuh.length}`);
});

/** Isi satu baris gambar, dari kiri ke kanan: angka di atas batang, tanggal di bawahnya, dan batangnya (warna dan tinggi). */
const bacaBaris = (svg, nama) => {
  const mulai = svg.indexOf(`>${nama}</text>`);
  const akhir = svg.indexOf('<rect x="40"', mulai);
  const isi = svg.slice(mulai, akhir < 0 ? undefined : akhir);
  const tengah = [...isi.matchAll(/text-anchor="middle"[^>]*>([^<]+)</g)].map((m) => m[1]);
  const batang = [...isi.matchAll(/<path d="M([\d.]+) ([\d.]+) V[\d.]+ Q[\d.]+ ([\d.]+)[^"]*Z" fill="(#\w+)"\/>(<path d="M[^"]*" stroke="#\w+" stroke-width="[46]" fill="none"\/>)?/g)]
    .map((m) => ({ warna: m[4], tinggi: Math.round(m[2] - m[3]), terbelah: !!m[5] }));
  return { angka: tengah.slice(0, tengah.length / 2), tanggal: tengah.slice(tengah.length / 2), batang };
};
const TINGGI = 77; // batang setinggi skala

test("gambar tren: setiap tanggal sejak dipasang tertulis angkanya, per toko dan semua toko", () => {
  const t = angkaTren({ toko, sesi, setelan: SETELAN_AWAL, hari: "2026-12-31", now: pagi });
  const g = svgTren(t, { target: 5 });
  assert.equal(g.lebar, 1080);
  assert.ok(g.tinggi > 1000 && g.tinggi < 1300, `tinggi ${g.tinggi}`);
  assert.match(g.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1080" height="\d+" viewBox="0 0 1080 \d+"/);
  for (const isi of ["24-31 Des 2026, 8 hari sejak aplikasi dipasang", "Rata-rata 8 hari", "Kemarin, 31 Des", "2 dari 2 toko", "rata-rata 17 mnt", "5 leads, 0 closing", "belum ada chat customer", "TOKO DAN TOTAL 8 HARI"]) assert.ok(g.svg.includes(isi), isi);
  const [semua, arifin, tj, af] = ["Semua toko", "Arifin", "Tunas Jaya", "Al Fatih"].map((n) => bacaBaris(g.svg, n));
  assert.deepEqual(semua.angka, ["-", "-", "-", "-", "-", "10", "2", "32"]);
  assert.deepEqual(arifin.angka, ["-", "-", "-", "-", "-", "10", "2", "33"]);
  assert.deepEqual(tj.angka, ["-", "-", "-", "-", "-", "-", "-", "30"]);
  for (const b of [semua, arifin, tj, af]) assert.deepEqual(b.tanggal, [24, 25, 26, 27, 28, 29, 30, 31].map((d) => `${d} Des`), "setiap batang punya tanggalnya sendiri, di setiap toko");
  assert.equal((g.svg.match(/fill="#c9f0d6"/g) || []).length, 2, "kotak hijau hanya untuk angka yang sesuai target: 30 Des di Arifin dan di semua toko");
  assert.ok(g.svg.includes("Kotak hijau = sesuai target"));
  assert.ok(g.svg.includes("Tanda - = tidak ada chat customer"));
  assert.equal(/Customer|6281|<script|href=/.test(g.svg), false);
  // Nama toko yang memuat tanda khusus tidak merusak gambarnya.
  const aneh = svgTren({ ...t, toko: t.toko.map((x, i) => (i ? x : { ...x, nama: 'Toko <A> & "B"' })) }, { target: 5 });
  assert.ok(aneh.svg.includes("Toko &lt;A&gt; &amp; &quot;B&quot;"));
});

test("gambar tren berupa batang: satu batang satu tanggal, tingginya sebanding dengan menitnya", () => {
  const gambar = (perToko) => svgTren(angkaTren({ toko, sesi: Object.entries(perToko).flatMap(([kode, harian]) => harian.flatMap((m, i) => (m ? [chat(kode, tambahHari("2026-12-24", i), "09:00", m)] : []))), setelan: SETELAN_AWAL, hari: "2026-12-31", now: pagi }), { target: 5 });
  // Skala 60 menit. Tanggal tanpa chat tidak punya batang, dan kemarin warnanya lain.
  const a = bacaBaris(gambar({ ARIFIN: [60, 30, 15, null, 45, 3, null, 20] }).svg, "Arifin");
  assert.deepEqual(a.angka, ["60", "30", "15", "-", "45", "3", "-", "20"]);
  assert.deepEqual(a.batang.map((b) => b.tinggi), [60, 30, 15, 45, 3, 20].map((m) => Math.round((m / 60) * TINGGI)));
  assert.deepEqual(a.batang.map((b) => b.warna), [...Array(5).fill("#0071bf"), "#04204c"]);
  assert.equal(a.batang.some((b) => b.terbelah), false);
  // Satu hari yang jauh di atas yang lain digambar setinggi skala dan terbelah. Angkanya tetap utuh, dan itu dijelaskan di bawah gambar.
  const biasa = [10, 12, 9, 11, 10, 8, 12, 10];
  const g = gambar({ ARIFIN: biasa.with(2, 400), TJ: biasa, AF: biasa });
  assert.equal(g.potong, true);
  const b = bacaBaris(g.svg, "Arifin");
  assert.equal(b.angka[2], "400");
  assert.deepEqual(b.batang[2], { warna: "#0071bf", tinggi: TINGGI, terbelah: true });
  assert.equal(b.batang.filter((x) => x.terbelah).length, 1);
  assert.equal(bacaBaris(g.svg, "Tunas Jaya").batang.some((x) => x.terbelah), false);
  assert.match(g.svg, /Batang yang terbelah = di atas \d+ mnt, tingginya dipotong\./);
});

test("gambar tren rentang panjang: batangnya memuat semua hari, angkanya 7 hari terakhir", () => {
  const penuh = Array.from({ length: 39 }, (_, i) => chat("ARIFIN", tambahHari("2026-12-24", i), "09:00", i + 1));
  const gambar = (hari) => svgTren(angkaTren({ toko, sesi: penuh, setelan: SETELAN_AWAL, hari, now: T(tambahHari(hari, 1), "08:00") }), { target: 5 }).svg;
  const sembilan = bacaBaris(gambar("2027-01-01"), "Arifin");
  assert.deepEqual(sembilan.tanggal, ["24 Des", "25 Des", "26 Des", "27 Des", "28 Des", "29 Des", "30 Des", "31 Des", "1 Jan"]);
  const duaMinggu = gambar("2027-01-06");
  const empatBelas = bacaBaris(duaMinggu, "Arifin");
  assert.deepEqual(empatBelas.angka, Array.from({ length: 14 }, (_, i) => String(i + 1)), "sampai 14 hari semua angkanya tertulis");
  assert.deepEqual(empatBelas.tanggal, ["24", "25", "26", "27", "28", "29", "30", "31", "1 Jan", "2", "3", "4", "5", "6 Jan"], "kalau sempit, bulannya hanya di tanggal 1 dan kemarin");
  assert.equal(empatBelas.batang.length, 14);
  assert.equal(duaMinggu.includes("7 HARI TERAKHIR"), false);
  const sebulan = gambar("2027-01-31");
  for (const isi of ["SEMUA 39 HARI", "7 HARI TERAKHIR (MENIT)"]) assert.ok(sebulan.includes(isi), isi);
  const a = bacaBaris(sebulan, "Arifin");
  assert.deepEqual(a.angka, ["33", "34", "35", "36", "37", "38", "39"]);
  assert.deepEqual(a.tanggal, ["25", "26", "27", "28", "29", "30", "31 Jan"]);
  assert.equal(a.batang.length, 39 + 7, "39 batang kecil untuk semua hari, lalu 7 batang besar yang berangka");
  assert.deepEqual(a.batang.slice(32, 39).map((b) => b.tinggi), a.batang.slice(39).map((b) => b.tinggi), "batang kecil dan besar memakai skala yang sama");
});

test("skala gambar tren: beberapa hari yang sangat lambat tidak membuat batang toko lain nyaris rata", () => {
  assert.deepEqual(skalaTren([], 5), { maks: 20, potong: false });
  assert.deepEqual(skalaTren([3, 4, 6], 5), { maks: 20, potong: false }, "beda satu dua menit tidak dibesar-besarkan");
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
