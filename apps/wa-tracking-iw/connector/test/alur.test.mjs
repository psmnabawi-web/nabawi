import test from "node:test";
import assert from "node:assert/strict";
import { SETELAN_AWAL, TOKO_AWAL } from "../../shared/defaults.mjs";
import { dariWib, kenaliSesi, tambahHari } from "../../shared/engine.mjs";
import { Alur } from "../src/alur.mjs";
import { DaftarInternal } from "../src/internal.mjs";
import { GudangTiruan, dbTiruan, diam } from "./bantu/tiruan.mjs";

const NOMOR = "6281234567801";
const T = (hhmm, tgl = "2026-12-22") => dariWib(tgl, hhmm);
let urut = 0;
const p = (arah, at, teks, { nomor = NOMOR, id = `p${++urut}`, lid = "" } = {}) => ({ nomor, lid, namaWa: "", pesan: { id, arah, tipe: "teks", teks, at } });
function siapkan({ gudang = new GudangTiruan(), kini = T("16:00"), nama = {}, setelan = SETELAN_AWAL, lama = new Set() } = {}) {
  const banyak = [];
  const jam = { kini };
  const alur = new Alur({
    gudang, catat: diam, setelan: () => setelan, toko: (k) => TOKO_AWAL.find((t) => t.kode === k), kru: () => ["Dewi"],
    nama: (k, n) => nama[n] || { nama: "", namaWa: "" }, pernahChat: (k, n) => lama.has(n), saatNomor: (n, j, c) => banyak.push([n, j, c]), jam: () => jam.kini,
  });
  return { gudang, alur, banyak, nama, lama, jam };
}
const sesi = (g) => [...g.sesi.entries()].map(([id, x]) => ({ id, ...x })).sort((a, b) => a.mulai - b.mulai);

test("chat pertama jadi satu sesi, balasannya masuk sesi yang sama", async () => {
  const { alur, gudang, banyak } = siapkan();
  await alur.muat();
  await alur.terima("ARIFIN", [p("masuk", T("09:00"), "ada cat jotun putih?")]);
  await alur.terima("ARIFIN", [p("keluar", T("09:03"), "Ada Pak -Dewi")]);
  const [s, ...lain] = sesi(gudang);
  assert.equal(lain.length, 0);
  assert.equal(s.id, `ARIFIN_${NOMOR}_${T("09:00")}`);
  assert.deepEqual([s.toko, s.kontak, s.nomor, s.tanggal, s.respon, s.nMasuk, s.nKeluar, s.kontakBaru, s.kruAuto], ["ARIFIN", `ARIFIN_${NOMOR}`, NOMOR, "2026-12-22", 180, 1, 1, true, "Dewi"]);
  assert.equal(gudang.isiChat.get(s.id).pesan.length, 2);
  assert.equal(gudang.kontak.get(`ARIFIN_${NOMOR}`).sesi, 1);
  assert.deepEqual(banyak, [[NOMOR, 1, 0]]);
  for (const f of ["hasil", "alasan", "nilai", "catatan", "kru", "review", "suhuManual", "jenis"]) assert.equal(f in s, false, `${f} milik orang, tidak ditulis penghubung`);
});

test("pesan yang sama datang dua kali hanya dihitung sekali", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  const a = p("masuk", T("09:00"), "halo");
  await alur.terima("ARIFIN", [a, { ...a }]);
  const n = gudang.tulisSesi;
  await alur.terima("ARIFIN", [{ ...a }]);
  assert.equal(gudang.isiChat.get(sesi(gudang)[0].id).pesan.length, 1);
  assert.equal(gudang.tulisSesi, n, "pesan kembar tidak menulis apa pun");
});

