import test from "node:test";
import assert from "node:assert/strict";
import { SETELAN_AWAL } from "../../shared/defaults.mjs";
import { kenaliSesi } from "../../shared/engine.mjs";
import { DaftarInternal, grupInternal } from "../src/internal.mjs";
import { dbTiruan, diam } from "./bantu/tiruan.mjs";

const grup = (nama, x = {}) => grupInternal({ nama, anggota: 12, toko: ["ARIFIN"], ...x }, SETELAN_AWAL);
const orang = (...n) => n.map((x) => [x]);
const baru = (db = dbTiruan()) => Object.assign(new DaftarInternal({ db, catat: diam, setelan: () => SETELAN_AWAL, namaToko: () => ({ ARIFIN: "IW Arifin Ahmad" }), jeda: 5 }), { dbUji: db });

test("grup mana yang dianggap internal", () => {
  for (const n of ["SCM IW Area 2", "Kru IW Arifin", "Kepala Toko Inti Warna", "Admin IW", "Gudang IW"]) assert.equal(grup(n), true, n);
  for (const n of ["IW - Pak Budi", "Inti Warna", "Tukang Cat Langganan IW", "Proyek Ruko SCM", "Keluarga Besar", "Promo IW", "Arisan RT 05"]) assert.equal(grup(n), false, n);
  assert.equal(grup("Koordinasi", { toko: ["ARIFIN", "TJ"] }), true, "dua toko IW ada di grup yang sama");
  assert.equal(grup("Komunitas Tukang", { toko: ["ARIFIN", "TJ"] }), false, "grup customer tetap customer walaupun dua toko ikut");
  assert.equal(grup("Kru IW", { anggota: 350 }), false, "grup sangat besar biasanya komunitas");
});

test("anggota grup internal jadi nomor internal, termasuk alamat tersembunyinya", async () => {
  const d = baru();
  await d.muat();
  d.aturNomorToko("ARIFIN", ["628110000001", "lid900000000000001"]);
  d.aturGrup("ARIFIN", [
    { id: "1@g.us", nama: "SCM IW", anggota: [["628120000001"], ["628120000002", "lid123456789012345"], ["628110000001"]] },
    { id: "2@g.us", nama: "Tukang Langganan", anggota: orang("628130000001", "628120000001") },
  ]);
  await d.simpan();
  const o = d.dbUji.baca("wtInternal", "otomatis");
  assert.deepEqual(o.grup, { 628120000001: "SCM IW", 628120000002: "SCM IW", lid123456789012345: "SCM IW" });
  assert.deepEqual(o.tokoIw, { 628110000001: "ARIFIN", lid900000000000001: "ARIFIN" });
  assert.deepEqual(d.dbUji.baca("wtInternal", "grup").daftar.map((g) => [g.nama, g.anggota, g.otomatis]), [["SCM IW", 3, true], ["Tukang Langganan", 2, false]]);
  const siapa = (nomor) => kenaliSesi({ nomor, nama: "Budi" }, d.untukKenali(), SETELAN_AWAL);
  assert.deepEqual([siapa("628120000002").jenis, siapa("628120000002").bagian], ["internal", "scm"]);
  assert.equal(siapa("628130000001").jenis, "customer");
  assert.equal(siapa("628110000001").sebab, "Nomor WhatsApp toko IW Arifin Ahmad");
});

test("nomor pengirim laporan jadi internal, dan yang lama dilepas waktu nomornya diganti", async () => {
  const d = baru();
  await d.muat();
  d.aturNomorToko("ARIFIN", ["628110000001"]);
  await d.simpan();
  assert.equal("pengirim" in d.dbUji.baca("wtInternal", "otomatis"), false, "tidak ditulis selama belum ada");
  d.aturPengirim(["628110000099", "lid900000000000099"]);
  await d.simpan();
  assert.deepEqual(d.dbUji.baca("wtInternal", "otomatis").pengirim, ["628110000099", "lid900000000000099"]);
  const siapa = (x, nomor) => kenaliSesi({ nomor, nama: "", suhu: "hot", awalMasuk: true }, x.untukKenali(), SETELAN_AWAL);
  assert.deepEqual([siapa(d, "628110000099").jenis, siapa(d, "628110000099").sebab], ["internal", "Nomor pengirim laporan grup"]);
  const e = baru(d.dbUji);
  await e.muat();
  assert.equal(siapa(e, "lid900000000000099").jenis, "internal", "tetap dikenali setelah penghubung dinyalakan ulang");
  e.aturPengirim(["628110000098"]);
  await e.simpan();
  assert.deepEqual(e.dbUji.baca("wtInternal", "otomatis").pengirim, ["628110000098"]);
});

test("dua toko di grup yang sama dikenali dari anggotanya, walaupun baru satu HP yang melapor", async () => {
  const d = baru();
  await d.muat();
  d.aturNomorToko("ARIFIN", ["628110000001"]);
  d.aturNomorToko("TJ", ["628110000002"]);
  d.aturGrup("ARIFIN", [{ id: "1@g.us", nama: "Koordinasi Area", anggota: orang("628110000001", "628110000002", "628120000009") }]);
  await d.simpan();
  assert.deepEqual(d.dbUji.baca("wtInternal", "grup").daftar[0].toko, ["ARIFIN", "TJ"]);
  assert.equal(d.dbUji.baca("wtInternal", "otomatis").grup["628120000009"], "Koordinasi Area");
});

