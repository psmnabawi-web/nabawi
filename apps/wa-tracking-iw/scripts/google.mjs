// Bicara dengan Google Cloud memakai token firebase-tools. Dipakai skrip pemasangan aplikasi dan skrip mesin penghubung.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const AKAR = join(dirname(fileURLToPath(import.meta.url)), "..");
export const NAMA_PROYEK = "WA Tracking Inti Warna";
export const KANDIDAT = (process.env.PROYEK || "wa-tracking-iw,wa-tracking-inti-warna,iw-wa-tracking").split(",").map((x) => x.trim()).filter(Boolean);
// Hanya project milik aplikasi ini. Project aplikasi lain di akun yang sama tidak boleh tersentuh karena salah ketik.
const MILIK_IW = /^(wa-tracking-iw|wa-tracking-inti-warna|iw-wa-tracking)[a-z0-9-]*$/;

export class Henti extends Error {}
export const jeda = (ms) => new Promise((r) => setTimeout(r, ms));
export const catat = (t) => console.log(`- ${t}`);
/** Memuat pustaka firebase-tools dari folder ALAT, atau dari folder aplikasi ini. */
export const butuh = createRequire(join(process.env.ALAT || AKAR, "x.js"));

for (const id of KANDIDAT) if (!MILIK_IW.test(id)) throw new Henti(`Nama project ${id} bukan untuk aplikasi ini. Awali dengan wa-tracking-iw.`);

/** Hasilnya api(metode, url, isi, { proyek }) → { ok, status, j, pesan }. proyek = project yang menanggung kuota permintaannya. */
export function buatApi(token = process.env.FIREBASE_TOKEN) {
  if (!token) throw new Henti("FIREBASE_TOKEN kosong. Buat dengan: npx firebase-tools@16 login:ci");
  const { getAccessToken } = butuh("firebase-tools/lib/auth");
  const { CLOUD_PLATFORM } = butuh("firebase-tools/lib/scopes");
  return async function api(metode, url, isi, { proyek = "" } = {}) {
    for (let ke = 1; ; ke++) {
      const { access_token } = await getAccessToken(token, [CLOUD_PLATFORM]);
      const headers = { authorization: `Bearer ${access_token}`, "content-type": "application/json", ...(proyek ? { "x-goog-user-project": proyek } : {}) };
      const r = await fetch(url, { method: metode, headers, body: isi ? JSON.stringify(isi) : undefined });
      if (r.status >= 500 && metode !== "POST" && ke < 4) {
        await jeda(ke * 5000); // gangguan sesaat di sisi Google. POST tidak diulang supaya tidak membuat sesuatu dua kali
        continue;
      }
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, j, pesan: j?.error?.message || `HTTP ${r.status}` };
    }
  };
}

/** Project milik aplikasi ini yang sudah ada, atau "". */
export async function cariProyek(api) {
  for (const id of KANDIDAT) {
    const { ok, j } = await api("GET", `https://cloudresourcemanager.googleapis.com/v1/projects/${id}`);
    if (ok && j.lifecycleState === "ACTIVE" && j.name === NAMA_PROYEK) return id;
  }
  return "";
}

/** Menunggu pekerjaan panjang di Google selesai. */
export async function tunggu(api, dasar, op, label) {
  for (let i = 0; i < 80 && op && !op.done; i++) {
    await jeda(3000);
    op = (await api("GET", `${dasar}/${op.name}`)).j;
  }
  if (!op?.done) throw new Henti(`${label}: belum selesai setelah 4 menit. Jalankan lagi.`);
  if (op.error) throw new Henti(`${label}: ${op.error.message}`);
  return op;
}
/** Menyalakan layanan Google di satu project. Yang sudah menyala tidak apa-apa. */
export async function nyalakanLayanan(api, proyek, daftar) {
  const dasar = "https://serviceusage.googleapis.com/v1";
  const r = await api("POST", `${dasar}/projects/${proyek}/services:batchEnable`, { serviceIds: daftar });
  if (!r.ok) throw new Henti(`Layanan Google tidak bisa dinyalakan: ${r.pesan}`);
  if (!r.j.done) await tunggu(api, dasar, r.j, "Menyalakan layanan Google");
}