test("jeda lebih dari 12 jam jadi sesi baru dan bukan nomor baru lagi", async () => {
  const { alur, gudang } = siapkan({ kini: T("10:00", "2026-12-24") });
  await alur.muat();
  await alur.terima("ARIFIN", [p("masuk", T("09:00"), "halo"), p("masuk", T("09:30", "2026-12-23"), "jadi beli ya")]);
  assert.deepEqual(sesi(gudang).map((s) => s.kontakBaru), [true, false]);
  assert.equal(gudang.kontak.get(`ARIFIN_${NOMOR}`).sesi, 2);
});

test("balasan toko yang datang sesudah jeda sesi masuk ke chat yang masih menunggu, bukan chat baru", async () => {
  const { alur, gudang, jam } = siapkan({ kini: T("12:30", "2026-12-23") });
  await alur.muat();
  await alur.terima("ARIFIN", [p("masuk", T("12:16"), "penutup saluran air ada kak?"), p("keluar", T("12:17"), "Yang biasa ada kak"), p("masuk", T("12:28"), "harganya berapa?")]);
  assert.equal(sesi(gudang)[0].menunggu, true);
  // Hampir 24 jam kemudian toko baru menjawab.
  await alur.terima("ARIFIN", [p("keluar", T("12:13", "2026-12-23"), "150 ribu kak")]);
  const [s, ...lain] = sesi(gudang);
  assert.equal(lain.length, 0, "tidak ada chat baru");
  assert.deepEqual([s.menunggu, s.nKeluar, s.akhir, s.tanggal], [false, 2, T("12:13", "2026-12-23"), "2026-12-22"]);
  assert.equal(gudang.isiChat.get(s.id).pesan.length, 4);
  assert.equal(gudang.kontak.get(`ARIFIN_${NOMOR}`).sesi, 1);
  // Pesan yang sama dikirim ulang WhatsApp: tidak menggandakan dan tidak membuat chat baru.
  const n = gudang.tulisSesi;
  await alur.terima("ARIFIN", [p("keluar", T("12:13", "2026-12-23"), "150 ribu kak", { id: gudang.isiChat.get(s.id).pesan.at(-1).id })]);
  assert.equal(gudang.tulisSesi, n);
  // Sesudah dijawab, chatnya selesai seperti biasa: pesan toko 13 jam kemudian adalah follow up, jadi chat baru.
  jam.kini = T("09:00", "2026-12-24");
  await alur.terima("ARIFIN", [p("keluar", T("08:30", "2026-12-24"), "Kak, jadi ambil?")]);
  assert.deepEqual(sesi(gudang).map((x) => [x.awalMasuk, x.menunggu]), [[true, false], [false, false]]);
});

test("chat yang masih menunggu: lewat 48 jam balasannya jadi chat baru, dan chat customer berikutnya tetap chat baru", async () => {
  const { alur, gudang, jam } = siapkan({ kini: T("09:00", "2026-12-25") });
  await alur.muat();
  await alur.terima("ARIFIN", [p("masuk", T("09:00"), "ada cat jotun putih?")]);
  await alur.terima("ARIFIN", [p("masuk", T("09:30", "2026-12-23"), "halo kak, ada?")]);
  assert.equal(sesi(gudang).length, 2, "customer menulis lagi sesudah jeda sesi: chat baru, supaya hitungan seberapa sering nomor ini chat tidak berubah");
  await alur.terima("ARIFIN", [p("keluar", T("10:00", "2026-12-25"), "Maaf baru balas, ada kak")]);
  const semua = sesi(gudang);
  assert.deepEqual(semua.map((x) => [x.tanggal, x.menunggu, x.nKeluar]), [["2026-12-22", true, 0], ["2026-12-23", true, 0], ["2026-12-25", false, 1]], "48 jam 30 menit sesudah chat terakhir: sudah tidak dianggap balasannya");
  jam.kini = T("09:00", "2026-12-26");
});

