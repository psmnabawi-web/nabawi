import test from "node:test";
import assert from "node:assert/strict";
import { SETELAN_AWAL } from "../shared/defaults.mjs";
import { ringkas, ringkasPamit, ringkasTelepon, ringkasTren, tertinggal, ringkasLanjut } from "./periksa-chat.mjs";

const JAM = 3600e3;
const now = Date.UTC(2026, 0, 10, 5);
const s = (kontak, mulaiJamLalu, x = {}) => ({ kontak, mulai: now - mulaiJamLalu * JAM, akhir: now - mulaiJamLalu * JAM + 60e3, menunggu: false, menungguSejak: 0, nKeluar: 1, awalMasuk: true, jenis: "", hasil: "", ...x });
const tunggu = (kontak, jamLalu, x = {}) => s(kontak, jamLalu, { menunggu: true, menungguSejak: now - jamLalu * JAM + 60e3, ...x });

test("chat yang tertulis menunggu padahal toko sudah menulis lagi di chat berikutnya", () => {
  const r = tertinggal([
    tunggu("A_1", 40), s("A_1", 16.2, { awalMasuk: false }), // toko menulis lagi 23,8 jam kemudian
    tunggu("A_2", 30), s("A_2", 10), // customer menulis lagi lalu dibalas
    tunggu("A_3", 30), tunggu("A_3", 5, { nKeluar: 0 }), // customer menulis lagi, belum dibalas: nomor yang sama dua kali
    tunggu("A_4", 3), // benar-benar menunggu
    tunggu("A_5", 60), // lewat 48 jam, tidak dihitung
    tunggu("A_6", 20, { jenis: "internal" }),
  ], now);
  assert.equal(r.tunggu, 5);
  assert.deepEqual(r.ditulisLagi.map((x) => [Math.round(x.jarak * 10) / 10, x.dimulaiToko]), [[23.8, true], [20, false]]);
  assert.equal(r.ganda, 1);
  const baris = ringkas(r);
  assert.match(baris[0], /40% sudah ditulis toko lagi.*20% nomor yang sama/);
  assert.match(baris[3], /ya$/);
  assert.ok(!baris.join(" ").includes("A_"), "kunci kontak tidak ikut tercetak");
  assert.deepEqual(ringkas(tertinggal([], now)), ["Tidak ada chat yang tertulis menunggu balasan."]);
});

test("chat yang dijawab lewat telepon: hanya ya atau tidak dan persen yang tercetak", () => {
  assert.match(ringkasTelepon([s("B_1", 3, { jenis: "customer" }), s("B_2", 2, { jenis: "internal", telepon: true })], now), /belum ada yang tercatat$/);
  // Dua chat dijawab lewat telepon. Di salah satunya customer menulis lagi sesudah telepon, jadi menunggu lagi.
  const baris = ringkasTelepon([s("B_1", 3, { jenis: "customer", telepon: true }), tunggu("B_3", 2, { jenis: "customer", telepon: true }), s("B_4", 1, { jenis: "customer" })], now);
  assert.match(baris, /sudah ada yang tercatat, 50% di antaranya tidak lagi dihitung menunggu balasan$/);
  assert.ok(!baris.includes("B_"), "kunci kontak tidak ikut tercetak");
});

test("chat yang masih menunggu sejak ucapan pamit customer: hanya ada atau tidak ada yang tercetak", () => {
  const pamit = "Baik kak, makasih infonya.. nnt kalau jadi kesana";
  const c = (kontak, jamLalu, x = {}) => tunggu(kontak, jamLalu, { jenis: "customer", akhir: now - jamLalu * JAM + 60e3, ...x });
  // Mulai menunggu tepat di ucapan pamit: sisa hitungan lama.
  assert.match(ringkasPamit([c("C_1", 3, { teksAkhir: pamit })], now, SETELAN_AWAL), /masih ada$/);
  // Pertanyaan belum dijawab lalu customer pamit: memang menunggu sejak pertanyaannya. Begitu juga pertanyaan biasa, dan chat yang sudah tidak menunggu.
  const beres = [
    c("C_2", 3, { teksAkhir: pamit, akhir: now - 2 * JAM }),
    c("C_3", 2, { teksAkhir: "Makasih kak, yang 5 kg berapa?" }),
    s("C_4", 1, { jenis: "customer", teksAkhir: pamit }),
  ];
  const baris = ringkasPamit(beres, now, SETELAN_AWAL);
  assert.match(baris, /tidak ada$/);
  assert.ok(!baris.includes("C_") && !baris.includes("makasih"), "kunci kontak dan isi chat tidak ikut tercetak");
});

