import test from "node:test";
import assert from "node:assert/strict";
import { SETELAN_AWAL, TOKO_AWAL } from "../../shared/defaults.mjs";
import { angkaTren } from "../../shared/harian.mjs";
import { svgTren } from "../../shared/grafik-tren.mjs";
import { buatFoto } from "../src/gambar.mjs";

test("gambar tren menjadi foto JPEG selebar 1080 dengan gambar kecilnya, memakai huruf dari paket sendiri", async () => {
  const tren = angkaTren({ toko: TOKO_AWAL, sesi: [], setelan: SETELAN_AWAL, hari: "2026-12-31", now: Date.UTC(2027, 0, 1, 1) });
  const g = svgTren(tren, { target: 5 });
  const f = await buatFoto(g.svg);
  assert.deepEqual([f.lebar, f.tinggi], [g.lebar, g.tinggi]);
  for (const b of [f.jpeg, f.kecil]) assert.equal(b.subarray(0, 3).toString("hex"), "ffd8ff", "JPEG");
  assert.ok(f.jpeg.length > 60_000 && f.jpeg.length < 900_000, `ukuran foto ${f.jpeg.length}`);
  assert.ok(f.kecil.length < 6_000, `ukuran gambar kecil ${f.kecil.length}`);
  // Tulisannya benar-benar tergambar: tanpa huruf, gambar yang sama jauh lebih kecil.
  const kosong = await buatFoto(g.svg.replace(/<text[^>]*>[^<]*<\/text>/g, ""));
  assert.ok(f.jpeg.length > kosong.jpeg.length * 1.3, `${f.jpeg.length} dan ${kosong.jpeg.length}`);
});
