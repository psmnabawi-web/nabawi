import test from "node:test";
import assert from "node:assert/strict";
import { SETELAN_AWAL as S, TOKO_AWAL } from "../shared/defaults.mjs";
import * as E from "../shared/engine.mjs";
import { teksLaporanToko, teksLaporanManajemen, durasi, tanggalPanjang } from "../shared/laporan.mjs";

const toko = TOKO_AWAL[0];
const T = (hhmm, tgl = "2026-12-22") => E.dariWib(tgl, hhmm);
let n = 0;
const masuk = (at, teks, tipe = "teks") => ({ id: `m${++n}`, arah: "masuk", tipe, teks, at });
const keluar = (at, teks, tipe = "teks") => ({ id: `k${++n}`, arah: "keluar", tipe, teks, at });
const hitung = (p, t = toko) => E.hitungSesi(E.urutkanPesan(p), t, S);

test("waktu WIB tidak tergantung zona waktu perangkat", () => {
  assert.deepEqual(E.wib(Date.UTC(2026, 11, 22, 17, 30)), { tanggal: "2026-12-23", jam: 0, menit: 30, hari: 3, hhmm: "00:30" });
  assert.equal(E.dariWib("2026-12-23", "00:30"), Date.UTC(2026, 11, 22, 17, 30));
  assert.equal(E.tambahHari("2026-12-31", 1), "2027-01-01");
  assert.equal(E.selisihHari("2026-12-01", "2026-12-31"), 30);
  assert.equal(E.daftarTanggal("2026-12-30", "2027-01-02").length, 4);
});

test("sesi baru hanya bila jeda lebih dari 12 jam", () => {
  const p = [masuk(T("08:00"), "halo"), keluar(T("20:00"), "ya"), masuk(T("08:01", "2026-12-23"), "lagi")];
  assert.equal(E.pecahSesi(p, S).length, 2);
  assert.equal(E.pecahSesi([p[1], p[0]], S).length, 1, "urutan masuk tidak berpengaruh, jeda tepat 12 jam masih satu sesi");
  assert.equal(E.pecahSesi([p[0], p[0]], S)[0].length, 1, "pesan ganda dibuang");
});

test("respon pertama dihitung dari chat pertama pelanggan ke balasan pertama kru", () => {
  const r = hitung([masuk(T("09:00"), "ada cat jotun?"), masuk(T("09:02"), "yang putih"), keluar(T("09:04"), "Ada Pak"), keluar(T("09:05"), "mau berapa?")]);
  assert.equal(r.respon, 240);
  assert.equal(r.lead, true);
  assert.equal(E.dalamSla(r, S), true);
});

test("batas SLA: tepat 5 menit masih masuk, 5 menit 1 detik tidak", () => {
  const a = hitung([masuk(T("09:00"), "halo"), keluar(T("09:05"), "iya")]);
  const b = hitung([masuk(T("09:00"), "halo"), keluar(T("09:05") + 1000, "iya")]);
  assert.equal(E.dalamSla(a, S), true);
  assert.equal(E.dalamSla(b, S), false);
});

test("balasan otomatis dilewati", () => {
  const p = [masuk(T("09:00"), "halo"), keluar(T("09:00") + 2000, "Selamat datang di Inti Warna, mohon tunggu sebentar"), keluar(T("09:08"), "Siang Pak")];
  const r = hitung(p);
  assert.equal(r.otomatis, true);
  assert.equal(r.respon, 480);
  const hanya = hitung(p.slice(0, 2));
  assert.equal(hanya.respon, null);
  assert.equal(hanya.menunggu, true, "pelanggan yang baru dapat balasan otomatis tetap menunggu");
  const pendek = hitung([masuk(T("09:00"), "halo"), keluar(T("09:00") + 3000, "Ada Pak")]);
  assert.equal(pendek.respon, 3, "balasan pendek yang cepat dianggap balasan manusia");
});

