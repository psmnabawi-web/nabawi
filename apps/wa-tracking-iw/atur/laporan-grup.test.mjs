import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { LAPORAN_AWAL } from "../shared/defaults.mjs";
import { cariGrup, kata, rapat, susun } from "./laporan-grup.mjs";

const sidik = (t) => createHash("sha256").update(t).digest("hex");
const G = (n) => `12036300000000000${n}@g.us`;
// Nama contoh, bukan nama grup sungguhan.
const daftar = [
  { id: G(1), nama: "Contoh Leader Toko" },
  { id: G(2), nama: "Contoh 07 - Koordinator Toko 🎨" },
  { id: G(3), nama: "Contoh Pengumuman", tutup: true },
  { id: G(4), nama: "Koordinator Gudang 07" },
];
const minta = (x) => ({ persis: [sidik("contoh07koordinatortoko")], semuaKata: [[sidik("koordinator")], [sidik("07")]], ...x });

test("nama grup dicocokkan tanpa spasi, tanda baca, emoji, dan huruf besar", () => {
  assert.equal(rapat("Contoh 07 - Koordinator Toko 🎨"), "contoh07koordinatortoko");
  assert.deepEqual(kata("Contoh 07 - Koordinator Toko 🎨"), ["contoh", "07", "koordinator", "toko"]);
  assert.deepEqual(cariGrup(daftar, minta()).cocok.map((g) => g.id), [G(2)], "nama persis didahulukan walaupun dua grup memuat katanya");
  const lewatKata = cariGrup(daftar, minta({ persis: [] }));
  assert.deepEqual([lewatKata.cara, lewatKata.cocok.length], ["kata di namanya", 2]);
  assert.equal(cariGrup(daftar, { persis: [sidik("tidakada")] }).cocok.length, 0);
});

test("jam diganti dan grup ditambahkan di belakang grup yang sudah ada", () => {
  const lap = { ...LAPORAN_AWAL, jam: ["10:00", "14:00"], grupManajemen: G(1) };
  const r = susun(lap, daftar, { jam: ["12:00", "17:00"], tambahGrup: [minta()] });
  assert.deepEqual(r.baru, { jam: ["12:00", "17:00"], grupManajemen: G(1), grupTambahan: [G(2)] });
  assert.equal(r.ringkas, "Jam kirim 12.00 dan 17.00. Rekap semua toko ke Contoh Leader Toko dan Contoh 07 - Koordinator Toko 🎨");
  assert.ok(!r.kabar.join().includes("Contoh"), "nama grup tidak ikut ke log");
  // Dijalankan sekali lagi: tidak ada yang berubah.
  assert.deepEqual(susun({ ...lap, ...r.baru }, daftar, { jam: ["12:00", "17:00"], tambahGrup: [minta()] }).baru, {});
});

test("tidak memilih bila ragu: dua grup cocok, grup khusus admin, grup tidak ada, atau sudah lima grup", () => {
  const lap = { ...LAPORAN_AWAL, grupManajemen: G(1) };
  const tambah = (g, l = lap) => susun(l, daftar, { tambahGrup: [g] });
  assert.deepEqual(tambah(minta({ persis: [] })).baru, {});
  assert.match(tambah(minta({ persis: [] })).kabar[0], /2 grup cocok lewat kata di namanya, jadi tidak dipilih/);
  assert.deepEqual(tambah({ persis: [sidik("contohpengumuman")] }).baru, {});
  assert.match(tambah({ persis: [sidik("contohpengumuman")] }).kabar[0], /hanya admin grup/);
  assert.match(tambah({ persis: [sidik("lain")] }).kabar[0], /tidak ada di daftar grup nomor pengirim/);
  assert.match(tambah({ persis: [sidik("contohleadertoko")] }).kabar[0], /sudah menjadi tujuan rekap/);
  const penuh = { ...lap, grupTambahan: [5, 6, 7, 8].map(G) };
  assert.deepEqual(tambah(minta(), penuh).baru, {});
  assert.deepEqual(tambah(minta(), { ...LAPORAN_AWAL, grupManajemen: "" }).baru, { grupManajemen: G(2), grupTambahan: [] }, "belum ada grup: menjadi grup pertama");
  assert.throws(() => susun(lap, daftar, { jam: ["25:00"] }));
  assert.throws(() => susun({ ...lap, jadwal: "waktu" }, daftar, { jam: ["12:00"] }));
});

test("berkas permintaan: hanya sidik jari, tanpa nama grup", () => {
  const j = JSON.parse(readFileSync(new URL("./laporan-grup.json", import.meta.url), "utf8"));
  assert.equal(typeof j.terapkan, "boolean");
  assert.match(j.berlakuSampai, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(typeof j.oleh === "string" && j.oleh.length > 3);
  for (const g of j.tambahGrup) for (const s of [...g.persis, ...g.semuaKata.flat()]) assert.match(s, /^[0-9a-f]{64}$/);
});