test("balasan yang terlambat tetap masuk chat yang benar sesudah penghubung dinyalakan ulang dan saat riwayat datang sekaligus", async () => {
  const gudang = new GudangTiruan();
  const a = siapkan({ gudang, kini: T("17:00") });
  await a.alur.muat();
  await a.alur.terima("ARIFIN", [p("masuk", T("16:50"), "cat tembok 25 kg berapa?")]);
  // Penghubung baru: sesinya datang dari database tanpa isi chat.
  const b = siapkan({ gudang, kini: T("09:10", "2026-12-23") });
  await b.alur.muat(T("17:00"));
  await b.alur.terima("ARIFIN", [p("keluar", T("09:00", "2026-12-23"), "Rp 1.250.000 kak")]);
  const [s, ...lain] = sesi(gudang);
  assert.equal(lain.length, 0);
  assert.deepEqual([s.menunggu, s.dibalas, s.respon], [false, true, 70 * 60], "10 menit sampai toko tutup dan 60 menit sejak buka");
  // Riwayat satu nomor datang sekaligus: chat, lalu balasan 20 jam kemudian.
  const c = siapkan({ kini: T("12:00", "2026-12-23") });
  await c.alur.muat();
  const lainNomor = { nomor: "6281234567802" };
  await c.alur.terima("ARIFIN", [p("keluar", T("11:00", "2026-12-23"), "Ada kak", lainNomor), p("masuk", T("15:00"), "ada thinner?", lainNomor)]);
  assert.deepEqual(sesi(c.gudang).map((x) => [x.nMasuk, x.nKeluar, x.menunggu]), [[1, 1, false]]);
});

test("riwayat lama yang menyusul memundurkan awal sesi, nomor sesinya tetap", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  await alur.terima("ARIFIN", [p("keluar", T("10:00"), "Ada Pak")]);
  const id = sesi(gudang)[0].id;
  await alur.terima("ARIFIN", [p("masuk", T("09:00"), "ada cat?")]);
  const [s, ...lain] = sesi(gudang);
  assert.equal(lain.length, 0);
  assert.equal(s.id, id, "nomor sesi tidak berubah supaya tanda dari orang tidak lepas");
  assert.deepEqual([s.mulai, s.awalMasuk, s.respon], [T("09:00"), true, 3600]);
});

test("tanda nomor baru pindah ke sesi paling awal bila riwayat lebih lama menyusul", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  await alur.terima("ARIFIN", [p("masuk", T("09:00"), "halo")]);
  await alur.terima("ARIFIN", [p("masuk", T("09:00", "2026-12-15"), "tanya harga")]);
  assert.deepEqual(sesi(gudang).map((s) => [s.tanggal, s.kontakBaru]), [["2026-12-15", true], ["2026-12-22", false]]);
});

test("nomor yang pernah chat sebelum riwayat dibaca bukan nomor baru", async () => {
  const a = siapkan({ lama: new Set([NOMOR]) });
  await a.alur.muat();
  await a.alur.terima("ARIFIN", [p("masuk", T("09:00"), "halo")]);
  assert.equal(sesi(a.gudang)[0].kontakBaru, false);
  const b = siapkan();
  await b.alur.muat();
  await b.alur.terima("ARIFIN", [p("masuk", T("09:00"), "halo")]);
  await b.alur.tandaiLama("ARIFIN", new Set([NOMOR]));
  assert.equal(sesi(b.gudang)[0].kontakBaru, false, "diketahui belakangan juga diperbaiki");
});

test("penghubung dinyalakan ulang: sesi dilanjutkan, pesan yang dikirim ulang WhatsApp tidak menggandakan", async () => {
  const a = siapkan();
  await a.alur.muat();
  const lama = [p("masuk", T("09:00"), "ada cat?"), p("keluar", T("09:02"), "Ada Pak")];
  await a.alur.terima("ARIFIN", lama);
  const b = siapkan({ gudang: a.gudang, kini: T("11:00") });
  await b.alur.muat(T("09:05"));
  await b.alur.terima("ARIFIN", [...lama, p("masuk", T("10:30"), "berapa 1 pail?")]);
  assert.equal(a.gudang.sesi.size, 1);
  const [s] = sesi(a.gudang);
  assert.deepEqual([s.nMasuk, s.nKeluar, s.menunggu, s.kontakBaru], [2, 1, true, true]);
});