test("waktu di luar jam buka tidak dihitung ke waktu respon", () => {
  // Toko buka 08.00-17.00. Chat malam dibalas besok 08.10 = 10 menit.
  const malam = hitung([masuk(T("22:15"), "halo"), keluar(T("08:10", "2026-12-23"), "pagi")]);
  assert.equal(malam.respon, 600);
  assert.equal(malam.waktu, "luar");
  assert.equal(malam.dalamJam, false);
  assert.equal(E.dalamSla(malam, S), false);
  // Dibalas malam itu juga = 0 menit, dihitung sesuai target.
  const rajin = hitung([masuk(T("22:15"), "halo"), keluar(T("22:40"), "malam Pak")]);
  assert.equal(rajin.respon, 0);
  assert.equal(E.dalamSla(rajin, S), true);
  // Masuk 16.58, dibalas 08.02 besok = 2 menit sore + 2 menit pagi.
  assert.equal(hitung([masuk(T("16:58"), "halo"), keluar(T("08:02", "2026-12-23"), "pagi")]).respon, 240);
  assert.equal(E.detikBuka(T("09:00"), T("09:00", "2026-12-24"), toko, S), 2 * 9 * 3600, "dua hari buka penuh = 18 jam");
  assert.equal(E.detikBuka(T("09:05"), T("09:00"), toko, S), 0);
  for (const jam of ["07:59", "17:00", "22:15"]) assert.equal(hitung([masuk(T(jam), "halo")]).waktu, "luar", jam);
  assert.equal(hitung([masuk(T("08:00"), "halo")]).waktu, "pagi");
  assert.equal(hitung([masuk(T("12:00"), "halo")]).waktu, "siang");
});

test("jam buka 24 jam dan jam buka lewat tengah malam", () => {
  const penuh = { ...toko, jamBuka: "00:00", jamTutup: "00:00" };
  assert.equal(E.bukaPada(T("03:00"), penuh, S), true);
  assert.equal(hitung([masuk(T("03:00"), "halo"), keluar(T("03:07"), "iya")], penuh).respon, 420);
  const lewat = { ...toko, jamBuka: "20:00", jamTutup: "02:00" };
  assert.equal(E.bukaPada(T("01:00"), lewat, S), true);
  assert.equal(E.bukaPada(T("03:00"), lewat, S), false);
  assert.equal(hitung([masuk(T("01:50"), "halo"), keluar(T("20:05"), "iya")], lewat).respon, 900);
});

test("jam buka khusus toko dipakai bila diisi", () => {
  const malam = { ...toko, jamTutup: "21:00" };
  const r = hitung([masuk(T("19:00"), "halo")], malam);
  assert.equal(r.dalamJam, true);
  assert.equal(r.waktu, "siang", "di luar blok tetapi masih buka ikut blok terakhir");
});

test("belum dibalas dihitung terpisah, bukan sebagai lewat target", () => {
  const r = { toko: "ARIFIN", hasil: "", ...hitung([masuk(T("09:00"), "halo")]) };
  assert.equal(E.dalamSla(r, S), null);
  assert.equal(E.tidakDibalas(r), true);
  assert.deepEqual(E.tandaSesi(r, S, T("09:04"), toko), ["tunggu"]);
  assert.deepEqual(E.tandaSesi(r, S, T("09:15"), toko), ["lama"]);
  assert.deepEqual(E.tandaSesi(r, S, T("09:01", "2026-12-24"), toko), ["tidak"], "lewat 48 jam tidak lagi menunggu, tetapi tetap tidak dibalas");
  // Chat malam: pukul 08.05 baru dihitung menunggu 5 menit.
  const malam = { toko: "ARIFIN", hasil: "", ...hitung([masuk(T("21:00"), "halo")]) };
  assert.equal(E.lamaMenunggu(malam, T("08:05", "2026-12-23"), toko, S), 300);
});

