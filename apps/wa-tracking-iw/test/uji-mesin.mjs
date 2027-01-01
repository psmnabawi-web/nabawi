// Uji pemasangan penghubung di mesin Linux sungguhan: skrip mesin, layanan systemd, versi baru, kembali ke versi lama,
// dan sambungan ke server WhatsApp yang asli sampai QR keluar. Kurir titipan, layanan kedua di mesin itu, ikut diuji.
// Database dan login memakai emulator di mesin yang sama.
// Mengubah /opt, /etc, dan systemd, jadi hanya untuk mesin sekali pakai seperti GitHub Actions:
//   MESIN_SEKALI_PAKAI=ya npx firebase emulators:exec --only auth,firestore --project demo-wa-iw "node test/uji-mesin.mjs"
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bungkus } from "../connector/deploy/bungkus.mjs";
import { AUTH, FIRESTORE, PROYEK, bacaDok, kosongkan, tulisDok } from "./bantu/emulator.mjs";

assert.equal(process.env.MESIN_SEKALI_PAKAI, "ya", "Uji ini mengubah sistem. Jalankan hanya di mesin sekali pakai.");
assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "jalankan lewat firebase emulators:exec");
const AKAR = fileURLToPath(new URL("..", import.meta.url));
const LAYANAN = "wa-tracking-iw";
const RUMAH = "/opt/wa-tracking-iw";
const DATA = "/var/lib/wa-tracking-iw";
const KURIR = "wa-kurir";
const DATA_KURIR = "/var/lib/wa-kurir";

let n = 0;
const lulus = (t) => console.log(`${String(++n).padStart(2)}. ${t}`);
const tunggu = (ms) => new Promise((ya) => setTimeout(ya, ms));
async function sampai(syarat, ket, detik = 60) {
  for (let i = 0; i < detik * 2; i++) {
    const x = await syarat();
    if (x) return x;
    await tunggu(500);
  }
  throw new Error(`Tidak tercapai dalam ${detik} detik: ${ket}`);
}
const sudo = (...a) => execFileSync("sudo", a, { encoding: "utf8" }).trim();
const cobaSudo = (...a) => spawnSync("sudo", a, { encoding: "utf8" });
/** Untuk yang membaca keterangan mesin tiruan: server tiruannya ada di program ini, jadi tidak boleh ditunggu dengan cara berhenti total. */
const sudoSambilMelayani = (...a) => new Promise((ya, tidak) => spawn("sudo", a, { stdio: "inherit" }).on("error", tidak).on("close", ya));
const periksaVersi = () => sudoSambilMelayani("systemctl", "start", "wa-iw-perbarui.service");
const isi = (jalur) => cobaSudo("cat", jalur).stdout.trim();
const siap = () => cobaSudo("test", "-f", `${DATA}/siap.json`).status === 0;
const pid = (layanan = LAYANAN) => Number(sudo("systemctl", "show", "-p", "MainPID", "--value", layanan));
const membukaPort = (p) => cobaSudo("ss", "-Hltnp").stdout.split("\n").some((x) => x.includes(`pid=${p},`));
const memoriMB = (p) => Math.round(Number(sudo("ps", "-o", "rss=", "-p", String(p))) / 1024);

/* ---------- keterangan mesin tiruan, menggantikan metadata.google.internal ---------- */
const keterangan = { "wa-proyek": PROYEK, "startup-script": readFileSync(join(AKAR, "connector/deploy/mesin.sh"), "utf8") };
const pakaiKode = ({ versi, kode }) => Object.assign(keterangan, { "wa-versi": versi, "wa-kode": kode });
const server = createServer((q, r) => {
  const x = keterangan[q.url.replace("/computeMetadata/v1/instance/attributes/", "")];
  if (q.headers["metadata-flavor"] !== "Google" || x === undefined) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": "application/text" }).end(x);
});
await new Promise((ya) => server.listen(8181, "127.0.0.1", ya));
const MD = "http://127.0.0.1:8181/computeMetadata/v1";
const salinan = () => {
  const folder = mkdtempSync(join(tmpdir(), "wt-kode-"));
  for (const x of ["shared", "connector/src", "connector/deploy", "connector/package.json", "connector/package-lock.json"]) cpSync(join(AKAR, x), join(folder, x), { recursive: true });
  return folder;
};

