// Memasang WA Tracking Inti Warna ke Firebase: project sendiri, login, database, aturan akses, dan hosting.
// Aman dijalankan berulang kali. Yang sudah ada dipakai lagi, data chat dan akun tidak disentuh.
//
//   npm --prefix web ci && npm --prefix web run build && npm --prefix web run build:contoh
//   FIREBASE_TOKEN=... node scripts/pasang-firebase.mjs        (token dari: npx firebase-tools@16 login:ci)
//
// Pilihan lewat environment:
//   PROYEK   daftar nama project yang dicoba berurutan, dipisah koma. Yang pertama tersedia dipakai.
//   LOKASI   lokasi database, bawaan asia-southeast2 (Jakarta). Tidak bisa diganti setelah database dibuat.
//   ALAT     folder yang berisi node_modules/firebase-tools, bawaan folder ini.
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AKAR, Henti, KANDIDAT, NAMA_PROYEK, buatApi, butuh, cariProyek, catat, jeda, nyalakanLayanan, tunggu } from "./google.mjs";

const NAMA_WEB = "WA Tracking IW";
const LOKASI = process.env.LOKASI || "asia-southeast2";
const TOKEN = process.env.FIREBASE_TOKEN;
const api = buatApi(TOKEN);
const CLI = butuh.resolve("firebase-tools/lib/bin/firebase.js");
/** Jalankan firebase-tools. Dengan json: true hasilnya dibaca, tidak ditampilkan. */
function fb(argumen, { json = false } = {}) {
  const semua = [CLI, ...argumen, "--non-interactive", ...(json ? ["--json"] : [])];
  try {
    const keluar = execFileSync(process.execPath, semua, { cwd: AKAR, env: { ...process.env, FIREBASE_TOKEN: TOKEN }, encoding: "utf8", stdio: ["ignore", json ? "pipe" : "inherit", json ? "pipe" : "inherit"], maxBuffer: 32e6 });
    return json ? JSON.parse(keluar).result : null;
  } catch (e) {
    let pesan = e.message;
    if (json)
      try {
        pesan = JSON.parse(e.stdout).error || pesan;
      } catch {
        /* keluaran bukan JSON */
      }
    throw Object.assign(new Henti(`firebase ${argumen[0]}: ${String(pesan).split("\n")[0]}`), { asli: String(pesan) });
  }
}

/** Memasang boleh diulang tanpa akibat, dan Google kadang menjawab 503 sesaat. Jadi dicoba sampai 4 kali. */
async function pasang(bagian, argumen = [], pilihan = {}) {
  for (let ke = 1; ; ke++) {
    try {
      return fb(["deploy", "--only", bagian, ...argumen, "--project", P], pilihan);
    } catch (e) {
      if (ke === 4) throw e;
      catat(`Memasang ${bagian} belum berhasil, dicoba lagi dalam ${ke * 20} detik (percobaan ${ke + 1} dari 4)`);
      await jeda(ke * 20000);
    }
  }
}

/* ---------- 1. project khusus Inti Warna ---------- */
async function pilihProyek() {
  const ada = await cariProyek(api);
  if (ada) {
    catat(`Project ${ada} sudah ada, dipakai lagi`);
    return ada;
  }
  for (const id of KANDIDAT) {
    try {
      fb(["projects:create", id, "--display-name", NAMA_PROYEK], { json: true });
      catat(`Project ${id} dibuat`);
      return id;
    } catch (e) {
      // Project Google bisa sudah jadi walaupun langkah Firebase-nya gagal. Periksa dulu sebelum mencoba nama lain.
      const cek = await api("GET", `https://cloudresourcemanager.googleapis.com/v1/projects/${id}`);
      if (cek.ok && cek.j.name === NAMA_PROYEK) {
        catat(`Project ${id} dibuat, Firebase dinyalakan di langkah berikutnya`);
        return id;
      }
      if (!/already a project|already exists|not available/i.test(e.asli || "")) throw new Henti(`Project tidak bisa dibuat. Jawaban Google: ${e.asli || e.message}`);
      catat(`Nama ${id} sudah dipakai orang lain, coba nama berikutnya`);
    }
  }
  throw new Henti("Semua nama project sudah dipakai orang lain. Isi PROYEK dengan nama baru.");
}
const P = await pilihProyek();

if (!(await api("GET", `https://firebase.googleapis.com/v1beta1/projects/${P}`)).ok) {
  fb(["projects:addfirebase", P], { json: true });
  catat("Firebase dinyalakan di project ini");
}

/* ---------- 2. layanan yang dipakai ---------- */
await nyalakanLayanan(api, P, ["firestore.googleapis.com", "firebaserules.googleapis.com", "identitytoolkit.googleapis.com", "firebasehosting.googleapis.com"]);
catat("Layanan database, aturan akses, login, dan hosting menyala");

