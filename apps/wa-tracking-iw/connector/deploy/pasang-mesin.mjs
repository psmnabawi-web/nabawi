// Menyiapkan atau memperbarui mesin penghubung WhatsApp di Google Cloud. Aman dijalankan berulang.
//   FIREBASE_TOKEN=... node connector/deploy/pasang-mesin.mjs
//
// Mesinnya berbayar, jadi hanya dibuat bila connector/deploy/mesin.json berisi "setuju": true.
// Sebelum itu skrip hanya membaca: syaratnya sudah siap atau belum, dan perkiraan biayanya dari daftar harga resmi Google.
import { appendFileSync, readFileSync } from "node:fs";
import { Henti, buatApi, cariProyek, catat, jeda } from "../../scripts/google.mjs";
import { bungkus } from "./bungkus.mjs";
import { catatanMesin, harga, pembayaran, siapkanMesin } from "./mesin-google.mjs";

const baca = (nama) => readFileSync(new URL(nama, import.meta.url), "utf8");
const atur = JSON.parse(baca("mesin.json"));
const rupiah = (x) => `Rp${Math.round(x).toLocaleString("id-ID")}`;
const api = buatApi();
const proyek = await cariProyek(api);
if (!proyek) throw new Henti("Project WA Tracking Inti Warna belum ada. Jalankan scripts/pasang-firebase.mjs dulu.");

if (atur.setuju !== true) {
  const { aktif, pilihan } = await pembayaran(api, proyek);
  catat(aktif || pilihan.length === 1 ? "Syarat mesin siap, tinggal menunggu persetujuan pemilik" : pilihan.length ? "Syarat mesin belum lengkap: akun pembayaran perlu dipilih" : "Syarat mesin belum lengkap: akun pembayaran Google belum ada");
  for (const wilayah of [...new Set([atur.wilayah, "asia-southeast2"])]) {
    const h = await harga(api, { ...atur, wilayah });
    const bagian = Object.entries(h).map(([k, v]) => `${k} ${rupiah(v.sebulan)}${v.gratis ? ` (gratis ${v.gratis} ${v.unit} pertama)` : ""}`);
    catat(`Harga resmi ${atur.jenis} di ${wilayah}, paling banyak ${rupiah(Object.values(h).reduce((a, v) => a + v.sebulan, 0))} sebulan: ${bagian.join(", ")}`);
  }
  catat("Belum ada yang dibuat atau diubah");
  process.exit(0);
}

const kode = bungkus();
const { batas } = await siapkanMesin({ api, proyek, atur, kode, skrip: baca("mesin.sh"), catat });
if (batas) catat(`Google mengirim email bila biaya sebulan mendekati ${batas}`);

/* ---------- tunggu penghubungnya melapor ke database ---------- */
const url = `https://firestore.googleapis.com/v1/projects/${proyek}/databases/(default)/documents/wtPerangkat/_penghubung`;
for (const awal = Date.now(); ; await jeda(15e3)) {
  const { ok, j } = await api("GET", url);
  const at = Number(j?.fields?.at?.integerValue || 0);
  if (ok && j.fields?.versi?.stringValue?.endsWith(`+${kode.versi}`) && Date.now() - at < 5 * 60e3) break;
  if (Date.now() - awal > 15 * 60e3) {
    (await catatanMesin(api, proyek)).forEach((x) => console.log(`  ${x}`));
    throw new Henti("Penghubung belum melapor setelah 15 menit. Catatan pemasangan di mesinnya ada di atas.");
  }
}
catat(`Penghubung menyala dan melapor, kode versi ${kode.versi}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Penghubung WhatsApp menyala\n\n- Kode versi ${kode.versi}\n- Toko ditautkan dari aplikasi, menu WhatsApp\n`);