const lingkungan = join(mkdtempSync(join(tmpdir(), "wt-env-")), "tambahan.env");
writeFileSync(lingkungan, `MD=${MD}\nTUNGGU_SIAP=45\nFIRESTORE_EMULATOR_HOST=${FIRESTORE.replace("http://", "")}\nFIREBASE_AUTH_EMULATOR_HOST=${AUTH.replace("http://", "")}\nKURIR_PROYEK=${PROYEK}\n`);
sudo("install", "-D", "-m", "0644", lingkungan, "/etc/wa-tracking-iw/tambahan.env");
await kosongkan();
await tulisDok("wtToko", "ARIFIN", { nama: "Arifin", urut: 1, aktif: true });
await tulisDok("wtToko", "TJ", { nama: "Tunas Jaya", urut: 2, aktif: true });
await tulisDok("wtPengguna", "uji-admin", { nama: "Admin Uji", username: "admin.uji", peran: "admin", toko: "ALL", aktif: true, gantiPassword: false });

async function suruh(koleksi, jenis, isi) {
  const id = `uji-${jenis}-${Date.now()}`;
  await tulisDok(koleksi, id, { jenis, status: "baru", ...isi });
  const hasil = await sampai(async () => { const x = await bacaDok(koleksi, id); return ["selesai", "gagal"].includes(x?.status) && x; }, `perintah ${jenis} dijawab`);
  assert.equal(hasil.status, "selesai", hasil.galat);
}
const perintah = (jenis, toko) => suruh("wtPerintah", jenis, { toko, uid: "uji-admin", nama: "Admin Uji", at: new Date() });
const perintahKurir = (jenis) => suruh("st_kurir_perintah", jenis, { perangkat: "Uji Kurir", dibuat: Date.now() });
/** Kurir versi itu sudah menyala dan melapor ke database. */
const kurirMelapor = (versi) => sampai(async () => { const x = await bacaDok("st_kurir", "status"); return x?.mesin && x.versi.endsWith(`+${versi}`) && x; }, "kurir melapor");

