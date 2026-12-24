import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BukuKontak, rapikanNama } from "../src/kontak.mjs";
import { samarkan, buatCatatan } from "../src/catat.mjs";
import { diam } from "./bantu/tiruan.mjs";

test("nama yang sebenarnya nomor telepon tidak dipakai", () => {
  assert.equal(rapikanNama("+62 812-3456-7801"), "");
  assert.equal(rapikanNama("  SCM   Budi "), "SCM Budi");
  assert.equal(rapikanNama(null), "");
});
test("nama di HP toko didahulukan, nama yang kosong tidak menghapus", () => {
  const ganti = [];
  const b = new BukuKontak({ catat: diam, saatGanti: (k) => ganti.push(k) });
  b.catatNama("62811", { wa: "Budi" });
  assert.deepEqual(b.nama("62811"), { nama: "Budi", namaWa: "Budi" });
  assert.deepEqual(ganti, [], "belum pernah chat, tidak ada yang perlu diperbarui");
  b.tandaiPernahChat("62811");
  b.catatNama("62811", { disimpan: "SCM Budi" });
  assert.deepEqual(b.nama("62811"), { nama: "SCM Budi", namaWa: "Budi" });
  b.catatNama("62811", { disimpan: "", wa: "" });
  b.catatNama("62811", { disimpan: "SCM Budi" });
  assert.deepEqual([b.nama("62811").nama, ganti], ["SCM Budi", ["62811"]]);
});
test("nama ikut pindah dari alamat tersembunyi ke nomor aslinya", () => {
  const b = new BukuKontak({ catat: diam });
  b.catatNama("lid1", { disimpan: "Kru Dewi" });
  b.tandaiPernahChat("lid1");
  b.pindah("lid1", "62811");
  assert.deepEqual([b.nama("62811").nama, b.pernahChat("62811")], ["Kru Dewi", true]);
});
test("tersimpan di disk, berkas rusak tidak mematikan penghubung", () => {
  const berkas = join(mkdtempSync(join(tmpdir(), "wt-")), "k.json");
  const a = new BukuKontak({ berkas, catat: diam });
  a.catatNama("62811", { disimpan: "Pak Budi" });
  a.simpan();
  assert.equal(new BukuKontak({ berkas, catat: diam }).nama("62811").nama, "Pak Budi");
  writeFileSync(berkas, "{rusak");
  assert.equal(new BukuKontak({ berkas, catat: diam }).nama("62811").nama, "");
});
test("nomor telepon tidak pernah tertulis di catatan kerja", () => {
  const isi = [];
  const c = buatCatatan({ tujuan: { write: (x) => isi.push(x) } });
  c.error({ err: new Error("NOT_FOUND wtSesi/ARIFIN_6281234567801_1766379600000"), jid: "6281234567801@s.whatsapp.net", dalam: { daftar: ["6281234567801"], kunci: { 6281234567801: 1 } } }, "gagal");
  c.child({ toko: "ARIFIN" }).warn({ err: new Error("6281234567801") }, "x");
  assert.equal(isi.length, 2);
  assert.equal(/\d{8,}/.test(isi.join("").replace(/"time":"[^"]+"/g, "")), false, isi.join(""));
  assert.equal(samarkan("62812 3456"), "62812 3456");
});
