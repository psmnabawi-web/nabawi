import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Rem, lamaMenunggu } from "../src/rem.mjs";

const MENIT = 60e3;
const folder = () => mkdtempSync(join(tmpdir(), "wt-rem-"));

test("menyala ulang beberapa kali tidak ditahan, setelah itu jedanya makin lama sampai 1 jam", () => {
  const kini = 1e12;
  assert.deepEqual([0, 3, 4, 5, 6, 7, 8, 9, 15].map((n) => lamaMenunggu(Array(n).fill(kini - MENIT), kini) / MENIT), [0, 0, 2, 4, 8, 16, 32, 60, 60]);
  assert.equal(lamaMenunggu(Array(9).fill(kini - 7 * 60 * MENIT), kini), 0, "yang sudah lama tidak dihitung");
});

test("riwayat menyala disimpan di disk, dan dilupakan setelah sehat", () => {
  const berkas = join(folder(), "nyala.json");
  const kini = Date.now();
  assert.deepEqual([1, 2, 3, 4, 5].map(() => new Rem(berkas).nyala(kini) / MENIT), [0, 0, 0, 0, 2]);
  new Rem(berkas).lupakan();
  assert.equal(new Rem(berkas).nyala(kini), 0);
  writeFileSync(berkas, "{rusak");
  assert.equal(new Rem(berkas).nyala(kini), 0);
});

test("project yang bukan milik aplikasi ini ditolak sebelum menyentuh database, dan kegagalannya dihitung", () => {
  const data = folder();
  const { FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST, ...env } = process.env;
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", new URL("../src/index.mjs", import.meta.url).pathname], { env: { ...env, FIREBASE_PROJECT: "aplikasi-lain", DATA_DIR: data }, encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /bukan untuk WA Tracking Inti Warna/);
  assert.equal(JSON.parse(readFileSync(join(data, "nyala.json"), "utf8")).length, 1);
  assert.equal(existsSync(join(data, "siap.json")), false);
});