try {
  /* ---------- pasang dari nol ---------- */
  const asli = bungkus();
  pakaiKode(asli);
  const awal = Date.now();
  assert.equal(await sudoSambilMelayani("env", `MD=${MD}`, "TUNGGU_SIAP=90", "bash", join(AKAR, "connector/deploy/mesin.sh")), 0, "skrip mesin gagal");
  assert.equal(isi(`${RUMAH}/terpasang`), asli.versi);
  const hub = await bacaDok("wtPerangkat", "_penghubung");
  assert.ok(hub.versi.endsWith(`+${asli.versi}`), hub.versi);
  lulus(`Mesin kosong jadi penghubung yang menyala dan melapor dalam ${Math.round((Date.now() - awal) / 1000)} detik`);

  /* ---------- pengaman ---------- */
  assert.equal(sudo("ps", "-o", "user=", "-p", String(pid())), "wa-iw");
  assert.equal(sudo("stat", "-c", "%a %U", DATA), "700 wa-iw");
  assert.notEqual(cobaSudo("-u", "wa-iw", "touch", `${RUMAH}/sekarang/connector/src/coba.mjs`).status, 0);
  assert.ok(!membukaPort(pid()), "penghubung tidak membuka port");
  lulus("Jalan sebagai pengguna tanpa hak, tidak bisa mengubah kodenya sendiri, tidak membuka port");

  /* ---------- server WhatsApp yang asli ---------- */
  await perintah("taut-qr", "ARIFIN");
  const { qr } = await sampai(async () => { const x = await bacaDok("wtTaut", "ARIFIN"); return x?.qr && x; }, "QR dari server WhatsApp", 90);
  assert.ok(qr.length > 100 && qr.split(",").length >= 4, "bentuk QR-nya tidak dikenal");
  assert.equal((await bacaDok("wtPerangkat", "ARIFIN")).status, "tunggu-qr");
  await perintah("batal-taut", "ARIFIN");
  await sampai(async () => !(await bacaDok("wtTaut", "ARIFIN")), "QR dihapus");
  await tunggu(2000);
  const { status, galat } = await bacaDok("wtPerangkat", "ARIFIN");
  assert.deepEqual([status, galat], ["belum", ""], "membatalkan bukan kegagalan");
  assert.notEqual(cobaSudo("test", "-e", `${DATA}/sesi-ARIFIN.db`).status, 0);
  lulus("Server WhatsApp yang asli mengirim QR, lalu dibatalkan dan tidak meninggalkan apa pun");
  const memori = memoriMB(pid());
  console.log(`    memori terpakai ${memori} MB`);
  assert.ok(memori < 400, "memori terlalu besar untuk mesin 1 GB");

  /* ---------- kurir titipan ---------- */
  assert.equal((await kurirMelapor(asli.versi)).status, "belum");
  assert.equal(sudo("ps", "-o", "user=", "-p", String(pid(KURIR))), KURIR);
  assert.equal(sudo("stat", "-c", "%a %U", DATA_KURIR), `700 ${KURIR}`);
  assert.notEqual(cobaSudo("-u", KURIR, "ls", DATA).status, 0, "tautan WhatsApp toko tidak bisa dibuka kurir");
  assert.notEqual(cobaSudo("-u", "wa-iw", "ls", DATA_KURIR).status, 0);
  assert.ok(!membukaPort(pid(KURIR)), "kurir tidak membuka port");
  assert.equal(sudo("systemctl", "show", "-p", "MemoryMax", "--value", KURIR), String(320 * 1024 * 1024));
  await perintahKurir("taut-qr");
  const taut = await sampai(async () => { const x = await bacaDok("st_kurir", "taut"); return x?.qr && x; }, "QR untuk kurir dari server WhatsApp", 90);
  assert.ok(taut.qr.length > 100 && taut.qr.split(",").length >= 4, "bentuk QR kurir tidak dikenal");
  const memoriKurir = memoriMB(pid(KURIR));
  await perintahKurir("batal-taut");
  await sampai(async () => !(await bacaDok("st_kurir", "taut")) && (await bacaDok("st_kurir", "status")).status === "belum", "QR kurir dihapus");
  console.log(`    memori kurir ${memoriKurir} MB`);
  assert.ok(memoriKurir < 240, "memori kurir terlalu besar untuk mesin 1 GB");
  const [toko, kurir] = [pid(), pid(KURIR)];
  sudo("systemctl", "kill", "-s", "KILL", KURIR);
  await sampai(() => { const p = pid(KURIR); return p && p !== kurir; }, "kurir menyala lagi sendiri", 90);
  assert.equal(pid(), toko, "kurir yang mati tidak menyentuh penghubung toko");
  lulus("Kurir titipan jalan sebagai layanan terpisah, mendapat QR dari server WhatsApp yang asli, dan matinya tidak menyentuh penghubung toko");

  /* ---------- mati mendadak dan dinyalakan ulang ---------- */
  const lama = pid();
  sudo("systemctl", "kill", "-s", "KILL", LAYANAN);
  await sampai(() => { const p = pid(); return p && p !== lama && siap(); }, "menyala lagi sendiri");
  assert.ok((await bacaDok("wtPerangkat", "_penghubung")).at > Date.now() - 60e3);
  const m1 = (await bacaDok("wtPerangkat", "_penghubung")).mulai;
  const mulaiHenti = Date.now();
  sudo("systemctl", "stop", LAYANAN);
  assert.ok(Date.now() - mulaiHenti < 30e3 && !siap());
  assert.equal((await bacaDok("wtPerangkat", "_penghubung")).mesin, "", "giliran dilepas");
  assert.equal(cobaSudo("test", "-e", `${DATA}/nyala.json`).status, 1, "dimatikan dengan sengaja tidak dihitung rusak");
  sudo("systemctl", "start", LAYANAN);
  await sampai(siap, "menyala setelah dimatikan");
  assert.ok((await bacaDok("wtPerangkat", "_penghubung")).mulai > m1);
  lulus("Mati mendadak menyala lagi sendiri, dimatikan dengan sengaja berhenti rapi");

  /* ---------- versi baru, lalu versi yang rusak ---------- */
  const baru = salinan();
  appendFileSync(join(baru, "connector/src/galat.mjs"), "\n// versi uji\n");
  const versiBaru = bungkus(baru);
  assert.notEqual(versiBaru.versi, asli.versi);
  pakaiKode(versiBaru);
  assert.equal(await periksaVersi(), 0, "versi baru gagal dipasang");
  assert.equal(isi(`${RUMAH}/terpasang`), versiBaru.versi);
  assert.ok(siap() && (await bacaDok("wtPerangkat", "_penghubung")).versi.endsWith(`+${versiBaru.versi}`));
  await kurirMelapor(versiBaru.versi);
  lulus("Versi baru terpasang sendiri lewat pemeriksa versi, juga untuk kurir");

  const kurirRusak = salinan();
  writeFileSync(join(kurirRusak, "connector/src/kurir/index.mjs"), 'throw new Error("kurir sengaja rusak");\n');
  const versiKurirRusak = bungkus(kurirRusak);
  pakaiKode(versiKurirRusak);
  assert.equal(await periksaVersi(), 0, "kurir yang rusak tidak boleh menggagalkan pemasangan");
  assert.equal(isi(`${RUMAH}/terpasang`), versiKurirRusak.versi);
  assert.ok(siap() && (await bacaDok("wtPerangkat", "_penghubung")).versi.endsWith(`+${versiKurirRusak.versi}`));
  await sampai(() => pid(KURIR) === 0, "kurir yang rusak berhenti");
  assert.equal(await periksaVersi(), 0);
  assert.ok(siap(), "penghubung toko tetap menyala");
  lulus("Kurir yang rusak tidak mengganggu penghubung toko");

  const rusak = salinan();
  writeFileSync(join(rusak, "connector/src/index.mjs"), 'throw new Error("sengaja rusak");\n');
  const versiRusak = bungkus(rusak);
  pakaiKode(versiRusak);
  assert.notEqual(await periksaVersi(), 0);
  assert.equal(isi(`${RUMAH}/gagal`), versiRusak.versi);
  assert.equal(sudo("readlink", `${RUMAH}/sekarang`), `rilis/${versiKurirRusak.versi}`);
  await sampai(siap, "versi lama menyala lagi");
  const p = pid();
  assert.equal(await periksaVersi(), 0);
  assert.equal(pid(), p, "versi yang rusak tidak dicoba terus-menerus");
  lulus("Versi yang rusak tidak dipakai: penghubung kembali ke versi sebelumnya sendiri");
  for (const x of [LAYANAN, KURIR]) assert.equal(sudo("systemctl", "is-enabled", x), "enabled");
  assert.equal(sudo("systemctl", "is-active", "wa-iw-perbarui.timer"), "active");
  lulus("Menyala sendiri setiap mesin dinyalakan, dan versi baru diperiksa setiap 2 menit");
  console.log(`\nSemua ${n} pemeriksaan mesin lulus.`);
} catch (e) {
  // Hanya berisi data uji. Nomor sudah disamarkan oleh penghubungnya sendiri.
  console.log(cobaSudo("journalctl", "-u", LAYANAN, "-u", KURIR, "-u", "wa-iw-perbarui", "--no-pager", "-o", "cat", "-n", "80").stdout);
  throw e;
} finally {
  server.close();
  cobaSudo("systemctl", "stop", "wa-iw-perbarui.timer", LAYANAN, KURIR);
}
