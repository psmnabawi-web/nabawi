// Mencari aplikasi yang menitip kiriman: project Google yang pemiliknya memberi izin database ke akun mesin ini.
// Memberi izin sama dengan menyalakan kurir, mencabutnya sama dengan mematikannya. Nama projectnya tidak ditulis di repo ini, hanya sidiknya,
// jadi project lain yang memberi izin sembarangan tidak dilayani.
import { createHash } from "node:crypto";

const SIDIK = new Set(["5b8b56f8d1cc31367af238e541d89e485014b9adfa7d562a99331147de887f6c"]); // sha256 nama project
const AKUN = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";
const DAFTAR = "https://cloudresourcemanager.googleapis.com/v1/projects?pageSize=200";

/** Nama demo-… hanya ada di emulator uji. */
export const dikenal = (proyek) => SIDIK.has(createHash("sha256").update(String(proyek)).digest("hex")) || (!!process.env.FIRESTORE_EMULATOR_HOST && /^demo-[a-z0-9-]+$/.test(proyek));

/** Nama project penitip, atau "" bila belum ada yang memberi izin. Melempar galat bila Google tidak bisa ditanya. */
export async function cariPenitip({ ambil = fetch } = {}) {
  const tanya = async (url, headers, apa) => {
    const r = await ambil(url, { headers, signal: AbortSignal.timeout(20e3) });
    if (!r.ok) throw new Error(`${apa} tidak terbaca, kode ${r.status}`);
    return r.json();
  };
  const { access_token } = await tanya(AKUN, { "Metadata-Flavor": "Google" }, "akun mesin");
  for (let halaman = ""; ; ) {
    const j = await tanya(`${DAFTAR}${halaman && `&pageToken=${encodeURIComponent(halaman)}`}`, { authorization: `Bearer ${access_token}` }, "daftar project");
    const ada = (j.projects || []).find((p) => p.lifecycleState === "ACTIVE" && dikenal(p.projectId));
    if (ada) return ada.projectId;
    if (!j.nextPageToken) return "";
    halaman = j.nextPageToken;
  }
}