test("pesan yang lebih tua dari isi memori dicari dulu ke database", async () => {
  const a = siapkan();
  await a.alur.muat();
  await a.alur.terima("ARIFIN", [p("masuk", T("09:00", "2026-12-10"), "halo")]);
  const b = siapkan({ gudang: a.gudang });
  await b.alur.muat();
  await b.alur.terima("ARIFIN", [p("keluar", T("09:10", "2026-12-10"), "Ada Pak")]);
  assert.equal(a.gudang.sesi.size, 1, "tidak membuat sesi kembar");
  assert.equal(sesi(a.gudang)[0].respon, 600);
});

test("isi chat yang sudah dihapus karena lewat masa simpan tidak dibuat ulang", async () => {
  const a = siapkan();
  await a.alur.muat();
  const m = p("masuk", T("09:00", "2026-12-10"), "halo");
  await a.alur.terima("ARIFIN", [m]);
  a.gudang.isiChat.clear();
  const b = siapkan({ gudang: a.gudang });
  await b.alur.muat();
  assert.equal(await b.alur.terima("ARIFIN", [m]), 0);
  assert.equal(a.gudang.sesi.size, 1);
});

test("nomor tersembunyi yang akhirnya diketahui melanjutkan sesi yang sama", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  await alur.terima("ARIFIN", [p("masuk", T("09:00"), "halo", { nomor: "lid123456789012345", lid: "lid123456789012345" })]);
  await alur.terima("ARIFIN", [p("masuk", T("09:05"), "ada cat?", { nomor: NOMOR, lid: "lid123456789012345" })]);
  assert.equal(gudang.sesi.size, 1);
  assert.deepEqual([sesi(gudang)[0].nomor, sesi(gudang)[0].kontak, sesi(gudang)[0].nMasuk], [NOMOR, `ARIFIN_${NOMOR}`, 2]);
});

test("database tidak menjawab: pesannya ditahan lalu dicoba lagi, tidak hilang", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  gudang.rusak = true;
  await alur.terima("ARIFIN", [p("masuk", T("09:00"), "halo")]);
  assert.equal(gudang.sesi.size, 0);
  assert.equal(alur.gagal.length, 1);
  await alur.ulangi();
  assert.equal(alur.gagal.length, 1, "masih gagal, masih disimpan");
  gudang.rusak = false;
  await alur.ulangi();
  assert.equal(alur.gagal.length, 0);
  assert.equal(gudang.sesi.size, 1);
});

test("memori dibersihkan tepat waktu riwayat lama sedang dibaca: chatnya tetap tersimpan, tidak ada yang hilang", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  // Riwayat 20 hari lalu sedang dicatat dan masih menunggu jawaban database, lalu pembersihan setiap menit ikut jalan.
  let lepas;
  const asli = gudang.kontakNomor.bind(gudang);
  const ditahan = new Promise((ya) => (lepas = ya));
  gudang.kontakNomor = async (n) => (await ditahan, asli(n));
  const kerja = alur.terima("ARIFIN", [p("masuk", T("09:00", "2026-12-02"), "ada cat jotun putih?"), p("keluar", T("09:05", "2026-12-02"), "Ada Pak -Dewi")]);
  await new Promise((ya) => setTimeout(ya, 5));
  const bersih = alur.bersihkan();
  lepas();
  await Promise.all([kerja, bersih]);
  assert.equal(alur.gagal.length, 0, "tidak ada yang gagal diproses");
  assert.equal(sesi(gudang).length, 1);
  assert.equal(gudang.isiChat.get(sesi(gudang)[0].id).pesan.length, 2);
  // Sesudah dibersihkan, pesan yang sama dikirim ulang WhatsApp: tidak jadi chat kedua.
  await alur.terima("ARIFIN", [p("masuk", T("09:00", "2026-12-02"), "ada cat jotun putih?", { id: gudang.isiChat.get(sesi(gudang)[0].id).pesan[0].id })]);
  assert.equal(sesi(gudang).length, 1);
});

