// Uji penghubung yang sebenarnya dengan emulator database, tanpa browser dan tanpa WhatsApp:
// angka yang baru ada di versi ini (nota belanja) dihitung sekali untuk chat lama, lalu tidak diulang saat penghubung dinyalakan lagi.
// Tidak tergantung jam. Semua nomor, nama, dan isi chat di sini karangan.
//   npx firebase emulators:exec --only auth,firestore --project demo-wa-iw "node test/alur-lengkapi.mjs"
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bacaDok, kosongkan, tulisDok, PROYEK } from "./bantu/emulator.mjs";
import { sampai, tunggu } from "../connector/test/bantu/tiruan.mjs";
import { buatCatatan } from "../connector/src/catat.mjs";
import { jalankan } from "../connector/src/penghubung.mjs";
import { SETELAN_AWAL, TOKO_AWAL } from "../shared/defaults.mjs";
import { VERSI_ANGKA, hitungSesi } from "../shared/engine.mjs";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "jalankan lewat firebase emulators:exec");
const MENIT = 60e3;
const NOTA = "Terima kasih telah berbelanja di Inti Warna.\n\n*Rincian Belanja:*\n- CAT EKSTERIOR 3.5L x2.0: Rp 526,012.00\n\n*Total Belanja:* Rp 526,012.00\n\nSemoga hari Anda menyenangkan!";
const log = [];
const catat = buatCatatan({ level: "debug", tujuan: { write: (x) => log.push(x) } });
const nyala = (folder) =>
  jalankan({
    env: { FIREBASE_PROJECT: PROYEK, DATA_DIR: folder }, catat, saatMati: (alasan) => log.push(`MATI ${alasan}`),
    sambungan: () => { throw new Error("uji ini tidak menyambung ke WhatsApp"); },
    waktu: { denyut: 1500, menit: 300, ulangi: 500, antarToko: 20, internal: 150, tulis: 200 },
  });
let langkah = 0;
const lulus = (teks) => console.log(`${String(++langkah).padStart(2)}. ${teks}`);
const dilengkapi = () => log.filter((x) => String(x).includes("angka baru dilengkapi di chat lama")).length;

const { kode, ...toko } = TOKO_AWAL[0];
const awal = Date.now() - 2 * 24 * 60 * MENIT;
const p = (arah, menit, teks, i) => ({ id: `u${i}`, arah, tipe: "teks", teks, at: awal + menit * MENIT });
const chat = {
  nota: ["6281200000041", [p("masuk", 0, "cat eksterior putih 3.5 liter ada?", 1), p("keluar", 2, "Ada Pak, mau berapa?", 2), p("masuk", 3, "2 ya, saya ke toko", 3), p("keluar", 40, NOTA, 4)]],
  biasa: ["6281200000042", [p("masuk", 5, "kuas 3 inci berapa?", 5), p("keluar", 7, "25 ribu Bu", 6)]],
};
/** Sesi seperti yang ditulis versi sebelum ada nota: tanpa angka nota, dengan angka lama dan tanda dari orang. */
async function tulisLama() {
  const id = {};
  for (const [nama, [nomor, pesan]] of Object.entries(chat)) {
    const { nota, notaNilai, ...angka } = hitungSesi(pesan, { kode, ...toko }, SETELAN_AWAL);
    id[nama] = `${kode}_${nomor}_${pesan[0].at}`;
    await tulisDok("wtChat", id[nama], { toko: kode, kontak: `${kode}_${nomor}`, akhir: angka.akhir, pesan });
    await tulisDok("wtSesi", id[nama], { ...angka, toko: kode, kontak: `${kode}_${nomor}`, nomor, nama: "Uji", namaWa: "", respon: 999, hasil: "tidak", alasan: "harga", ditandaiOleh: "Dewi" });
  }
  return id;
}

await kosongkan();
await tulisDok("wtToko", kode, toko);
let id = await tulisLama();
const folder = mkdtempSync(join(tmpdir(), "wt-lengkap-"));
let hub;
try {
  hub = await nyala(folder);
  await sampai(async () => (await bacaDok("wtPerangkat", "_penghubung"))?.angka === VERSI_ANGKA, "chat lama dilengkapi", 15000);
  await sampai(async () => (await bacaDok("wtSesi", id.nota)).nota === true, "angka nota tertulis", 8000);
  let [a, b] = [await bacaDok("wtSesi", id.nota), await bacaDok("wtSesi", id.biasa)];
  assert.deepEqual([a.nota, a.notaNilai, a.respon, a.hasil, a.alasan, a.ditandaiOleh], [true, 526012, 999, "tidak", "harga", "Dewi"], "angka lama dan tanda dari orang tidak disentuh");
  assert.deepEqual(["nota" in b, "notaNilai" in b, b.respon, b.hasil], [false, false, 999, "tidak"], "chat tanpa nota tidak ditulis");
  assert.equal(dilengkapi(), 1);
  lulus("Versi baru menyala: nota di chat lama terbaca sekali, angka lain dan tanda dari orang tidak berubah");

  await hub.tutup();
  hub = null;
  id = await tulisLama();
  hub = await nyala(folder);
  await tunggu(2500); // beberapa kali putaran pekerjaan berkala
  assert.equal(await hub.lengkapiAngka(), null);
  [a, b] = [await bacaDok("wtSesi", id.nota), await bacaDok("wtSesi", id.biasa)];
  assert.deepEqual(["nota" in a, "nota" in b], [false, false], "tidak dibaca ulang");
  assert.equal((await bacaDok("wtPerangkat", "_penghubung")).angka, VERSI_ANGKA);
  assert.equal(dilengkapi(), 1);
  lulus("Penghubung dinyalakan lagi: chat lama tidak dibaca ulang");

  assert.equal(log.some((x) => String(x).startsWith("MATI")), false);
  assert.equal(log.join("").includes("6281200000041"), false, "catatan kerja tidak memuat nomor");
  console.log(`\nSemua ${langkah} alur melengkapi chat lama lulus.`);
} catch (e) {
  console.error(`\nGAGAL setelah langkah ${langkah}\n`, e);
  console.error("Catatan penghubung:\n", log.slice(-12).join(""));
  process.exitCode = 1;
} finally {
  if (hub) await hub.tutup().catch(() => {});
}
