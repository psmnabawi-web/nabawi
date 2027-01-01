import test from "node:test";
import assert from "node:assert/strict";
import { DAFTAR_KATA, SETELAN_AWAL as S, TOKO_AWAL, setelanDisimpan } from "../shared/defaults.mjs";
import * as E from "../shared/engine.mjs";
import { daftarJam, durasi, grupRekap, jadwalKirim, kirimanBerikutnya, rentangKini, tanggalPanjang, teksLaporanManajemen, teksLaporanToko } from "../shared/laporan.mjs";
import { CONTOH_CHAT } from "./bantu/contoh-chat.mjs";
import { rataResponHari } from "../web/src/rata-respon.js";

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
  assert.equal(r.awalMasuk, true);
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
  assert.equal(hitung([...tanya, masuk(T("09:02"), "nanti dulu ya")]).menunggu, true);
  assert.equal(hitung([...tanya, masuk(T("09:02"), "nanti dulu ya, makasih")]).menunggu, false, "menolak sambil berterima kasih adalah pamit");
  assert.equal(hitung([...tanya, masuk(T("09:02"), "makasih pak")]).menunggu, false);
  const r = hitung([...dasar, masuk(T("09:03"), "berapa?"), masuk(T("09:04"), "kak?")]);
  assert.equal(r.menungguSejak, T("09:03"));
});