test("nama kontak di HP toko diganti jadi SCM: semua chat nomor itu ikut, dan dibaca internal", async () => {
  const x = siapkan({ nama: { [NOMOR]: { nama: "Budi", namaWa: "Budi" } } });
  await x.alur.muat();
  await x.alur.terima("ARIFIN", [p("masuk", T("09:00", "2026-12-10"), "stok aman?"), p("masuk", T("09:00"), "kirim hari ini")]);
  assert.equal(kenaliSesi(sesi(x.gudang)[0], {}, SETELAN_AWAL).jenis, "customer");
  x.nama[NOMOR] = { nama: "SCM Budi", namaWa: "Budi" };
  assert.equal(await x.alur.gantiNama("ARIFIN", NOMOR), 2);
  for (const s of sesi(x.gudang)) assert.deepEqual([s.nama, kenaliSesi(s, {}, SETELAN_AWAL).jenis, kenaliSesi(s, {}, SETELAN_AWAL).bagian], ["SCM Budi", "internal", "scm"]);
});

test("nama yang belum terbaca tidak menghapus nama yang sudah tersimpan", async () => {
  const x = siapkan({ nama: { [NOMOR]: { nama: "Pak Budi", namaWa: "Budi" } } });
  await x.alur.muat();
  await x.alur.terima("ARIFIN", [p("masuk", T("09:00"), "halo")]);
  delete x.nama[NOMOR];
  await x.alur.terima("ARIFIN", [p("masuk", T("09:10"), "ada cat?")]);
  assert.equal(sesi(x.gudang)[0].nama, "Pak Budi");
});

test("nomor yang chat ke beberapa toko dihitung per toko", async () => {
  const { alur, banyak } = siapkan();
  await alur.muat();
  for (const k of ["ARIFIN", "TJ", "AF"]) await alur.terima(k, [p("masuk", T("09:00"), "mutasi barang")]);
  assert.deepEqual(banyak.at(-1), [NOMOR, 3, 0]);
});

test("nomor yang chat hampir setiap hari dihitung jumlah chatnya dalam 30 hari", async () => {
  const { alur, gudang, banyak } = siapkan();
  await alur.muat();
  const hari = (n) => T("09:00") - n * 24 * 3600e3;
  // Riwayat 12 hari dibaca sekaligus, ditambah satu chat yang sudah lewat 30 hari.
  await alur.terima("ARIFIN", [40, ...Array.from({ length: 12 }, (_, i) => 12 - i)].map((n) => p("masuk", hari(n), "stok ada?")));
  assert.deepEqual(banyak.at(-1), [NOMOR, 1, 12]);
  // Hari berikutnya, setelah penghubung dinyalakan ulang.
  const b = siapkan({ gudang, kini: T("16:00") });
  await b.alur.muat(T("08:00"));
  await b.alur.terima("ARIFIN", [p("masuk", T("09:00"), "stok ada?")]);
  assert.deepEqual(b.banyak.at(-1), [NOMOR, 1, 13]);
  const c = siapkan();
  await c.alur.muat();
  await c.alur.terima("ARIFIN", [3, 2, 1, 0].map((n) => p("masuk", hari(n), "halo")));
  assert.equal(c.banyak.at(-1)[2], 0, "customer biasa tidak perlu dihitung, supaya hemat kuota baca");
});