test("pilihan admin menang atas tebakan", async () => {
  const d = baru();
  await d.muat();
  d.aturGrup("ARIFIN", [{ id: "1@g.us", nama: "SCM IW", anggota: orang("628120000001") }, { id: "2@g.us", nama: "Futsal", anggota: orang("628120000002") }]);
  d.pilihan = { "1@g.us": false, "2@g.us": true };
  await d.simpan();
  assert.deepEqual(d.dbUji.baca("wtInternal", "otomatis").grup, { 628120000002: "Futsal" });
});

test("hanya menulis bila ada yang berubah", async () => {
  const d = baru();
  await d.muat();
  const isi = [{ id: "1@g.us", nama: "SCM IW", anggota: orang("628120000001", "628120000002") }];
  d.aturGrup("ARIFIN", isi);
  await d.simpan();
  const n = d.dbUji.tulisan.length;
  d.aturGrup("ARIFIN", [{ ...isi[0], anggota: orang("628120000002", "628120000001") }]);
  await d.simpan();
  assert.equal(d.dbUji.tulisan.length, n, "urutan anggota berubah, isinya sama");
});

test("penghubung dinyalakan ulang: kru tetap internal sebelum HP tokonya melapor lagi", async () => {
  const a = baru();
  await a.muat();
  a.aturGrup("ARIFIN", [{ id: "1@g.us", nama: "Kru IW Arifin", anggota: orang("628120000001") }]);
  a.aturGrup("TJ", [{ id: "2@g.us", nama: "Kru IW Tunas Jaya", anggota: orang("628120000002") }]);
  await a.simpan();
  const b = baru(a.dbUji);
  await b.muat();
  b.aturGrup("TJ", [{ id: "3@g.us", nama: "Kru IW TJ Baru", anggota: orang("628120000003") }]);
  await b.simpan();
  assert.deepEqual(a.dbUji.baca("wtInternal", "otomatis").grup, { 628120000001: "Kru IW Arifin", 628120000003: "Kru IW TJ Baru" });
});

test("nomor yang chat ke banyak toko dicatat, nomor toko sendiri tidak", async () => {
  const d = baru();
  await d.muat();
  d.aturNomorToko("ARIFIN", ["628110000001"]);
  d.aturBanyak("628110000001", 4);
  d.aturBanyak("628140000001", 1);
  d.aturBanyak("628140000002", 3);
  assert.deepEqual(d.multi, { 628140000002: 3 });
  assert.equal(kenaliSesi({ nomor: "628140000002", nama: "Andi" }, d.untukKenali(), SETELAN_AWAL).jenis, "cek");
  d.aturBanyak("628140000002", 1);
  assert.deepEqual(d.multi, {});
});

test("nomor yang terlalu sering chat masuk Perlu dicek, kecuali sudah dikenali", async () => {
  const d = baru();
  await d.muat();
  d.manual = { isi: {}, customer: { 628120000003: { oleh: "Kepala" } } };
  d.aturNomorToko("ARIFIN", ["628110000001"]);
  d.aturGrup("ARIFIN", [{ id: "1@g.us", nama: "Kru IW", anggota: orang("628120000002") }]);
  for (const n of ["628110000001", "628120000001", "628120000002", "628120000003"]) d.aturSering(n, 14);
  d.aturSering("628120000004", 3);
  await d.simpan();
  assert.deepEqual(d.dbUji.baca("wtInternal", "otomatis").sering, { 628120000001: 14 }, "nomor toko, anggota grup, dan yang sudah dipastikan tidak perlu ikut");
  const siapa = (nomor) => kenaliSesi({ nomor, nama: "" }, d.untukKenali(), SETELAN_AWAL);
  assert.deepEqual([siapa("628120000001").jenis, siapa("628120000001").sebab], ["cek", "Chat 14 kali dalam 30 hari"]);
  assert.deepEqual([siapa("628120000002").jenis, siapa("628120000003").jenis, siapa("628120000004").jenis], ["internal", "customer", "customer"]);
  d.aturSering("628120000001", 6);
  assert.equal(d.sering["628120000001"], 14, "laporan dari toko lain yang lebih jarang tidak menurunkan angka");
  d.aturSering("628120000001", 6, { tepat: true });
  assert.equal(d.sering["628120000001"], 6, "hitungan ulang harian dipakai apa adanya");
  d.aturSering("628120000001", 2, { tepat: true });
  assert.equal("628120000001" in d.sering, false);
  const e = baru(d.dbUji);
  await e.muat();
  assert.equal(e.sering["628120000001"], 14, "tetap diingat setelah dinyalakan ulang");
});

test("toko berganti nomor: nomor lamanya tidak lagi dianggap nomor toko", () => {
  const d = baru();
  d.aturNomorToko("ARIFIN", ["628110000001"]);
  d.aturNomorToko("ARIFIN", ["628110000005"]);
  assert.deepEqual(d.tokoIw, { 628110000005: "ARIFIN" });
  d.aturNomorToko("ARIFIN", []);
  assert.deepEqual(d.tokoIw, { 628110000005: "ARIFIN" }, "nomor yang belum terbaca tidak menghapus catatan");
});