/* ---------- 3. aplikasi web dan konfigurasinya ---------- */
const web = (fb(["apps:list", "WEB", "--project", P], { json: true }) || []).find((x) => x.displayName === NAMA_WEB) || fb(["apps:create", "WEB", NAMA_WEB, "--project", P], { json: true });
const sdk = fb(["apps:sdkconfig", "WEB", web.appId, "--project", P], { json: true });
const cfg = sdk.sdkConfig || JSON.parse(String(sdk.fileContents).match(/\{[\s\S]*\}/)[0]);
if (!cfg.apiKey || cfg.projectId !== P) throw new Henti("Konfigurasi web tidak terbaca.");
catat("Aplikasi web terdaftar");

/* ---------- 4. login username dan kata sandi ---------- */
await pasang("auth", [], { json: true });
catat("Login dengan kata sandi menyala");

/* ---------- 5. database ---------- */
{
  const dasar = "https://firestore.googleapis.com/v1";
  let db = await api("GET", `${dasar}/projects/${P}/databases/(default)`);
  for (let i = 0; i < 8 && db.status === 403; i++) {
    await jeda(10000); // layanan yang baru menyala butuh waktu
    db = await api("GET", `${dasar}/projects/${P}/databases/(default)`);
  }
  if (db.ok) catat(`Database sudah ada di ${db.j.locationId}`);
  else if (db.status === 404) {
    const r = await api("POST", `${dasar}/projects/${P}/databases?databaseId=(default)`, { type: "FIRESTORE_NATIVE", locationId: LOKASI });
    if (!r.ok) throw new Henti(`Database tidak bisa dibuat: ${r.pesan}`);
    await tunggu(api, dasar, r.j, "Membuat database");
    catat(`Database dibuat di ${LOKASI}`);
  } else throw new Henti(`Database tidak bisa diperiksa: ${db.pesan}`);
}
await pasang("firestore");
catat("Aturan akses dan indeks database terpasang");

/* ---------- 6. tautan admin pertama ---------- */
{
  const { hash } = JSON.parse(readFileSync(join(AKAR, "firebase/admin-pertama.json"), "utf8"));
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Henti("firebase/admin-pertama.json tidak berisi hash yang benar.");
  const url = `https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents/wtAwal/admin`;
  const ada = await api("GET", url);
  if (ada.ok && ada.j.fields?.dipakai?.booleanValue) catat("Admin pertama sudah pernah dibuat, tautannya tidak diubah");
  else if (ada.ok && ada.j.fields?.hash?.stringValue === hash) catat("Tautan admin pertama sudah siap");
  else if (ada.ok || ada.status === 404) {
    const r = await api("PATCH", url, { fields: { hash: { stringValue: hash }, dipakai: { booleanValue: false } } });
    if (!r.ok) throw new Henti(`Tautan admin pertama tidak bisa disiapkan: ${r.pesan}`);
    catat("Tautan admin pertama siap dipakai satu kali");
  } else throw new Henti(`Tautan admin pertama tidak bisa diperiksa: ${ada.pesan}`);
}

/* ---------- 7. hosting ---------- */
const DIST = join(AKAR, "web/dist");
if (!existsSync(join(DIST, "index.html"))) throw new Henti("web/dist belum ada. Jalankan npm --prefix web run build dulu.");
writeFileSync(join(DIST, "konfigurasi.json"), JSON.stringify({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId }));
if (existsSync(join(AKAR, "web/dist-contoh/index.html"))) {
  rmSync(join(DIST, "contoh"), { recursive: true, force: true });
  cpSync(join(AKAR, "web/dist-contoh"), join(DIST, "contoh"), { recursive: true });
}
const situs = (fb(["hosting:sites:list", "--project", P], { json: true })?.sites || []).map((x) => x.name.split("/").pop());
let SITUS = situs.find((x) => x === P) || situs[0];
if (!SITUS) {
  fb(["hosting:sites:create", P, "--project", P], { json: true });
  SITUS = P;
}
const atur = JSON.parse(readFileSync(join(AKAR, "firebase.json"), "utf8"));
writeFileSync(join(AKAR, "firebase.ci.json"), JSON.stringify({ hosting: { site: SITUS, ...atur.hosting } }));
await pasang("hosting", ["--config", "firebase.ci.json"]);
rmSync(join(AKAR, "firebase.ci.json"), { force: true });

const alamat = `https://${SITUS}.web.app`;
catat(`Terpasang di ${alamat}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `proyek=${P}\nalamat=${alamat}\n`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### WA Tracking Inti Warna terpasang\n\n- Aplikasi: ${alamat}\n- Data contoh: ${alamat}/contoh/\n- Project Firebase: ${P}\n`);