test("obrolan sangat panjang dilanjutkan di sesi berikutnya", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  await alur.terima("ARIFIN", Array.from({ length: 620 }, (_, i) => p(i % 2 ? "keluar" : "masuk", T("09:00") + i * 1000, `pesan ${i}`)));
  assert.deepEqual([...gudang.isiChat.values()].map((x) => x.pesan.length).sort((a, b) => b - a), [500, 120]);
});

test("hitung ulang memakai jam buka terbaru dan hanya menulis yang berubah", async () => {
  const x = siapkan({ setelan: { ...SETELAN_AWAL } });
  await x.alur.muat();
  await x.alur.terima("ARIFIN", [p("masuk", T("09:00"), "ada cat?"), p("keluar", T("09:04"), "Ada Pak")]);
  await x.alur.terima("ARIFIN", [p("masuk", T("07:00"), "ada kuas?", { nomor: "6281234567802" }), p("keluar", T("08:10"), "Ada Bu", { nomor: "6281234567802" })]);
  x.gudang.tulisSesi = 0;
  assert.equal(await x.alur.hitungUlang(), 2);
  assert.equal(x.gudang.tulisSesi, 0);
  const s2 = siapkan({ gudang: x.gudang, setelan: { ...SETELAN_AWAL, jamBuka: "07:00" } });
  assert.equal(await s2.alur.hitungUlang(), 2);
  assert.equal(x.gudang.tulisSesi, 1, "hanya chat jam 7 yang angkanya berubah");
  assert.equal(sesi(x.gudang)[0].respon, 70 * 60);
});

test("angka baru dilengkapi di chat lama: hanya yang belum ada yang ditulis, angka lain dan tanda dari orang tidak disentuh", async () => {
  const NOTA = "*Rincian Belanja:*\n- CAT EKSTERIOR 3.5L x2.0: Rp 526,012.00\n\n*Total Belanja:* Rp 526,012.00";
  const x = siapkan();
  await x.alur.muat();
  await x.alur.terima("ARIFIN", [p("masuk", T("09:00"), "ada cat eksterior?"), p("keluar", T("09:04"), "Ada Pak"), p("keluar", T("09:30"), NOTA)]);
  await x.alur.terima("ARIFIN", [p("masuk", T("09:10"), "ada kuas?", { nomor: "6281234567802" }), p("keluar", T("09:12"), "Ada Bu", { nomor: "6281234567802" })]);
  assert.deepEqual(sesi(x.gudang).map((s) => [s.nota, s.notaNilai]), [[true, 526012], [false, 0]], "chat baru langsung membawa angka nota");
  // Seperti sesi yang ditulis versi lama: belum punya angka nota, angka lainnya dari hitungan lama, dan sudah ada tanda dari orang.
  for (const s of x.gudang.sesi.values()) {
    delete s.nota;
    delete s.notaNilai;
    Object.assign(s, { respon: 999, hasil: "tidak", catatan: "ditandai orang" });
  }
  x.gudang.tulisSesi = 0;
  assert.deepEqual(await x.alur.lengkapi(), { n: 2, berubah: 1 });
  assert.equal(x.gudang.tulisSesi, 1, "sesi tanpa nota tidak ditulis sama sekali");
  const [a, b] = sesi(x.gudang);
  assert.deepEqual([a.nota, a.notaNilai, a.respon, a.hasil, a.catatan], [true, 526012, 999, "tidak", "ditandai orang"]);
  assert.deepEqual(["nota" in b, b.respon, b.hasil], [false, 999, "tidak"]);
  assert.deepEqual(await x.alur.lengkapi(), { n: 2, berubah: 0 }, "dijalankan lagi tidak menulis apa pun");
});