test("menunggu balasan: penutup pelanggan tidak dihitung, jawaban atas pertanyaan kru dihitung", () => {
  const dasar = [masuk(T("09:00"), "ada cat?"), keluar(T("09:01"), "Ada Pak, stok lengkap")];
  assert.equal(hitung([...dasar, masuk(T("09:02"), "ok makasih kak")]).menunggu, false);
  assert.equal(hitung([...dasar, masuk(T("09:02"), "🙏👍")]).menunggu, false);
  assert.equal(hitung([...dasar, masuk(T("09:02"), "", "stiker")]).menunggu, false);
  assert.equal(hitung([...dasar, masuk(T("09:02"), "yang 5 kg berapa")]).menunggu, true);
  assert.equal(hitung([...dasar, masuk(T("09:02"), "", "foto")]).menunggu, true);
  assert.equal(hitung([...dasar, masuk(T("09:02"), "kak?")]).menunggu, true, "panggilan bukan penutup");
  assert.equal(hitung([...dasar, masuk(T("09:02"), "Pak")]).menunggu, true, "panggilan bukan penutup");
  assert.equal(hitung([...dasar, masuk(T("09:02"), "?")]).menunggu, true);
  const tanya = [masuk(T("09:00"), "ada cat?"), keluar(T("09:01"), "Ada, jadi ambil yang 20 kg Pak?")];
  assert.equal(hitung([...tanya, masuk(T("09:02"), "iya")]).menunggu, true);
  assert.equal(hitung([...tanya, masuk(T("09:02"), "nanti dulu ya, makasih")]).menunggu, true);
  assert.equal(hitung([...tanya, masuk(T("09:02"), "makasih pak")]).menunggu, false);
  const r = hitung([...dasar, masuk(T("09:03"), "berapa?"), masuk(T("09:04"), "kak?")]);
  assert.equal(r.menungguSejak, T("09:03"));
});

test("suhu dan indikasi closing dari kata kunci", () => {
  assert.equal(hitung([masuk(T("09:00"), "Halo kak")]).suhu, "cold");
  assert.equal(hitung([masuk(T("09:00"), "harganya berapa ya")]).suhu, "warm");
  assert.equal(hitung([masuk(T("09:00"), "Minta no rek, saya transfer")]).suhu, "hot");
  assert.equal(hitung([masuk(T("09:00"), "pesanan")]).suhu, "cold", "kata utuh: pesanan bukan pesan");
  assert.equal(hitung([masuk(T("09:00"), "catat ya")]).suhu, "cold", "kata utuh: catat bukan cat");
  assert.equal(hitung([masuk(T("09:00"), "halo"), keluar(T("09:01"), "kirim ke mana?")]).suhu, "cold", "kata dari kru tidak menaikkan suhu");
  assert.equal(hitung([masuk(T("09:00"), "sudah saya transfer ya")]).indikasi, true);
});

test("suhu: jumlah barang, lokasi, setuju setelah diajak, dan batal", () => {
  assert.equal(hitung([masuk(T("09:00"), "saya perlu 3 pail")]).suhu, "hot");
  assert.equal(hitung([masuk(T("09:00"), "harga 1 galon berapa")]).suhu, "warm", "jumlah di pertanyaan harga tetap Warm");
  assert.equal(hitung([masuk(T("09:00"), "", "lokasi")]).suhu, "hot");
  assert.equal(hitung([masuk(T("09:00"), "", "foto")]).suhu, "warm");
  assert.equal(hitung([masuk(T("09:00"), "belum beli, tanya dulu")]).suhu, "cold");
  assert.equal(hitung([masuk(T("09:00"), "ga jadi pesan ya kak, harganya mahal")]).suhu, "warm");
  const ajak = [masuk(T("09:00"), "halo"), keluar(T("09:01"), "Ada Pak, mau dikirim?")];
  const setuju = hitung([...ajak, masuk(T("09:02"), "boleh kak")]);
  assert.equal(setuju.suhu, "hot");
  assert.equal(setuju.ajak, true);
  assert.equal(setuju.menunggu, true, "setuju harus dilanjutkan kru");
  assert.deepEqual(setuju.alasanSuhu, ["setuju: boleh"]);
  assert.equal(hitung([...ajak, masuk(T("09:02"), "ok makasih")]).suhu, "cold");
  assert.equal(hitung([masuk(T("09:00"), "halo"), keluar(T("09:01"), "Ada Pak"), masuk(T("09:02"), "boleh")]).suhu, "cold", "tanpa ajakan, boleh bukan Hot");
});