test("suhu dan indikasi closing dari kata kunci", () => {
  assert.equal(hitung([masuk(T("09:00"), "Halo kak")]).suhu, "cold");
  assert.equal(hitung([masuk(T("09:00"), "harganya berapa ya")]).suhu, "warm");
  assert.equal(hitung([masuk(T("09:00"), "Minta no rek, saya transfer")]).suhu, "hot");
  assert.equal(hitung([masuk(T("09:00"), "pesanan")]).suhu, "warm", "kata utuh: pesanan bukan pesan, jadi bukan Hot");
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

test("sesi yang dimulai toko bukan leads", () => {
  const r = hitung([keluar(T("09:00"), "Pak, promo minggu ini"), masuk(T("09:30"), "berapa")]);
  assert.equal(r.awalMasuk, false);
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
    buat("09:50", 3, { jenis: "internal", bagian: "scm" }),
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

/* ---------- customer dan internal ---------- */

const sesiKe = (nomor, nama, pesan, ekstra = {}) => ({ toko: "ARIFIN", hasil: "", nomor, nama, namaWa: "", ...hitung(pesan), ...ekstra });
const tanyaCat = () => [masuk(T("09:00"), "ada cat tembok putih?")];
const kosong = { isi: {}, customer: {}, tokoIw: {}, grup: {}, multi: {}, sering: {} };

test("chat yang isinya hanya sapaan belum dihitung leads", () => {
  for (const t of ["Halo kak", "halooo", "P", "Assalamualaikum", "assalamu'alaikum wr. wb.", "Selamat pagi admin", "permisi pak", "Halo Inti Warna", "kak?", "?", "🙏", "ok makasih kak", "Misi uda", "met siangg"])
    assert.equal(E.hanyaSapaan({ tipe: "teks", teks: t }, S), true, t);
  for (const t of ["mau tanya kak", "halo kak, ada cat jotun?", "harga berapa", "masih buka?", "2", "catnya sudah sampai", "pagi kak dulux putih ada"])
    assert.equal(E.hanyaSapaan({ tipe: "teks", teks: t }, S), false, t);
  assert.equal(E.hanyaSapaan({ tipe: "stiker" }, S), true);
  for (const tipe of ["foto", "suara", "lokasi", "telepon", "katalog", "pesanan"]) assert.equal(E.hanyaSapaan({ tipe }, S), false, tipe);
  const sapa = { toko: "ARIFIN", hasil: "", ...hitung([masuk(T("09:00"), "Halo kak"), keluar(T("09:03"), "Selamat pagi, ada yang bisa dibantu?")]) };
  assert.equal(E.chatCustomer(sapa), true);
  assert.equal(E.leadSah(sapa), false);
  assert.equal(E.belumBertanya(sapa), true);
  assert.equal(E.dalamSla(sapa, S), true, "respon tetap dinilai");
  assert.equal(E.perluDitandai(sapa, S, T("20:00")), false, "tidak perlu ditandai");
  assert.equal(E.leadSah({ ...sapa, hasil: "closing" }), true, "kalau kru menandai closing, tetap leads");
  const lanjut = { toko: "ARIFIN", hasil: "", ...hitung([masuk(T("09:00"), "Halo kak"), keluar(T("09:03"), "Pagi"), masuk(T("09:05"), "ada cat minyak hitam?")]) };
  assert.equal(E.leadSah(lanjut), true, "begitu bertanya langsung jadi leads");
  const diam = { toko: "ARIFIN", hasil: "", ...hitung([masuk(T("09:00"), "Halo kak")]) };
  assert.equal(E.tidakDibalas(diam), true, "sapaan yang tidak dibalas tetap terlihat");
});

test("leads harus bertanya, atau menyebut barang, harga, pesanan, atau toko", () => {
  const lead = (...p) => E.leadSah({ toko: "ARIFIN", hasil: "", ...hitung(p) });
  for (const t of ["yang 5 kg masih ada?", "bisa kredit ga", "kapan buka kak", "Kak jotun putih 2", "warna krem ready", "da, lai ado cat gading", "sudah sampai mana kak mobilnya", "berapo harga ember besak"]) assert.equal(lead(masuk(T("09:00"), t)), true, t);
  for (const t of ["barangnya sudah jalan belum", "buka gak kak", "dapat bonus tidak ya"]) assert.equal(lead(masuk(T("09:00"), t)), true, t);
  for (const t of ["mau tanya kak", "saya sudah di parkiran", "nanti saya kabari lagi ya kak", "oke pak saya tunggu", "belum kak", "kayaknya ga", "enggak pak"]) assert.equal(lead(masuk(T("09:00"), t)), false, t);
  // Pesan suara tidak bisa dibaca aplikasi, jadi dilihat dari jawaban kru. Balasan otomatis tidak membuktikan apa pun.
  const suara = masuk(T("09:00"), "", "suara");
  assert.equal(lead(suara), false);
  assert.equal(lead(suara, keluar(T("09:02"), "Ada Kak, yang galon 185 ribu")), true, "kru menjawab soal barang");
  assert.equal(lead(suara, keluar(T("09:02"), "Siap Kak, ditunggu")), false);
  assert.equal(lead(suara, keluar(T("09:00") + 3000, "Terima kasih sudah menghubungi kami. Tanyakan harga dan stok cat di sini, segera kami balas.")), false, "balasan otomatis");
  assert.equal(lead(masuk(T("09:00"), "Halo"), keluar(T("09:02"), "Halo Kak, mau cari cat apa?")), false, "yang baru menyapa belum bertanya");
});

test("penutup dengan huruf berulang tetap penutup, panggilan tetap bukan", () => {
  for (const t of ["okeee", "makasihhh kak", "siapp"]) assert.equal(E.pesanPenutup({ tipe: "teks", teks: t }, S), true, t);
  for (const t of ["pak", "kak", "bu?"]) assert.equal(E.pesanPenutup({ tipe: "teks", teks: t }, S), false, t);
});

test("ucapan pamit customer tidak dihitung menunggu balasan, permintaan dan pertanyaan di dalamnya tetap dihitung", () => {
  const pamit = (t, tipe = "teks") => E.pesanPamit({ tipe, teks: t }, S);
  for (const t of [
    "Baik kak, makasih infonya.. nnt kalau jadi kesana🙏", "Ok makasih kak, nanti saya ke toko aja", "Oke terima kasih banyak ya kak atas informasinya", "ga jadi kak, makasih ya",
    "Makasih kak, saya pikir-pikir dulu", "Siap kak makasih, besok saya mampir", "terima kasih kak sudah dibantu", "Makasih infonya kak, nanti saya diskusikan dulu sama suami",
  ]) assert.equal(pamit(t), true, t);
  for (const t of [
    "Makasih kak, yang 5 kg berapa?", "makasih kak, tolong kirim katalognya ya", "Terima kasih, saya transfer sekarang", "Makasih kak, jadi pesan 2 pail", "makasih, alamat tokonya dimana",
    "Ok kak ditunggu infonya ya, makasih", "makasih kak, nanti kabari ya kalau sudah ready", "Makasih kak saya tunggu", "makasih kak, bisa antar ga", "terima kasih, sudah saya transfer ya",
    "nanti kalau jadi saya ke sana", // tanpa ucapan terima kasih bukan pamit
    "Makasih ya kak. Oh iya untuk warna abu abu tua merk yang sama apakah tersedia juga untuk ukuran lima kilo dan dua puluh lima kilo", // terlalu panjang untuk sekadar pamit
  ]) assert.equal(pamit(t), false, t);
  assert.equal(pamit("makasih infonya kak", "foto"), false, "foto dengan keterangan tetap perlu dilihat kru");

  const tanya = masuk(T("13:40"), "Kak cat tembok putih 5 kg ready?");
  const jawab = keluar(T("13:45"), "Selamat siang, dengan Inti Warna. Ready Kak, 185 ribu. Mau diambil kapan?");
  const pamitan = masuk(T("13:52"), "Baik kak, makasih infonya.. nnt kalau jadi kesana🙏");
  const s = hitung([tanya, jawab, pamitan]);
  assert.deepEqual([s.menunggu, s.menungguSejak, s.respon, s.nMasuk], [false, null, 300, 2], "sesudah dijawab, pamit customer tidak membuat chat menunggu lagi");
  assert.equal(hitung([tanya, jawab, masuk(T("13:52"), "Makasih kak, saya tunggu ya")]).menunggu, true, "customer yang menunggu kabar tetap dihitung");
  // Pertanyaan yang belum dijawab tetap menunggu sejak pertanyaannya, walaupun customer lalu pamit.
  const belum = hitung([tanya, pamitan]);
  assert.deepEqual([belum.menunggu, belum.menungguSejak], [true, T("13:40")]);
  // Di daftar menunggu dan di rata-rata laporan grup chat itu terhitung dibalas 5 menit, bukan menunggu berjam-jam.
  const sesi = [{ id: "a", toko: toko.kode, nomor: "1", kontak: `${toko.kode}_1`, nama: "", namaWa: "", hasil: "", ...s }];
  assert.equal(E.menungguBalasan(E.kenaliSemua(sesi, [], S)[0], T("16:43")), false);
  assert.deepEqual(E.responBerjalan(sesi, () => toko, S, T("16:43")), { rata: 300, dibalas: 1, belum: 0, n: 1 });
});

test("customer dan internal: tanda manual, nomor toko, dan grup lebih kuat dari nama", () => {
  const kenal = (s, d) => E.kenaliSesi(s, { ...kosong, ...d }, S);
  const s = sesiKe("628111", "Pak Rudi", tanyaCat());
  assert.deepEqual(kenal(s, {}), { jenis: "customer", bagian: "", sebab: "Tidak ada tanda internal", manual: false });
  assert.deepEqual(kenal(s, { isi: { 628111: { bagian: "scm", oleh: "Admin" } } }), { jenis: "internal", bagian: "scm", sebab: "Ditandai internal oleh Admin", manual: true });
  assert.equal(kenal(s, { tokoIw: { 628111: "TJ" } }).bagian, "toko");
  assert.equal(kenal(s, { tokoIw: { 628111: "TJ" } }).jenis, "internal");
  const g = kenal(s, { grup: { 628111: "Koordinasi Gudang IW" } });
  assert.deepEqual([g.jenis, g.bagian], ["internal", "gudang"]);
  assert.equal(kenal(s, { grup: { 628111: "Koordinasi" } }).bagian, "lain");
  // Orang selalu menang dari mesin.
  assert.equal(kenal(s, { customer: { 628111: { oleh: "Kepala" } }, tokoIw: { 628111: "TJ" }, grup: { 628111: "Kru IW" } }).jenis, "customer");
  assert.equal(kenal({ ...s, nama: "SCM Budi" }, { customer: { 628111: { oleh: "Kepala" } } }).jenis, "customer");
});

test("customer dan internal: nama kontak", () => {
  const jenis = (nama, namaWa = "", ekstra = {}) => E.kenaliSesi(sesiKe("628222", nama, tanyaCat(), { namaWa, ...ekstra }), kosong, S);
  for (const [nama, bagian] of [["SCM Budi", "scm"], ["Kepala Gudang", "gudang"], ["Rina IW", "kru"], ["Crew Plaju", "kru"], ["Admin IW Kertapati", "kru"], ["HRD Inti Warna", "pusat"]]) {
    const k = jenis(nama);
    assert.deepEqual([k.jenis, k.bagian], ["internal", bagian], nama);
  }
  // Nama yang ditulis orangnya sendiri di WhatsApp: hanya pasti bila menyebut Inti Warna.
  assert.equal(jenis("Budi IW Arifin", "Budi IW Arifin").jenis, "internal");
  assert.equal(jenis("Crew Event", "Crew Event").jenis, "cek");
  assert.equal(jenis("Pak Budi", "SCM").jenis, "cek");
  // Meragukan: masuk Perlu dicek, bukan langsung dibuang.
  for (const nama of ["Sales Nippon", "Gudang Panam", "Kurir Lalamove", "SPV Area", "Admin Toko Jaya"]) assert.equal(jenis(nama).jenis, "cek", nama);
  assert.equal(jenis("Sales Nippon").bagian, "supplier");
  // Kata utuh dan nama customer.
  for (const nama of ["Iwan", "Salesa", "Kruistin", "Pak Tukang Gudang", "Cust IW Budi", "Proyek Supervisor Hotel", ""]) assert.equal(jenis(nama).jenis, "customer", nama || "tanpa nama");
  // Hasil yang sudah ditandai kru menghapus keraguan, tetapi tidak mengalahkan nama yang pasti.
  assert.equal(jenis("Sales Nippon", "", { hasil: "closing" }).jenis, "customer");
  assert.equal(jenis("Sales Nippon", "", { hasil: "bukan" }).jenis, "customer");
  assert.equal(jenis("SCM Budi", "", { hasil: "closing" }).jenis, "internal");
});

test("customer dan internal: isi chat dan nomor yang chat ke banyak toko", () => {
  const isi = (...p) => sesiKe("628333", "Andi", p);
  const a = isi(masuk(T("09:00"), "Pak, surat jalannya sudah ada?"));
  assert.equal(a.kataDalam, "surat jalan");
  assert.deepEqual(E.kenaliSesi(a, kosong, S), { jenis: "cek", bagian: "", sebab: 'Isi chat memuat "surat jalan"', manual: false });
  const b = isi(masuk(T("09:00"), "dulux putih ada berapa?"), keluar(T("09:01"), "ada 5, mau transfer stok ke sana?"));
  assert.equal(E.kenaliSesi(b, kosong, S).jenis, "cek", "kata dari kru toko ikut dibaca");
  assert.equal(E.kenaliSesi(isi(masuk(T("09:00"), "saya sudah transfer, barang dikirim kapan?")), kosong, S).jenis, "customer", "transfer pembayaran bukan transfer stok");
  assert.equal(E.kenaliSesi(isi(masuk(T("09:00"), "kapan barang masuk lagi kak?")), kosong, S).jenis, "customer");
  const c = sesiKe("628333", "Andi", tanyaCat());
  assert.equal(E.kenaliSesi(c, { ...kosong, multi: { 628333: 2 } }, S).jenis, "customer");
  assert.equal(E.kenaliSesi(c, { ...kosong, multi: { 628333: 4 } }, S).sebab, "Chat ke 4 toko IW dalam 30 hari");
  assert.equal(E.kenaliSesi({ ...c, nama: "Andi Tukang" }, { ...kosong, multi: { 628333: 4 } }, S).jenis, "customer", "sudah disimpan sebagai customer");
  assert.equal(E.kenaliSesi(c, { ...kosong, sering: { 628333: 9 } }, S).jenis, "customer");
  assert.equal(E.kenaliSesi(c, { ...kosong, sering: { 628333: 12 } }, S).sebab, "Chat 12 kali dalam 30 hari");
  assert.equal(E.kenaliSesi(c, { ...kosong, customer: { 628333: { oleh: "Kepala" } }, sering: { 628333: 12 } }, S).jenis, "customer", "sudah dipastikan orang");
});

test("isi chat: yang menulis bukan pembeli", () => {
  for (const t of ["Kak ada customer nanya jotun 20L", "cust minta warna BM 2030", "pelanggannya nunggu di toko", "Saya Rudi dari Avian, mau mampir", "ini dari ekspedisi pak", "kami dari Shopee", "tolong absen dulu ya", "Pak mutasi stok sudah jalan"])
    assert.notEqual(E.bukanPembeli(t, S), "", t);
  for (const t of ["saya pelanggan lama", "customer saya minta warna putih", "promo untuk pelanggan baru ada?", "nomor customer service berapa", "ini cat dari Avian bagus ga", "saya mau dari nippon aja", "saya dari Panam, bisa antar?", "kami dari PT Karya mau minta penawaran cat", ""])
    assert.equal(E.bukanPembeli(t, S), "", t);
  assert.equal(E.kenaliSesi(sesiKe("628333", "", [masuk(T("09:00"), "Halo saya kurir, paketnya mau diantar")]), kosong, S).bagian, "ekspedisi", "bagiannya ditebak dari isinya");
  // Kata yang juga biasa ditulis kru ke customer hanya dibaca dari pesan masuk.
  const jawab = (t) => E.kenaliSesi(sesiKe("628333", "", [masuk(T("09:00"), "cat putih ada?"), keluar(T("09:01"), t)]), kosong, S).jenis;
  for (const t of ["Maaf Kak, di sini kosong", "Surat jalannya ikut di mobil ya Kak", "Lagi ramai customer Kak, mohon ditunggu", "Kami menawarkan promo bulan ini"]) assert.equal(jawab(t), "customer", t);
  assert.equal(jawab("ada 5, nanti sekalian stok opname ya"), "cek");
});

test("memisahkan dari isi chat saja: nomor tidak dikenal dan tanpa nama", () => {
  const nilai = (kelompok) => {
    const r = { leads: 0, cek: 0, lain: 0 };
    for (const [i, t] of CONTOH_CHAT[kelompok].entries()) {
      const [s] = E.kenaliSemua([sesiKe(`62899${1000 + i}`, "", [masuk(T("09:00"), t)])], kosong, S);
      r[E.leadSah(s) ? "leads" : s.jenis === "cek" ? "cek" : "lain"]++;
    }
    return { ...r, n: CONTOH_CHAT[kelompok].length };
  };
  const c = nilai("customer");
  const d = nilai("dalam");
  const l = nilai("luar");
  assert.ok(c.leads / c.n >= 0.93, `customer yang jadi leads: ${c.leads} dari ${c.n}`);
  assert.ok(c.cek / c.n <= 0.03, `customer yang masuk Perlu dicek: ${c.cek} dari ${c.n}`);
  assert.ok(d.leads / d.n <= 0.2, `orang dalam yang lolos jadi leads: ${d.leads} dari ${d.n}`);
  assert.ok(l.leads / l.n <= 0.2, `supplier, kurir, dan lainnya yang lolos jadi leads: ${l.leads} dari ${l.n}`);
});

test("daftar kata yang belum diubah admin tidak ikut disimpan, supaya mengikuti daftar awal terbaru", () => {
  assert.equal("kataHot" in setelanDisimpan(S), false);
  assert.equal(setelanDisimpan(S).slaMenit, S.slaMenit);
  const ubah = { ...S, kataHot: [...S.kataHot, "gas pol"] };
  assert.deepEqual(setelanDisimpan(ubah).kataHot, ubah.kataHot);
  assert.equal("kataWarm" in setelanDisimpan(ubah), false);
  assert.deepEqual({ ...S, ...setelanDisimpan(ubah) }, ubah);
});

test("rekap: setiap chat masuk tepat satu kelompok, internal tidak pernah menjadi leads", () => {
  const p = () => [masuk(T("09:00"), "harga cat?"), keluar(T("09:02"), "Ada")];
  const daftar = E.kenaliSemua(
    [
      sesiKe("6281", "Pak Rudi", p()),
      sesiKe("6282", "SCM Budi", p()),
      sesiKe("6283", "IW Plaju", [keluar(T("09:00"), "stok putih ada?"), masuk(T("09:03"), "ada")]),
      sesiKe("6284", "Sales Nippon", [masuk(T("09:00"), "ada promo pak")]),
      sesiKe("6285", "", [masuk(T("09:00"), "Halo")]),
      sesiKe("6286", "", p(), { hasil: "bukan" }),
      sesiKe("6287", "Bu Sri", [keluar(T("09:00"), "Bu, catnya sudah datang"), masuk(T("09:30"), "oke")]),
    ],
    kosong, S,
  );
  const r = E.rekap(daftar, S, T("09:10"));
  assert.deepEqual([r.semua, r.internal, r.cek, r.bukan, r.followUp, r.chat, r.leads, r.sapa], [7, 2, 1, 1, 1, 2, 1, 1]);
  assert.equal(r.semua, r.internal + r.cek + r.bukan + r.followUp + r.chat);
  assert.equal(r.chat, r.leads + r.sapa);
  assert.equal(r.slaDasar, 1, "respon ke nomor internal tidak ikut dinilai");
  assert.equal(r.menunggu, 2, "yang perlu dicek tetap harus dibalas, yang internal tidak");
  assert.deepEqual(E.rekapInternal(daftar), [{ bagian: "scm", n: 1 }, { bagian: "kru", n: 1 }]);
  assert.equal(E.sebaranRespon(daftar).reduce((a, b) => a + b.n, 0), 2);
  assert.equal(E.rekapJam(daftar)[9].leads, 1);
  assert.equal(E.rekapKru(daftar, S).tanpa, 1);
  const t = teksLaporanToko({ toko, sesi: daftar, tanggal: "2026-12-22", setelan: S, now: T("09:10") });
  assert.match(t, /Leads: 1 customer bertanya/);
  assert.match(t, /Tidak dihitung leads: 2 chat internal, 1 belum bertanya, 1 perlu dicek, 1 bukan calon pembeli/);
  assert.match(t, /Pastikan 1 nomor/);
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
  assert.match(t, /Leads: 1 customer bertanya/);
  assert.ok(!/Tidak dihitung/.test(t));
  assert.match(t, /Balas 1 chat yang menunggu/);
  assert.match(t, /…0001/);
  assert.ok(!t.includes("628000000001"), "nomor lengkap tidak ikut terkirim ke grup");
  const m = teksLaporanManajemen({ toko: TOKO_AWAL, sesi: [s], perangkat: { ARIFIN: { status: "tersambung" } }, tanggal: "2026-12-22", setelan: S, now: T("17:15") });
  assert.match(m, /^\*Rekap WA Inti Warna\*\nSelasa, 22 Des 2026, jam 17\.15\nLeads dan waktu respon dari chat yang masuk jam 08\.00-17\.15\n\n/);
  assert.match(m, /Leads: 1 customer bertanya\nRata-rata respon: 8 jam \(target 5 mnt\)\nDari 1 chat customer: 0 dibalas, 1 belum dibalas dan dihitung sampai jam 17\.15\nMenunggu balasan sekarang: 1 chat/, "belum dibalas sejak 09.00, dihitung sampai toko tutup 17.00");
  assert.match(m, /\*Per toko\* \(respon = rata-rata, yang belum dibalas ikut dihitung\)\nArifin: 1 leads, respon 8 jam, menunggu 1, closing 0\n/);
  assert.match(m, /1\. Arifin: rata-rata respon 8 jam, 1 chat menunggu/);
  assert.ok(!/%|dalam 5 menit/.test(m.replace(/Closing: .*/, "")), "persen dibalas dalam target tidak ditulis lagi");
  assert.match(m, /WhatsApp toko belum ditautkan: Tunas Jaya, /);
  assert.ok(!/0001|Contoh/.test(m), "rekap semua toko tidak menulis nama atau nomor customer");
  assert.match(teksLaporanToko({ toko, sesi: [], tanggal: "2026-12-22", setelan: S }), /Belum ada chat/);
});

test("rekap semua toko: dua toko, yang perlu dibantu, dan rupiah hanya bila diminta", () => {
  const tj = TOKO_AWAL.find((t) => t.kode === "TJ");
  const sesi = [
    { toko: "ARIFIN", nama: "A", nomor: "628000000001", hasil: "closing", nilai: 1250000, ...hitung([masuk(T("09:00"), "harga cat"), keluar(T("09:02"), "Rp 250.000 kak")]) },
    { toko: "TJ", nama: "B", nomor: "628000000002", hasil: "", nilai: 0, ...hitung([masuk(T("09:00"), "harga cat"), keluar(T("09:40"), "maaf baru balas kak")]) },
    { toko: "TJ", nama: "C", nomor: "628000000003", hasil: "", nilai: 0, ...hitung([masuk(T("09:50"), "ada cat minyak?")]) },
  ];
  const perangkat = { ARIFIN: { status: "tersambung" }, TJ: { status: "dikeluarkan" }, ALFATIH: { status: "tersambung" } };
  const isi = { toko: TOKO_AWAL, sesi, perangkat, tanggal: "2026-12-22", setelan: S, now: T("10:00") };
  const m = teksLaporanManajemen(isi);
  assert.match(m, /Selasa, 22 Des 2026, jam 10\.00/);
  assert.match(m, /Leads: 3 customer bertanya/);
  assert.match(m, /Rata-rata respon: 17 mnt \(target 5 mnt\)\nDari 3 chat customer: 2 dibalas, 1 belum dibalas dan dihitung sampai jam 10\.00\n/, "rata-rata dari 2 menit, 40 menit, dan 10 menit yang belum dibalas");
  assert.match(m, /Arifin: 1 leads, respon 2 mnt, closing 1/);
  assert.match(m, new RegExp(`${tj.pendek || tj.nama}: 2 leads, respon 25 mnt, menunggu 1, closing 0`));
  assert.match(m, new RegExp(`1\\. ${tj.pendek || tj.nama}: rata-rata respon 25 mnt, 1 chat menunggu`));
  assert.ok(!/Arifin: rata-rata/.test(m), "toko yang rata-ratanya di bawah target tidak masuk Perlu dibantu");
  assert.match(m, new RegExp(`WhatsApp toko terputus, angkanya bisa kurang: ${tj.pendek || tj.nama}`));
  assert.ok(!/Rp/.test(m), "rupiah tidak ditulis untuk grup leader");
  assert.match(teksLaporanManajemen({ ...isi, nilai: true }), /Closing: 1 \(33%\), target 30%, nilai Rp 1\.250\.000/);
  // Laporan hanya bicara hari itu: besoknya tidak ada angka kemarin atau angka bulan, hanya chat yang masih menunggu.
  const besok = teksLaporanManajemen({ ...isi, tanggal: "2026-12-23", now: T("10:00") + 24 * 3600e3 });
  assert.match(besok, /Belum ada chat yang tercatat\.\nMenunggu balasan sekarang: 1 chat/);
  assert.match(besok, /: 0 leads, menunggu 1, closing 0\n/, "toko yang chatnya masih menunggu tetap disebut");
  // Customer yang menunggu itu ternyata sudah ditelepon: keluar dari hitungan menunggu dan dari rata-rata respon di laporan. Waktunya dibaca juga dalam bentuk dari database penghubung.
  const ditelepon = isi.sesi.map((x) => (E.menungguBalasan(x, isi.now) ? { ...x, luar: "telepon", luarAt: { toMillis: () => isi.now - 60e3 } } : x));
  const sesudah = teksLaporanManajemen({ ...isi, sesi: ditelepon });
  assert.match(sesudah, /Dari 2 chat customer: 2 dibalas\nMenunggu balasan sekarang: 0 chat/);
  assert.ok(!/menunggu 1/.test(sesudah));
  assert.ok(!/Kemarin|Bulan ini|[1-9] leads/.test(besok));
});

test("chat mulai dihitung saat masuk, atau saat toko buka bila masuk selagi tutup", () => {
  assert.equal(E.mulaiDihitung(T("10:15"), toko, S), T("10:15"));
  assert.equal(E.mulaiDihitung(T("07:30"), toko, S), T("08:00"));
  assert.equal(E.mulaiDihitung(T("17:00"), toko, S), T("08:00", "2026-12-23"), "tepat jam tutup sudah dihitung besok");
  assert.equal(E.mulaiDihitung(T("23:50"), toko, S), T("08:00", "2026-12-23"));
  assert.equal(E.mulaiDihitung(T("07:30"), { jamBuka: "07:00", jamTutup: "21:00" }, S), T("07:30"), "jam buka toko itu sendiri");
  assert.equal(E.mulaiDihitung(T("03:00"), { jamBuka: "00:00", jamTutup: "00:00" }, S), T("03:00"), "buka 24 jam");
  assert.equal(E.mulaiDihitung(T("10:00"), { jamBuka: "20:00", jamTutup: "04:00" }, S), T("20:00"), "toko malam");
});

test("rata-rata respon ikut menghitung chat yang belum dibalas, sampai laporan dikirim", () => {
  // Contoh pemilik: 10 chat, 9 dibalas dengan jumlah 55 menit, 1 belum dibalas sejak 08.00. Jam 12.00: (55 + 240) / 10 = 29,5 menit.
  const menit = [5, 5, 5, 5, 5, 5, 5, 5, 15];
  const sesi = menit.map((m, i) => ({ toko: "ARIFIN", hasil: "", ...hitung([masuk(T("09:00") + i * 60e3, "harga cat"), keluar(T("09:00") + (i + m) * 60e3, "ada kak")]) }));
  sesi.push({ toko: "ARIFIN", hasil: "", ...hitung([masuk(T("08:00"), "harga cat tembok?")]) });
  const cari = () => toko;
  assert.deepEqual(E.responBerjalan(sesi, cari, S, T("12:00")), { rata: 1770, dibalas: 9, belum: 1, n: 10 });
  assert.equal(durasi(1770), "30 mnt");
  assert.equal(E.responBerjalan(sesi, cari, S, T("17:00")).rata, (55 + 540) * 60 / 10, "makin lama dibiarkan, rata-ratanya makin besar");
  assert.equal(E.responBerjalan(sesi, cari, S, T("23:00")).rata, (55 + 540) * 60 / 10, "setelah toko tutup tidak bertambah");
  // Yang tidak ikut: chat internal, follow up dari toko, bukan calon pembeli, dan chat yang ditutup customer sendiri.
  const lain = [
    { toko: "ARIFIN", jenis: "internal", ...hitung([masuk(T("08:30"), "stok aman?")]) },
    { toko: "ARIFIN", hasil: "bukan", ...hitung([masuk(T("08:30"), "harga cat")]) },
    { toko: "ARIFIN", hasil: "", ...hitung([keluar(T("08:30"), "promo cat kak"), masuk(T("08:40"), "berapa?")]) },
  ];
  assert.deepEqual(E.responBerjalan(lain, cari, S, T("12:00")), { rata: null, dibalas: 0, belum: 0, n: 0 });
  const m = teksLaporanManajemen({ toko: TOKO_AWAL, sesi, perangkat: { ARIFIN: { status: "tersambung" } }, tanggal: "2026-12-22", setelan: S, now: T("12:00"), rentang: jadwalKirim({ jadwal: "harian", jam: ["12:00", "17:00"] }, S, "2026-12-22")[0].rentang });
  assert.match(m, /Rata-rata respon: 30 mnt \(target 5 mnt\)\nDari 10 chat customer: 9 dibalas, 1 belum dibalas dan dihitung sampai jam 12\.00\n/);
  assert.match(m, /Arifin: 10 leads, respon 30 mnt, menunggu 1, closing 0/);
});

test("laporan jam 12.00 berisi chat 08.00-12.00, laporan jam 17.00 berisi chat 12.00-17.00", () => {
  const c = { jadwal: "harian", jam: ["17:00", "12:00"] };
  const [siang, sore] = jadwalKirim(c, S, "2026-12-22");
  assert.deepEqual([siang.rentang.awal, siang.rentang.akhir, sore.rentang.awal, sore.rentang.akhir], ["08:00", "12:00", "12:00", "17:00"]);
  assert.deepEqual([siang.rentang.dari, siang.rentang.sampai, sore.rentang.dari, sore.rentang.sampai], [T("00:00"), T("12:00"), T("12:00"), T("17:00")]);
  assert.equal(rentangKini(c, S, T("09:00")).akhir, "12:00");
  assert.equal(rentangKini(c, S, T("12:00")).akhir, "17:00");
  assert.equal(rentangKini(c, S, T("21:00")).akhir, "17:00", "setelah kiriman terakhir: rentang terakhir");
  assert.equal(jadwalKirim({ jadwal: "harian", jam: ["06:30"] }, S, "2026-12-22")[0].rentang.awal, "00:00", "jam kirim sebelum toko buka");
  const perWaktu = jadwalKirim({ jadwal: "waktu" }, S, "2026-12-22").map((x) => [x.rentang.awal, x.rentang.akhir, x.pada]);
  assert.deepEqual(perWaktu, [["08:00", "12:00", T("12:10")], ["12:00", "17:00", T("17:10")]]);

  const sesi = [
    { toko: "ARIFIN", nama: "Kemarin siang", nomor: "628000000010", hasil: "", ...hitung([masuk(T("10:00", "2026-12-21"), "harga cat"), keluar(T("10:01", "2026-12-21"), "ada kak")]) },
    { toko: "ARIFIN", nama: "Tadi malam", nomor: "628000000011", hasil: "", ...hitung([masuk(T("19:30", "2026-12-21"), "harga cat tembok"), keluar(T("08:04"), "pagi kak, ada")]) },
    { toko: "ARIFIN", nama: "Pagi", nomor: "628000000012", hasil: "closing", nilai: 500000, ...hitung([masuk(T("09:00"), "harga cat"), keluar(T("09:02"), "Rp 250.000 kak")]) },
    { toko: "TJ", nama: "Siang", nomor: "628000000013", hasil: "", ...hitung([masuk(T("13:00"), "ada cat minyak?"), keluar(T("13:10"), "ada kak")]) },
  ];
  const perangkat = { ARIFIN: { status: "tersambung" }, TJ: { status: "tersambung" } };
  const isi = { toko: TOKO_AWAL, sesi, perangkat, tanggal: "2026-12-22", setelan: S };
  const a = teksLaporanManajemen({ ...isi, rentang: siang.rentang, now: T("12:00") });
  assert.match(a, /^\*Rekap WA Inti Warna\*\nSelasa, 22 Des 2026, jam 12\.00\nLeads dan waktu respon dari chat yang masuk jam 08\.00-12\.00\nTermasuk 1 chat yang masuk selagi toko tutup, dihitung sejak toko buka\n\n/);
  assert.match(a, /Leads: 2 customer bertanya\nRata-rata respon: 3 mnt \(target 5 mnt\)\nDari 2 chat customer: 2 dibalas\nMenunggu balasan sekarang: 0 chat/, "chat tadi malam dihitung 4 menit sejak toko buka");
  assert.match(a, /Arifin: 2 leads, respon 3 mnt, closing 1/);
  assert.ok(!/Hari ini jam|Kemarin|Bulan ini/.test(a), "laporan pertama sudah berisi seluruh hari itu");
  const b = teksLaporanManajemen({ ...isi, rentang: sore.rentang, now: T("17:00") });
  assert.match(b, /Selasa, 22 Des 2026, jam 17\.00\nLeads dan waktu respon dari chat yang masuk jam 12\.00-17\.00\n\nLeads: 1 customer bertanya\nRata-rata respon: 10 mnt \(target 5 mnt\)\nDari 1 chat customer: 1 dibalas\n/);
  assert.ok(!/Arifin: /.test(b.split("*Perlu")[0].split("*Per toko*")[1]), "toko tanpa chat di jam itu tidak ditulis di Per toko");
  assert.match(b, /Belum ada chat di jam ini: Arifin/);
  assert.match(b, /\n\nHari ini jam 08\.00-17\.00: 3 leads, rata-rata respon 5 mnt, closing 1 \(33%\)$/);
  assert.ok(!/Kemarin|Bulan ini|Rp/.test(b));
  // Pratinjau di tengah rentang: jamnya sampai saat itu.
  assert.match(teksLaporanManajemen({ ...isi, rentang: rentangKini(c, S, T("09:30")), now: T("09:30") }), /jam 09\.30\nLeads dan waktu respon dari chat yang masuk jam 08\.00-09\.30\n/);
  assert.match(teksLaporanManajemen({ ...isi, rentang: rentangKini(c, S, T("07:00")), now: T("07:00") }), /chat yang masuk jam 00\.00-07\.00\n/);
  // Laporan satu toko mengikuti rentang yang sama.
  const t1 = teksLaporanToko({ toko, sesi, tanggal: "2026-12-22", setelan: S, rentang: siang.rentang, now: T("12:00") });
  assert.match(t1, /^\*Laporan WA .+\*\nSelasa, 22 Des 2026, jam 12\.00\nLeads dan waktu respon dari chat yang masuk jam 08\.00-12\.00\n/);
  assert.match(t1, /Leads: 2 customer bertanya\nRata-rata respon: 3 mnt \(target 5 mnt\)\nDari 2 chat customer: 2 dibalas\n/);
  const t2 = teksLaporanToko({ toko, sesi, tanggal: "2026-12-22", setelan: S, rentang: sore.rentang, now: T("17:00") });
  assert.match(t2, /Belum ada chat yang tercatat\.\n\nHari ini jam 08\.00-17\.00: 2 leads, rata-rata respon 3 mnt, closing 1 \(50%\)$/);
  assert.ok(!/Bulan ini/.test(t1 + t2));
});

test("jam kirim laporan", () => {
  assert.deepEqual(daftarJam(["14:00", "10:00", "14:00", "", "25:00"]), ["10:00", "14:00"]);
  assert.deepEqual(daftarJam("17:15"), ["17:15"], "pengaturan lama yang isinya satu jam tetap terbaca");
  assert.deepEqual(daftarJam([]), ["12:00", "17:00"], "bawaannya jam 12.00 dan 17.00");
  assert.deepEqual(daftarJam(["08:00", "09:00", "10:00", "11:00", "12:00"]).length, 4);
  const c = { jadwal: "harian", jam: ["10:00", "14:00"] };
  assert.deepEqual(jadwalKirim(c, S, "2026-12-22").map((x) => [x.kunci, x.pada]), [["2026-12-22_10:00", T("10:00")], ["2026-12-22_14:00", T("14:00")]]);
  assert.equal(kirimanBerikutnya(c, S, T("09:59")).pada, T("10:00"));
  assert.equal(kirimanBerikutnya(c, S, T("10:00")).pada, T("14:00"));
  assert.equal(kirimanBerikutnya(c, S, T("20:00")).pada, T("10:00") + 24 * 3600e3);
  const perWaktu = jadwalKirim({ jadwal: "waktu" }, S, "2026-12-22");
  assert.equal(perWaktu.length, S.waktu.length);
  assert.equal(perWaktu[0].blok, S.waktu[0].kode);
  assert.equal(kirimanBerikutnya({ jadwal: "waktu" }, { ...S, waktu: [] }, T("10:00")), undefined);
});

test("grup rekap semua toko: grup pertama lalu tambahannya, tanpa kembar dan tanpa yang tidak sah", () => {
  const G = (n) => `12036300000000000${n}@g.us`;
  assert.deepEqual(grupRekap({ grupManajemen: G(1) }), [G(1)], "pengaturan lama yang isinya satu grup");
  assert.deepEqual(grupRekap({ grupManajemen: G(1), grupTambahan: [G(2), G(1), "", "628123456789", null, G(2)] }), [G(1), G(2)]);
  assert.deepEqual(grupRekap({ grupManajemen: "", grupTambahan: [G(3)] }), [G(3)], "grup pertama kosong: yang berikutnya naik");
  assert.deepEqual(grupRekap({ grupManajemen: G(1), grupTambahan: "bukan daftar" }), [G(1)]);
  assert.deepEqual(grupRekap({ grupManajemen: G(1), grupTambahan: [2, 3, 4, 5, 6, 7].map(G) }).length, 5, "paling banyak lima grup");
  assert.deepEqual(grupRekap({}), []);
  assert.deepEqual(grupRekap(null), []);
});

test("nomor pengirim laporan dianggap internal di semua toko", () => {
  const s = { toko: "ARIFIN", nama: "Laporan", nomor: "628000000009", ...hitung([masuk(T("09:00"), "harga cat berapa")]) };
  assert.equal(E.kenaliSesi(s, { pengirim: ["628000000009"] }, S).jenis, "internal");
  assert.equal(E.kenaliSesi(s, { pengirim: [] }, S).jenis, "customer");
});

test("nama WhatsApp yang menyebut toko lain diingatkan, selain itu tidak", () => {
  const cari = (nama, kode) => E.tokoLainDiNama(nama, TOKO_AWAL.find((t) => t.kode === kode), TOKO_AWAL)?.kode || "";
  for (const [nama, kode, lain] of [
    ["Inti Warna Harapan Raya", "ARIFIN", "HR"], ["INTIWARNA PLAJU", "KTP", "PLAJU"], ["Toko Cat Tunas-Jaya", "AF", "TJ"], ["Alfatih", "BW", "AF"],
    // Nama yang menyebut tokonya sendiri, atau tidak menyebut toko mana pun, tidak diingatkan.
    ["IW Arifin Ahmad", "ARIFIN", ""], ["Arifin dan Harapan Raya", "ARIFIN", ""], ["Inti Warna", "ARIFIN", ""], ["Toko Cat Jl. Raya", "HR", ""], ["Ahmad", "TJ", ""], ["", "TJ", ""], [undefined, "TJ", ""],
  ]) assert.equal(cari(nama, kode), lain, `${nama} di ${kode}`);
});

test("chat yang sudah berlanjut di chat berikutnya tidak lagi dihitung menunggu balasan", () => {
  const JAM = 3600e3;
  const now = E.dariWib("2026-12-29", "11:40");
  const s = (id, nomor, jamLalu, x = {}) => ({ id, toko: "ARIFIN", nomor, kontak: `ARIFIN_${nomor}`, mulai: now - jamLalu * JAM, akhir: now - jamLalu * JAM + 60e3, awalMasuk: true, tanya: true, menunggu: false, menungguSejak: null, respon: null, nKeluar: 0, ...x });
  const tunggu = (id, nomor, jamLalu, x = {}) => s(id, nomor, jamLalu, { menunggu: true, menungguSejak: now - jamLalu * JAM + 60e3, ...x });
  const daftar = [
    tunggu("a1", "6281200000001", 47), s("a2", "6281200000001", 23.5, { awalMasuk: false, nKeluar: 1 }), // toko menulis lagi hampir 24 jam kemudian
    tunggu("b1", "6281200000002", 30), tunggu("b2", "6281200000002", 5), // customer menulis lagi, belum dibalas: dihitung sekali
    tunggu("c1", "6281200000003", 3), // benar-benar menunggu
    tunggu("d1", "6281200000004", 40), s("d2", "6281200000004", 20, { nKeluar: 0 }), // chat berikutnya hanya penutup dari customer: masih menunggu
    tunggu("e1", "6281200000005", 200), s("e2", "6281200000005", 100, { awalMasuk: false, nKeluar: 1 }), // toko baru menulis 4 hari kemudian: tetap tidak dibalas
    { ...tunggu("f1", "6281200000001", 30), toko: "PLAJU", kontak: "PLAJU_6281200000001" }, // nomor yang sama di toko lain tidak ikut
  ];
  const hasil = E.kenaliSemua(daftar, {}, S);
  const dari = (id) => hasil.find((x) => x.id === id);
  assert.deepEqual(hasil.filter((x) => x.dilanjutkan).map((x) => x.id), ["a1", "b1"]);
  assert.deepEqual(hasil.filter((x) => E.menungguBalasan(x, now)).map((x) => x.id), ["b2", "c1", "d1", "f1"]);
  assert.equal(E.rekap(hasil, S, now).menunggu, 4);
  assert.deepEqual([E.tidakDibalas(dari("a1")), E.tidakDibalas(dari("c1")), E.tidakDibalas(dari("e1"))], [false, true, true]);
  const r = E.responBerjalan(hasil, () => toko, S, now);
  assert.equal(r.belum, 5, "a1 dan b1 tidak ikut rata-rata, lamanya tidak terus bertambah");
  assert.equal(E.kenaliSemua([dari("a1")], {}, S)[0].dilanjutkan, true, "satu chat yang dikenali ulang sendirian tidak kehilangan tandanya");
  assert.equal(E.kenaliSemua([daftar[0]], {}, S)[0].dilanjutkan, false);
});

test("chat yang sudah dilayani di luar chat tidak dihitung menunggu, sampai customer menulis lagi", () => {
  const JAM = 3600e3;
  const now = E.dariWib("2026-12-29", "15:40");
  const tunggu = (id, nomor, jamLalu, x = {}) => ({ id, toko: "ARIFIN", nomor, kontak: `ARIFIN_${nomor}`, mulai: now - jamLalu * JAM, akhir: now - jamLalu * JAM + 60e3, awalMasuk: true, tanya: true, menunggu: true, menungguSejak: now - jamLalu * JAM + 60e3, respon: null, nKeluar: 0, ...x });
  const daftar = [
    tunggu("a", "6281200000011", 4, { luar: "telepon", luarAt: now - 1 * JAM }), // ditelepon, ditandai sesudah chat terakhir
    tunggu("b", "6281200000012", 4, { luar: "datang", luarAt: now - 5 * JAM }), // ditandai, lalu customer menulis lagi: menunggu lagi
    tunggu("c", "6281200000013", 2), // belum ditandai
    tunggu("d", "6281200000014", 3, { luar: "", luarAt: now - 1 * JAM }), // tandanya sudah dibatalkan
    tunggu("e", "6281200000015", 3, { luar: "tokoLain", luarAt: { toMillis: () => now - 1 * JAM } }), // waktu dari database penghubung
    tunggu("f", "6281200000016", 6, { luar: "lain", luarAt: now - 1 * JAM, respon: 120, nKeluar: 1 }), // sudah pernah dibalas, lalu selesai di luar chat
  ];
  const hasil = E.kenaliSemua(daftar, {}, S);
  const dari = (id) => hasil.find((x) => x.id === id);
  assert.deepEqual(hasil.filter(E.ditanganiLuar).map((x) => x.id), ["a", "e", "f"]);
  assert.deepEqual(hasil.filter((x) => E.menungguBalasan(x, now)).map((x) => x.id), ["b", "c", "d"]);
  assert.equal(E.rekap(hasil, S, now).menunggu, 3);
  assert.deepEqual([E.tidakDibalas(dari("a")), E.tidakDibalas(dari("b")), E.tidakDibalas(dari("c"))], [false, true, true]);
  assert.deepEqual(E.tandaSesi(dari("a"), S, now, toko), [], "tidak ada tanda menunggu atau tidak dibalas");
  const r = E.responBerjalan(hasil, () => toko, S, now);
  assert.deepEqual([r.dibalas, r.belum], [1, 3], "a dan e tidak ikut rata-rata, f tetap dihitung dengan waktu balasnya");
  assert.equal(E.leadSah(dari("a")), true, "tetap leads");
});

test("toko yang memulai chat ke penjual makanan: perlu dicek, tidak dihitung menunggu balasan", () => {
  const now = E.dariWib("2026-12-29", "18:20");
  const dasar = { toko: "ARIFIN", mulai: now - 5 * 3600e3, akhir: now - 3600e3, tanya: true, menunggu: true, menungguSejak: now - 3600e3, respon: null, nKeluar: 3, hasil: "" };
  const s = (id, nomor, x) => ({ ...dasar, id, nomor, kontak: `ARIFIN_${nomor}`, ...x });
  const daftar = [
    s("jajan", "6281200000021", { nama: "Donat Madu", awalMasuk: false }), // kru memesan makanan memakai HP toko
    s("jajanWa", "6281200000022", { nama: "", namaWa: "Warung Nasi Uni", awalMasuk: false }), // nomornya tidak disimpan, namanya dari WhatsApp
    s("pembeli", "6281200000023", { nama: "Bu Rina Catering", awalMasuk: true }), // penjual makanan yang chat lebih dulu: tetap customer
    s("tukang", "6281200000024", { nama: "Pak Budi Tukang Bakso", awalMasuk: false }), // nama kontak menandakan customer
    s("follow", "6281200000025", { nama: "Pak Hendra", awalMasuk: false }), // follow up biasa ke customer
    s("kurir", "6281200000026", { nama: "Kurir JNE Andi", awalMasuk: false }), // meragukan dan dimulai toko: tidak dihitung menunggu
    s("kurirMasuk", "6281200000027", { nama: "Kurir JNE Budi", awalMasuk: true }), // meragukan tetapi orangnya yang chat lebih dulu: tetap dihitung
    s("ditandai", "6281200000028", { nama: "Kopi Kenangan", awalMasuk: false, hasil: "tidak", alasan: "tanya" }), // hasilnya sudah ditandai orang
  ];
  const hasil = E.kenaliSemua(daftar, {}, S);
  const dari = (id) => hasil.find((x) => x.id === id);
  assert.deepEqual(hasil.map((x) => x.jenis), ["cek", "cek", "customer", "customer", "customer", "cek", "cek", "customer"]);
  assert.match(dari("jajan").sebabJenis, /Toko yang memulai chat, dan nama kontak memuat "donat"/);
  assert.match(dari("jajanWa").sebabJenis, /memuat "(warung|nasi)"/);
  assert.deepEqual(hasil.filter((x) => E.menungguBalasan(x, now)).map((x) => x.id), ["pembeli", "tukang", "follow", "kurirMasuk", "ditandai"]);
  assert.equal(E.rekap(hasil, S, now).menunggu, 5);
  assert.deepEqual(E.tandaSesi(dari("jajan"), S, now, toko), [], "tidak ada tanda menunggu");
  // Sesudah dipastikan orang, tandanya yang berlaku.
  const pasti = E.kenaliSemua(daftar, { isi: { "6281200000021": { bagian: "lain", oleh: "Admin" } }, customer: { "6281200000022": { oleh: "Admin" } } }, S);
  assert.deepEqual([pasti[0].jenis, pasti[1].jenis], ["internal", "customer"]);
  assert.deepEqual([E.menungguBalasan(pasti[0], now), E.menungguBalasan(pasti[1], now)], [false, true]);
  // Daftar katanya bisa diubah admin, dan pengaturan lama tanpa daftar ini tidak membuat galat.
  const { kataNamaPenjual: _k, ...lama } = S;
  assert.equal(E.kenaliSemua([daftar[0]], {}, lama)[0].jenis, "customer");
  assert.ok(DAFTAR_KATA.some((x) => x.kunci === "kataNamaPenjual"), "daftarnya tampil di Pengaturan");
  // Kru menulis pesanan makanannya: terbaca dari isi chat walaupun nama kontaknya tidak memberi petunjuk.
  const p = (arah, teks, menit) => ({ id: `${arah}${menit}`, arah, tipe: "teks", teks, at: now - (120 - menit) * 60e3 });
  const h = E.hitungSesi([p("keluar", "kak pesan nasi bungkus 3 ya", 0), p("masuk", "siap kak, pakai sambal?", 5)], toko, S, {});
  assert.equal(h.kataDalam, "nasi bungkus");
});

const NOTA = "Terima kasih telah berbelanja di Inti Warna.\n*Tanggal:* 23-12-2026 07:32\n\n*Rincian Belanja:*\n\n- CAT EKSTERIOR 3.5L x2.0: Rp 526,012.00\n\n- HADIAH BAJU x1.0: Rp 0.00\n\n\n*Total Belanja:* Rp 526,012.00\n\nSemoga hari Anda menyenangkan!";

test("nota belanja dari kasir terbaca berikut totalnya, penawaran harga tidak", () => {
  assert.equal(E.notaBelanja(NOTA, S), 526012);
  assert.equal(E.notaBelanja("*Rincian Belanja:*\n- Cat x1: Rp 100.000\nSubtotal: Rp 100.000\nDiskon: Rp 10.000\nTotal: Rp 90.000\nTunai: Rp 100.000\nKembali: Rp 10.000", S), 90000, "baris total, bukan subtotal, uang tunai, atau kembalian");
  assert.equal(E.notaBelanja("Totalnya Rp 526.000 ya kak, bisa transfer ke rekening toko", S), 0, "penawaran harga bukan nota");
  assert.equal(E.notaBelanja("Rincian belanja kakak saya kirim sebentar lagi ya", S), 0, "tanpa baris total bukan nota");
  assert.equal(E.notaBelanja("*Rincian Belanja:*\n- HADIAH BAJU x1.0: Rp 0.00\n*Total Belanja:* Rp 0.00", S), 0, "nota nol rupiah bukan penjualan");
  assert.equal(E.notaBelanja("", S), 0);
  assert.deepEqual(["Rp 526,012.00", "Rp526.012", "Rp 1.250.000,50", "rp. 75.000,-", "Rp 0.00", "tanpa angka"].map(E.rupiahDiTeks), [526012, 526012, 1250000, 75000, 0, 0]);
  // Daftar tandanya bisa diubah admin, dan pengaturan lama tanpa daftar ini tidak membuat galat.
  const { kataNota: _k, ...lama } = S;
  assert.equal(E.notaBelanja(NOTA, lama), 0);
  assert.equal(E.notaBelanja(NOTA.replace("Rincian Belanja", "Detail Pembelian"), { ...S, kataNota: ["detail pembelian"] }), 526012);
  assert.ok(DAFTAR_KATA.some((x) => x.kunci === "kataNota"), "daftarnya tampil di Pengaturan");
});

test("chat yang memuat nota belanja dihitung closing dengan nilai notanya, tanpa ditandai orang", () => {
  const now = T("16:00");
  const sesi = (id, nomor, pesan, x = {}) => ({ id, toko: "ARIFIN", nomor, kontak: `ARIFIN_${nomor}`, nama: "", namaWa: "", hasil: "", nilai: 0, ditandaiOleh: "", ...hitung(pesan), ...x });
  const tanya = [masuk(T("09:00"), "ada cat eksterior putih 3.5 liter?"), keluar(T("09:02"), "Ada Pak, mau berapa?"), masuk(T("09:03"), "2 ya, saya ke toko")];
  const daftar = [
    sesi("nota", "6281200000031", [...tanya, keluar(T("10:00"), NOTA)]),
    sesi("dua", "6281200000032", [...tanya, keluar(T("10:00"), NOTA), keluar(T("10:01"), NOTA), keluar(T("11:00"), NOTA.replaceAll("526,012.00", "100,000.00"))]), // nota yang sama dikirim dua kali, lalu belanja lagi
    sesi("datang", "6281200000033", [keluar(T("10:00"), NOTA), masuk(T("10:05"), "ok makasih")]), // pembeli yang datang ke toko: notanya dikirim sebelum ia menulis apa pun
    sesi("follow", "6281200000034", [keluar(T("09:00"), "Pagi Pak, stok warna yang Bapak tanyakan sudah masuk"), masuk(T("09:10"), "oke saya ambil hari ini"), keluar(T("11:00"), NOTA)]), // follow up toko yang berujung beli
    sesi("orang", "6281200000035", [...tanya, keluar(T("10:00"), NOTA)], { hasil: "tidak", alasan: "harga", ditandaiOleh: "Dewi" }), // tanda dari orang menang
    sesi("ragu", "6281200000036", [...tanya, keluar(T("10:00"), NOTA)], { nama: "Kurir JNE Andi" }), // perlu dicek: tidak dihitung sampai dipastikan
    sesi("biasa", "6281200000037", tanya),
  ];
  assert.deepEqual(daftar.map((s) => [s.nota, s.notaNilai]), [[true, 526012], [true, 626012], [false, 0], [true, 526012], [true, 526012], [true, 526012], [false, 0]]);
  assert.equal(daftar[0].indikasiKet, "kru: nota belanja");
  const hasil = E.kenaliSemua(daftar, {}, S);
  const dari = (id, dalam = hasil) => dalam.find((x) => x.id === id);
  assert.deepEqual(hasil.map((s) => [s.id, s.hasil, s.nilai, s.hasilNota]), [
    ["nota", "closing", 526012, true], ["dua", "closing", 626012, true], ["datang", "", 0, false], ["follow", "closing", 526012, true],
    ["orang", "tidak", 0, false], ["ragu", "", 0, false], ["biasa", "", 0, false],
  ]);
  assert.equal(dari("ragu").jenis, "cek");
  const r = E.rekap(hasil, S, now);
  assert.deepEqual([r.leads, r.closing, r.nilai, r.tidak, r.belum, r.followUp, r.followUpClosing, r.followUpNilai, r.cek], [4, 2, 1152024, 1, 1, 2, 1, 526012, 1]);
  assert.equal(E.perluDitandai(dari("nota"), S, now + 5 * 3600e3), false, "tidak minta ditandai lagi");
  // Dikenali ulang, sendirian atau bersama, hasilnya sama.
  assert.deepEqual(E.kenaliSemua(hasil, {}, S).map((s) => [s.hasil, s.nilai, s.hasilNota]), hasil.map((s) => [s.hasil, s.nilai, s.hasilNota]));
  // Orang menandai chat yang closing otomatis: tandanya yang dipakai. Tandanya dihapus: kembali closing otomatis.
  const ditandai = E.kenaliSemua([{ ...dari("nota"), hasil: "bukan", nilai: 0, ditandaiOleh: "Dewi" }], {}, S)[0];
  assert.deepEqual([ditandai.hasil, ditandai.hasilNota, E.leadSah(ditandai)], ["bukan", false, false]);
  const dipastikan = E.kenaliSemua([{ ...dari("nota"), hasil: "closing", nilai: 500000, ditandaiOleh: "Dewi" }], {}, S)[0];
  assert.deepEqual([dipastikan.hasil, dipastikan.nilai, dipastikan.hasilNota], ["closing", 500000, false]);
  const dihapus = E.kenaliSemua([{ ...ditandai, hasil: "", nilai: 0, ditandaiOleh: "" }], {}, S)[0];
  assert.deepEqual([dihapus.hasil, dihapus.nilai, dihapus.hasilNota], ["closing", 526012, true]);
  // Laporan grup ikut menghitungnya, bentuknya tidak berubah.
  const teks = teksLaporanManajemen({ toko: TOKO_AWAL, sesi: hasil, tanggal: "2026-12-22", setelan: S, now });
  assert.match(teks, /Closing: 2 \(50%\)/);
});

test("rata-rata respon satu hari di Beranda: sama dengan hitungan laporan grup, chat yang belum dibalas ikut dihitung", () => {
  const cari = (kode) => TOKO_AWAL.find((t) => t.kode === kode);
  const hari = "2026-12-22";
  const sesi = (nomor, pesan, x = {}) => ({ id: nomor, toko: toko.kode, nomor, kontak: `${toko.kode}_${nomor}`, nama: "", namaWa: "", hasil: "", ...hitung(pesan), ...x });
  const daftar = [
    sesi("1", [masuk(T("09:00"), "ada cat tembok putih?"), keluar(T("09:10"), "Ada Pak")]), // dibalas 10 menit
    sesi("2", [masuk(T("10:00"), "harga cat genteng berapa?"), keluar(T("10:20"), "Sebentar ya Bu")]), // dibalas 20 menit
    sesi("3", [masuk(T("11:00"), "ready kuas 3 inci?")]), // belum dibalas
    sesi("4", [masuk(T("20:00", "2026-12-21"), "besok buka jam berapa?"), keluar(T("08:06"), "Buka jam 8 Kak")]), // masuk semalam, dihitung sejak toko buka: 6 menit
    sesi("5", [masuk(T("19:00"), "cat kayu ada?")]), // masuk sesudah toko tutup: ikut hari berikutnya
    sesi("6", [keluar(T("09:30"), "Pagi Pak, stok sudah masuk"), masuk(T("09:40"), "oke")]), // follow up toko: bukan dasar waktu respon
    sesi("7", [masuk(T("09:00"), "kirim rekap setoran ya"), keluar(T("09:01"), "siap")], { jenis: "internal" }),
  ];
  // Jam 12.00: (10 + 20 + 60 + 6) menit dibagi 4 chat = 24 menit.
  assert.deepEqual(rataResponHari(daftar, hari, cari, S, T("12:00")), { rata: 24 * 60, dibalas: 3, belum: 1, n: 4 });
  // Jam 13.00 chat yang belum dibalas sudah menunggu 2 jam: (10 + 20 + 120 + 6) / 4 = 39 menit.
  assert.equal(rataResponHari(daftar, hari, cari, S, T("13:00")).rata, 39 * 60);
  // Dilihat besoknya, chat yang belum dibalas dihitung sampai toko tutup hari itu (17.00): (10 + 20 + 360 + 6) / 4 = 99 menit.
  assert.equal(rataResponHari(daftar, hari, cari, S, T("10:00", "2026-12-23")).rata, 99 * 60);
  // Angkanya sama dengan baris rata-rata di laporan grup untuk rentang yang sama.
  const laporan = teksLaporanToko({ toko, sesi: daftar, tanggal: hari, setelan: S, now: T("12:00"), rentang: { dari: T("00:00"), sampai: T("12:00"), awal: "08:00", akhir: "12:00", ke: 0, awalHari: "08:00" } });
  assert.match(laporan, /24 mnt/);
  // Chat semalam ikut hari ini, chat sesudah tutup ikut besok, dan hari tanpa chat customer tidak punya angka.
  assert.deepEqual(rataResponHari(daftar, "2026-12-23", cari, S, T("08:30", "2026-12-23")), { rata: 30 * 60, dibalas: 0, belum: 1, n: 1 });
  assert.deepEqual(rataResponHari(daftar, "2026-12-20", cari, S, T("12:00")), { rata: null, dibalas: 0, belum: 0, n: 0 });
});

test("telepon yang tersambung dihitung sebagai balasan toko: chat tidak lagi menunggu, waktu responnya sampai telepon diangkat", () => {
  const sapa = "Terima kasih telah menghubungi Inti Warna. Ada yang bisa kami bantu?";
  const chat = [masuk(T("12:33"), "Dimana lokasinya kak"), keluar(T("12:33") + 4e3, sapa), masuk(T("12:37"), "Lokasi dimana?")];
  const belum = hitung(chat);
  assert.deepEqual([belum.menunggu, belum.respon, belum.dibalas, belum.telepon], [true, null, false, false], "balasan otomatis saja belum dihitung dibalas");
  const telepon = keluar(T("12:38"), "Dari customer, tersambung 4 mnt", "telepon");
  const ket = new Map();
  const sudah = E.hitungSesi(E.urutkanPesan([...chat, telepon]), toko, S, { saatPesan: (p, k) => ket.set(p.id, k) });
  assert.deepEqual([sudah.menunggu, sudah.menungguSejak, sudah.respon, sudah.dibalas, sudah.telepon, sudah.balasN], [false, null, 300, true, true, 1]);
  assert.deepEqual([ket.get(telepon.id).telepon, ket.get(telepon.id).detik, ket.get(telepon.id).otomatis], [true, 300, false]);
  assert.equal(sudah.teksAkhir, "[Telepon] Dari customer, tersambung 4 mnt");
  assert.equal(sudah.salam, null, "telepon tidak dinilai salamnya, karena isinya tidak terbaca");
  // Diangkat dalam beberapa detik sesudah chat pertama: tetap balasan orang, bukan balasan otomatis, berapa pun panjang catatannya.
  const cepat = hitung([masuk(T("09:00"), "halo kak mau tanya cat"), keluar(T("09:00") + 5e3, "Dari customer, tersambung 12 mnt, panggilan yang panjang sekali", "telepon")]);
  assert.deepEqual([cepat.otomatis, cepat.respon, cepat.menunggu], [false, 5, false]);
  // Customer menulis lagi sesudah telepon: menunggu lagi seperti biasa. Ucapan penutup sesudah telepon tidak membuatnya menunggu.
  assert.equal(hitung([...chat, telepon, masuk(T("13:10"), "kak jadi berapa harga cat yang tadi?")]).menunggu, true);
  assert.equal(hitung([...chat, telepon, masuk(T("13:10"), "ok terima kasih kak")]).menunggu, false);
  // Di daftar menunggu dan di rata-rata laporan grup chat ini terhitung dibalas 5 menit.
  const sesi = [{ id: "a", toko: toko.kode, nomor: "1", kontak: `${toko.kode}_1`, nama: "", namaWa: "", hasil: "", ...sudah }];
  assert.equal(E.menungguBalasan(E.kenaliSemua(sesi, [], S)[0], T("12:50")), false);
  assert.deepEqual(E.responBerjalan(sesi, () => toko, S, T("12:50")), { rata: 300, dibalas: 1, belum: 0, n: 1 });
  // Telepon dari toko ke customer yang menunggu juga balasan. Chat yang dimulai toko dengan telepon tidak punya waktu respon.
  const keluarDulu = hitung([keluar(T("10:00"), "Dari toko, tersambung 2 mnt", "telepon"), masuk(T("10:05"), "ok kak")]);
  assert.deepEqual([keluarDulu.awalMasuk, keluarDulu.respon, keluarDulu.telepon], [false, null, true]);
});