test("chat lama yang tertulis menunggu padahal sudah ditutup customer berhenti menunggu, dan tidak pernah sebaliknya", async () => {
  const x = siapkan();
  await x.alur.muat();
  // Sudah dijawab, lalu customer pamit dengan ucapan terima kasih. Versi lama menghitungnya menunggu.
  await x.alur.terima("ARIFIN", [p("masuk", T("13:40"), "cat tembok putih 5 kg ready?"), p("keluar", T("13:45"), "Ready Kak, 185 ribu"), p("masuk", T("13:52"), "Baik kak, makasih infonya.. nnt kalau jadi kesana")]);
  // Pertanyaan yang memang belum dijawab.
  await x.alur.terima("ARIFIN", [p("masuk", T("14:00"), "ada kuas 3 inch?", { nomor: "6281234567802" })]);
  // Sudah dibalas.
  await x.alur.terima("ARIFIN", [p("masuk", T("14:10"), "ada thinner?", { nomor: "6281234567803" }), p("keluar", T("14:12"), "Ada Bu", { nomor: "6281234567803" })]);
  // Belum dijawab, tetapi di database tertulis tidak menunggu: tidak boleh dibuat menunggu dari sini.
  await x.alur.terima("ARIFIN", [p("masuk", T("14:20"), "ada amplas?", { nomor: "6281234567804" })]);
  const urut = () => [...x.gudang.sesi.values()].sort((a, b) => a.mulai - b.mulai); // isi gudangnya sendiri, supaya bisa diubah seperti tulisan versi lama
  assert.deepEqual(urut().map((s) => s.menunggu), [false, true, false, true], "chat baru langsung dihitung dengan cara sekarang");
  // Seperti sesi yang ditulis versi lama: pamit masih dihitung menunggu. Sesi ketiga dibuat berbeda dari hitungan, untuk memastikan tidak disentuh.
  const [pamit, , dibalas, terbalik] = urut();
  Object.assign(pamit, { menunggu: true, menungguSejak: T("13:52"), hasil: "tidak", catatan: "ditandai orang" });
  Object.assign(dibalas, { respon: 999 });
  Object.assign(terbalik, { menunggu: false, menungguSejak: null });
  x.gudang.tulisSesi = 0;
  assert.deepEqual(await x.alur.lengkapi(), { n: 4, berubah: 1 });
  assert.equal(x.gudang.tulisSesi, 1, "hanya chat yang ditutup customer yang ditulis");
  const [a, b, c, d] = urut();
  assert.deepEqual([a.menunggu, a.menungguSejak, a.hasil, a.catatan], [false, null, "tidak", "ditandai orang"]);
  assert.deepEqual([b.menunggu, b.menungguSejak], [true, T("14:00")], "yang benar-benar menunggu tetap menunggu");
  assert.deepEqual([c.menunggu, c.respon], [false, 999]);
  assert.deepEqual([d.menunggu, d.menungguSejak], [false, null], "tidak pernah dibuat menunggu dari sini");
  assert.deepEqual(await x.alur.lengkapi(), { n: 4, berubah: 0 });
});

test("chat dua nomor yang datang bersamaan tidak saling menimpa", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  await Promise.all(Array.from({ length: 30 }, (_, i) => alur.terima("ARIFIN", [p(i % 2 ? "keluar" : "masuk", T("09:00") + i * 1000, `pesan ${i}`, { nomor: i % 3 ? NOMOR : "6281234567802" })])));
  assert.equal(gudang.sesi.size, 2);
  assert.equal([...gudang.isiChat.values()].reduce((a, x) => a + x.pesan.length, 0), 30);
});

test("hitungan harian: angka nomor yang sering chat dihitung lagi dari database, yang sudah jarang keluar dari Perlu dicek", async () => {
  const { alur, jam } = siapkan({ kini: T("10:00") });
  await alur.muat();
  for (let i = 7; i > 0; i--) await alur.terima("ARIFIN", [p("masuk", T("09:00", tambahHari("2026-12-22", -i)), "harga cat berapa?")]);
  const internal = new DaftarInternal({ db: dbTiruan(), catat: diam, setelan: () => SETELAN_AWAL, namaToko: () => ({}), jeda: 1 });
  internal.multi = { [NOMOR]: 3 };
  internal.sering = { [NOMOR]: 14 };
  await alur.hitungLagiNomor(internal);
  assert.deepEqual([internal.sering, internal.multi], [{ [NOMOR]: 7 }, {}], "7 chat dalam 30 hari, semuanya ke satu toko");
  jam.kini += 27 * 24 * 3600e3;
  await alur.hitungLagiNomor(internal);
  assert.deepEqual(internal.sering, {}, "tinggal 2 chat dalam 30 hari terakhir");
});