test("salam, semua balasan, nama kru, dan indikasi closing", () => {
  const r = E.hitungSesi(
    E.urutkanPesan([masuk(T("09:00"), "harga cat?"), keluar(T("09:03"), "Selamat pagi, dengan Inti Warna. Kirim nota ya -Dewi"), masuk(T("09:10"), "oke saya pesan"), keluar(T("09:20"), "Pembayaran diterima Pak")]),
    toko, S, { kru: ["Dewi", "Fajar"] },
  );
  assert.equal(r.salam, true);
  assert.equal(r.respon, 180);
  assert.equal(r.balasN, 2);
  assert.equal(r.balasTotal, 180 + 600);
  assert.equal(r.balasMaks, 600);
  assert.equal(r.kruAuto, "Dewi");
  assert.equal(r.indikasiKet, "kru: pembayaran diterima");
  assert.equal(hitung([masuk(T("09:00"), "halo"), keluar(T("09:01"), "Ada")]).salam, false);
  assert.equal(hitung([masuk(T("09:00"), "halo")]).salam, null);
  assert.equal(E.kruDiPesan("siap kak ~ fajar", ["Dewi", "Fajar"]), "Fajar");
  assert.equal(E.kruDiPesan("terima kasih (Dewi)", ["Dewi"]), "Dewi");
  assert.equal(E.kruDiPesan("ok kak", ["Dewi"]), "");
  // Keterangan per pesan untuk gelembung chat
  const ket = [];
  hitungKet([masuk(T("09:00"), "halo"), keluar(T("09:00") + 2000, "Selamat datang di Inti Warna, mohon tunggu sebentar"), keluar(T("09:04"), "Siang Pak")], ket);
  assert.deepEqual(ket, [[false, null], [true, null], [false, 240]]);
});
function hitungKet(p, ket) {
  E.hitungSesi(p, toko, S, { saatPesan: (_, k) => ket.push([k.otomatis, k.detik]) });
}

test("balasan otomatis dibandingkan dengan chat pertama yang belum dibalas", () => {
  const r = hitung([masuk(T("09:00"), "halo"), masuk(T("09:06"), "ada orangnya?"), keluar(T("09:06") + 5000, "Selamat pagi Pak, maaf menunggu ya")]);
  assert.equal(r.otomatis, false, "kru yang membalas 5 detik setelah chat kedua tetap kru");
  assert.equal(r.respon, 365);
});

test("sesi yang dimulai toko bukan lead", () => {
  const r = hitung([keluar(T("09:00"), "Pak, promo minggu ini"), masuk(T("09:30"), "berapa")]);
  assert.equal(r.lead, false);
  assert.equal(r.respon, null);
  assert.equal(E.dalamSla(r, S), null);
  const k = E.rekap([{ ...r, hasil: "" }], S, T("09:40"));
  assert.equal(k.leads, 0);
  assert.equal(k.followUp, 1);
  assert.equal(k.followUpDibalas, 1);
});