test("grafik tren dari data asli: hanya tanggal, persen toko, dan banyaknya hari yang tercetak", () => {
  const h = (n) => ({ n, rata: n ? 7777 : null, dibalas: n, belum: 0 });
  const t = { dari: "2026-12-29", sampai: "2026-12-31", jenis: "pakai", tanggal: ["2026-12-29", "2026-12-30", "2026-12-31"], semua: { harian: [h(3), h(41), h(14)] }, toko: [
    { kode: "RAHASIA1", nama: "Toko Rahasia", harian: [h(3), h(41), h(9)], periode: h(53), akhir: h(9) },
    { kode: "RAHASIA2", nama: "Toko Lain", harian: [h(0), h(0), h(5)], periode: h(5), akhir: h(5) },
  ] };
  const baris = ringkasTren(t);
  assert.equal(baris[0], "Grafik tren rekap pagi: 29-31 Des 2026, 3 hari sejak aplikasi dipasang. Toko yang punya angka: 29/12 50%, 30/12 50%, 31/12 100%");
  assert.equal(baris[1], "Di grafik itu 50% toko punya garis lebih dari satu hari. Paling sedikit 1 hari, paling banyak 3 hari");
  assert.equal(baris[2], "Titik grafik yang digambar terpotong karena jauh di atas yang lain: 0%");
  assert.doesNotMatch(baris.join(" "), /RAHASIA|Rahasia|7777|130|41|53/, "nama toko, angka respon, dan jumlah chat tidak tercetak");
  assert.match(ringkasTren({ ...t, toko: [{ harian: [h(0), h(0), h(0)], periode: h(0) }] })[1], /belum ada toko yang punya angka/);
});

test("chat yang balasannya tercatat di chat berikutnya: hanya persen per tanggal yang tercetak", () => {
  const at = (tgl, jam) => Date.parse(`${tgl}T${jam}:00+07:00`);
  const toko = [{ kode: "RAHASIA1", nama: "Toko Rahasia", jamBuka: "08:00", jamTutup: "17:00" }, { kode: "RAHASIA2", nama: "Toko Lain", jamBuka: "08:00", jamTutup: "17:00" }];
  const s = (kode, tgl, x) => ({ toko: kode, jenis: "customer", awalMasuk: true, hasil: "", mulai: at(tgl, "10:00"), tanggal: tgl, respon: null, menunggu: false, dilanjutkan: false, ...x });
  const sesi = [s("RAHASIA1", "2026-12-28", { menunggu: true, dilanjutkan: true }), s("RAHASIA1", "2026-12-28", { respon: 60 }), s("RAHASIA2", "2026-12-29", { respon: 60 }), s("RAHASIA1", "2026-12-29", { menunggu: true }), s("RAHASIA1", "2026-12-29", { jenis: "internal" })];
  const baris = ringkasLanjut({ tanggal: ["2026-12-28", "2026-12-29"], toko }, sesi, toko, { jamBuka: "08:00", jamTutup: "17:00" });
  assert.deepEqual(baris, ["Toko yang punya chat customer: 28/12 50%, 29/12 100%", "Chat customer yang balasannya tercatat di chat berikutnya: 28/12 50%, 29/12 0%"]);
  assert.doesNotMatch(baris.join(" "), /RAHASIA|Rahasia/);
});
