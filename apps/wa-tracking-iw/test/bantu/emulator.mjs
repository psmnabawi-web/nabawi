// Alat bantu uji: bicara dengan emulator Firebase di komputer ini. Tidak pernah menyentuh database asli.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

export const PROYEK = "demo-wa-iw";
export const AUTH = "http://127.0.0.1:9099";
export const FIRESTORE = "http://127.0.0.1:8080";
const DASAR = `${FIRESTORE}/v1/projects/${PROYEK}/databases/(default)/documents`;
const H = { authorization: "Bearer owner", "content-type": "application/json" };

/* ---------- Firestore lewat REST, tanpa aturan akses ---------- */
export function kemas(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(kemas) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, kemas(x)])) } };
}
export function buka(v) {
  if ("integerValue" in v) return Number(v.integerValue);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, buka(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(buka);
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  return Object.values(v)[0];
}
const minta = async (metode, url, isi) => {
  const r = await fetch(url, { method: metode, headers: H, body: isi ? JSON.stringify(isi) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok && r.status !== 404) throw new Error(`${metode} ${url}: ${r.status} ${JSON.stringify(j)?.slice(0, 300)}`);
  return r.ok ? j : null;
};
const satu = (d) => ({ id: d.name.split("/").pop(), ...buka({ mapValue: { fields: d.fields } }) });
export const tulisDok = (kol, id, data) => minta("PATCH", `${DASAR}/${kol}/${encodeURIComponent(id)}`, { fields: kemas(data).mapValue.fields });
export const bacaDok = async (kol, id) => { const d = await minta("GET", `${DASAR}/${kol}/${encodeURIComponent(id)}`); return d ? satu(d) : null; };
export const hapusDok = (kol, id) => minta("DELETE", `${DASAR}/${kol}/${encodeURIComponent(id)}`);
export async function bacaKoleksi(kol) {
  const j = await minta("POST", `${DASAR}:runQuery`, { structuredQuery: { from: [{ collectionId: kol }] } });
  return j.filter((x) => x.document).map((x) => satu(x.document));
}
export async function tulisBanyak(kol, daftar) {
  for (let i = 0; i < daftar.length; i += 400)
    await minta("POST", `${DASAR}:commit`, { writes: daftar.slice(i, i + 400).map(([id, data]) => ({ update: { name: `projects/${PROYEK}/databases/(default)/documents/${kol}/${id}`, fields: kemas(data).mapValue.fields } })) });
}
export async function kosongkan() {
  await minta("DELETE", `${FIRESTORE}/emulator/v1/projects/${PROYEK}/databases/(default)/documents`);
  await minta("DELETE", `${AUTH}/emulator/v1/projects/${PROYEK}/accounts`);
}
export const akunAuth = async () => (await minta("POST", `${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROYEK}/accounts:query`, { returnUserInfo: true })).userInfo || [];

/* ---------- server statis dengan header yang sama seperti Firebase Hosting ---------- */
const JENIS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json" };
export async function sajikan(folder, port, { tambahan = {} } = {}) {
  const cfg = JSON.parse(await readFile(new URL("../../firebase.json", import.meta.url), "utf8")).hosting;
  const umum = Object.fromEntries(cfg.headers.find((x) => x.source === "**").headers.map((x) => [x.key.toLowerCase(), x.value]));
  umum["content-security-policy"] = umum["content-security-policy"].replace("connect-src 'self'", `connect-src 'self' ${AUTH} ${FIRESTORE}`);
  const s = createServer(async (q, r) => {
    let p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    if (p.endsWith("/")) p += "index.html";
    if (tambahan[p]) return r.writeHead(200, { ...umum, "content-type": "application/json" }).end(JSON.stringify(tambahan[p]));
    try {
      const b = await readFile(join(folder, p));
      r.writeHead(200, { ...umum, "content-type": JENIS[extname(p)] || "application/octet-stream" }).end(b);
    } catch {
      r.writeHead(404, umum).end("tidak ada");
    }
  });
  await new Promise((ya) => s.listen(port, "127.0.0.1", ya));
  return s;
}