test("rekap: konversi, SLA, median, bukan calon pembeli dikeluarkan", () => {
  const buat = (hhmm, menit, ekstra = {}) => ({ toko: "ARIFIN", hasil: "", ...hitung([masuk(T(hhmm), "harga"), keluar(T(hhmm) + menit * 60000, "Ada")]), ...ekstra });
  const list = [
    buat("09:00", 2, { hasil: "closing", nilai: 1000000 }),
    buat("09:10", 4, { hasil: "tidak", alasan: "stok" }),
    buat("09:20", 10, { hasil: "tidak", alasan: "stok" }),
    buat("09:30", 1, { hasil: "bukan" }),
    buat("09:40", 3),
    { ...buat("09:50", 3), abaikan: true },
  ];
  const r = E.rekap(list, S, T("16:00"));
  assert.equal(r.leads, 4);
  assert.equal(r.bukan, 1);
  assert.equal(r.closing, 1);
  assert.equal(r.konversi, 0.25);
  assert.equal(r.slaDasar, 4);
  assert.equal(r.slaOk, 3);
  assert.equal(r.responMedian, 210);
  assert.equal(r.belum, 1);
  assert.equal(r.perluTandai, 1);
  assert.equal(r.nilai, 1000000);
  assert.deepEqual(E.rekapAlasan(list, S).map((a) => [a.nama, a.n, a.persen]), [["Stok kosong/tidak dijual", 2, 1]]);
  assert.equal(E.rekap([], S).slaPersen, null);
});

test("skor review mengabaikan Tidak perlu", () => {
  const j = { salam: "ya", sla: "ya", gali: "tidak", info: "ya", hitung: "na", alternatif: "na", ajak: "tidak", tutup: "ya" };
  assert.equal(E.skorReview(j, S), 67);
  assert.equal(E.skorReview({}, S), null);
  const r = E.rekapReview([{ kru: "Rina", review: { skor: 67, item: j } }, { kru: "Rina", review: { skor: 100, item: {} } }], (s) => s.kru, S);
  assert.equal(r[0].skor, 84);
});

test("nomor", () => {
  assert.equal(E.rapikanNomor("0812-3456 7890"), "6281234567890");
  assert.equal(E.rapikanNomor("+62 812 3456 7890"), "6281234567890");
  assert.equal(E.rapikanNomor("81234567890"), "6281234567890");
  assert.equal(E.nomorSah("6281234567890"), true);
  assert.equal(E.nomorSah("0812"), false);
  assert.equal(E.tampilNomor("6281234567890"), "+62 812-3456-7890");
  assert.equal(E.samarkanNomor("6281234567890"), "…7890");
});

test("teks laporan", () => {
  assert.equal(durasi(45), "45 dtk");
  assert.equal(durasi(3600), "1 jam");
  assert.equal(durasi(4800), "1 jam 20 mnt")
  assert.equal(durasi(51 * 3600), "2 hari 3 jam");
  assert.equal(durasi(null), "-");
  assert.equal(tanggalPanjang("2026-12-23"), "Rabu, 23 Des 2026");
  const s = { toko: "ARIFIN", hasil: "", nama: "Contoh", nomor: "628000000001", ...hitung([masuk(T("09:00"), "harga cat")]) };
  const t = teksLaporanToko({ toko, sesi: [s], tanggal: "2026-12-22", setelan: S, now: T("17:15") });
  assert.match(t, /Leads: 1/);
  assert.match(t, /Balas 1 chat yang menunggu/);
  assert.match(t, /…0001/);
  assert.ok(!t.includes("628000000001"), "nomor lengkap tidak ikut terkirim ke grup");
  const m = teksLaporanManajemen({ toko: TOKO_AWAL, sesi: [s], perangkat: { ARIFIN: { status: "tersambung" } }, tanggal: "2026-12-22", setelan: S, now: T("17:15") });
  assert.match(m, /Arifin: 1 leads, dalam target -, tidak dibalas 1, closing 0/);
  assert.match(m, /WhatsApp belum tersambung: Tunas Jaya/);
  assert.match(teksLaporanToko({ toko, sesi: [], tanggal: "2026-12-22", setelan: S }), /Belum ada chat/);
});