test("telepon yang tersambung masuk ke chat yang sedang berjalan sebagai balasan, dan tidak pernah membuka chat baru", async () => {
  const { alur, gudang } = siapkan();
  await alur.muat();
  const telepon = (at, teks, id, nomor = NOMOR) => ({ nomor, lid: "", namaWa: "", pesan: { id, arah: "keluar", tipe: "telepon", teks, at } });
  // Telepon dari nomor yang tidak pernah chat: tidak ada chat baru.
  assert.equal(await alur.terima("ARIFIN", [telepon(T("09:00"), "Dari customer, diangkat toko", "telepon-X", "6281234567899")]), 0);
  assert.equal(sesi(gudang).length, 0);
  // Customer bertanya, lalu menelepon dan diangkat: chatnya terhitung dibalas saat telepon diangkat.
  await alur.terima("ARIFIN", [p("masuk", T("12:33"), "dimana lokasinya kak?"), p("masuk", T("12:37"), "lokasi dimana?")]);
  assert.equal(sesi(gudang)[0].menunggu, true);
  assert.equal(await alur.terima("ARIFIN", [telepon(T("12:38"), "Dari customer, diangkat toko", "telepon-A")]), 1);
  let [s, ...lain] = sesi(gudang);
  assert.equal(lain.length, 0);
  assert.deepEqual([s.menunggu, s.respon, s.dibalas, s.telepon, s.nKeluar], [false, 300, true, true, 1]);
  // Panggilan yang sama datang lagi sebagai catatan panggilan di chat: tidak dicatat dua kali, tetapi lamanya dipakai.
  assert.equal(await alur.terima("ARIFIN", [telepon(T("12:42"), "Dari customer, tersambung 4 mnt", "WA-LOG-1")]), 0);
  [s] = sesi(gudang);
  assert.deepEqual([s.nKeluar, s.respon, gudang.isiChat.get(s.id).pesan.filter((x) => x.tipe === "telepon").map((x) => x.teks)], [1, 300, ["Dari customer, tersambung 4 mnt"]]);
  assert.equal(await alur.terima("ARIFIN", [telepon(T("12:38"), "Dari customer, diangkat toko", "telepon-A")]), 0, "kabar yang sama dikirim ulang");
  // Telepon lain lebih dari 15 menit kemudian adalah panggilan yang berbeda.
  assert.equal(await alur.terima("ARIFIN", [telepon(T("13:30"), "Dari toko, tersambung 1 mnt", "WA-LOG-2")]), 1);
  assert.equal(gudang.isiChat.get(sesi(gudang)[0].id).pesan.filter((x) => x.tipe === "telepon").length, 2);
  // Customer menunggu sejak kemarin sore, toko menelepon pagi ini sesudah jeda 12 jam: teleponnya milik chat yang menunggu itu.
  const B = "6281234567855";
  await alur.terima("ARIFIN", [p("masuk", T("16:30", "2026-12-21"), "kak cat genteng merah ada?", { nomor: B })]);
  assert.equal(await alur.terima("ARIFIN", [telepon(T("09:10"), "Dari toko, tersambung 3 mnt", "WA-LOG-3", B)]), 1);
  const b = sesi(gudang).filter((x) => x.nomor === B);
  assert.equal(b.length, 1);
  assert.deepEqual([b[0].menunggu, b[0].dibalas, b[0].telepon], [false, true, true]);
});
