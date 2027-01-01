// Menandai chat "Tidak perlu dibalas lagi" atas permintaan pemilik, tanpa membuka aplikasi. Sama dengan tombol di rincian chat.
//   FIREBASE_TOKEN=... node atur/tandai-luar.mjs
// Permintaannya ada di atur/tandai-luar.json. Selama "terapkan" masih false, skrip ini hanya melihat dan melapor.
//
// Repo dan log-nya publik, jadi chat tidak ditunjuk dengan nama atau nomor: yang ditulis kode toko dan jam chat itu mulai menunggu,
// seperti yang tampil di Beranda. Yang dicetak hanya hasilnya. Chat hanya ditandai bila tepat satu yang cocok.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Henti, buatApi, cariProyek, catat } from "../scripts/google.mjs";
import { LUAR } from "../shared/defaults.mjs";
import { dariWib, ditanganiLuar } from "../shared/engine.mjs";

const MENIT = 60e3;
const MAKS_UMUR = 48 * 3600e3; // sesudah 48 jam chat tidak lagi dihitung menunggu, jadi tidak perlu ditandai
const MAKS_TANDA = 20;

/** Jam mulai menunggu yang diminta (WIB, sampai menit) sebagai milidetik, atau null bila tidak terbaca. */
export function jamMinta(teks) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(teks || "");
  return m ? dariWib(m[1], m[2]) : null;
}

/**
 * Mencari chat yang ditunjuk satu baris permintaan.
 * sesi: [{ id, toko, menunggu, menungguSejak, akhir, luar, luarAt }]. minta: { toko, menungguSejak: "YYYY-MM-DDTHH:MM" (WIB), alasan }.
 * Hasil: { sesi } bila tepat satu chat menunggu yang cocok, { sudah: true } bila chat itu sudah ditandai, atau { tolak: alasannya }.
 */
export function cariChat(sesi, minta, now) {
  if (!Object.hasOwn(LUAR, minta?.alasan || "")) return { tolak: "alasannya tidak dikenal" };
  const dari = jamMinta(minta.menungguSejak);
  if (dari === null || !minta.toko) return { tolak: "toko atau jamnya tidak terbaca" };
  if (!(now >= dari && now - dari < MAKS_UMUR)) return { tolak: "jamnya di luar 48 jam terakhir" };
  const cocok = sesi.filter((s) => s.toko === minta.toko && s.menunggu === true && s.menungguSejak >= dari && s.menungguSejak < dari + MENIT);
  if (cocok.length !== 1) return { tolak: cocok.length ? "lebih dari satu chat yang cocok" : "tidak ada chat menunggu yang cocok" };
  return ditanganiLuar(cocok[0]) ? { sudah: true } : { sesi: cocok[0] };
}

/* ---------- Firestore lewat REST ---------- */
const biasa = (v) => {
  if (v?.mapValue) return bacaIsi(v.mapValue.fields);
  if (v?.arrayValue) return (v.arrayValue.values || []).map(biasa);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return Date.parse(v.timestampValue) || 0;
  return v.stringValue ?? Number(v.integerValue ?? v.doubleValue ?? 0);
};
const bacaIsi = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, biasa(v)]));
const teks = (v) => ({ stringValue: String(v) });

async function jalan() {
  const minta = JSON.parse(readFileSync(new URL("./tandai-luar.json", import.meta.url), "utf8"));
  const daftar = Array.isArray(minta.tanda) ? minta.tanda : [];
  if (!daftar.length) return catat("Tidak ada chat yang diminta ditandai.");
  if (daftar.length > MAKS_TANDA) throw new Henti("Terlalu banyak chat dalam satu permintaan.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(minta.berlakuSampai || "") || new Date().toISOString().slice(0, 10) > minta.berlakuSampai) return catat("Permintaan tanda ini sudah lewat masanya. Tidak ada yang diubah.");
  const api = buatApi();
  const proyek = await cariProyek(api);
  if (!proyek) throw new Henti("Project WA Tracking Inti Warna belum ada.");
  const dasar = `projects/${proyek}/databases/(default)/documents`;
  const alamat = `https://firestore.googleapis.com/v1/${dasar}`;
  const now = Date.now();
  const jam = daftar.map((t) => jamMinta(t?.menungguSejak)).filter((t) => t !== null);
  if (!jam.length) throw new Henti("Jam di permintaan tidak terbaca.");
  const kolom = ["toko", "menunggu", "menungguSejak", "akhir", "luar", "luarAt", "nama", "namaWa"];
  const batas = (op, nilai) => ({ fieldFilter: { field: { fieldPath: "menungguSejak" }, op, value: { integerValue: String(nilai) } } });
  const r = await api("POST", `${alamat}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: "wtSesi" }],
      where: { compositeFilter: { op: "AND", filters: [batas("GREATER_THAN_OR_EQUAL", Math.min(...jam)), batas("LESS_THAN", Math.max(...jam) + MENIT)] } },
      select: { fields: kolom.map((fieldPath) => ({ fieldPath })) },
    },
  });
  if (!r.ok || !Array.isArray(r.j)) throw new Henti("Daftar chat tidak terbaca.");
  const sesi = r.j.filter((x) => x.document).map((x) => ({ ...bacaIsi(x.document.fields), id: x.document.name.split("/").pop(), diubah: x.document.updateTime }));

  const writes = [];
  const terpilih = new Set();
  daftar.forEach((t, i) => {
    const h = cariChat(sesi, t, now);
    const s = h.sesi;
    if (h.tolak) return catat(`Chat ke-${i + 1}: tidak ditandai, ${h.tolak}`);
    if (h.sudah || terpilih.has(s.id)) return catat(`Chat ke-${i + 1}: sudah ditandai tidak perlu dibalas lagi`);
    terpilih.add(s.id);
    catat(`Chat ke-${i + 1}: tepat satu chat menunggu yang cocok${minta.terapkan === true ? ", ditandai" : ""}`);
    writes.push(
      {
        update: { name: `${dasar}/wtSesi/${s.id}`, fields: { luar: teks(t.alasan), luarOleh: teks(minta.oleh || "pemilik aplikasi"), luarUid: teks("") } },
        updateMask: { fieldPaths: ["luar", "luarOleh", "luarUid"] },
        updateTransforms: [{ fieldPath: "luarAt", setToServerValue: "REQUEST_TIME" }],
        currentDocument: { updateTime: s.diubah }, // bila chatnya berubah di saat yang sama (ada pesan baru), tidak ada yang tertimpa
      },
      {
        // Sama dengan catatan yang ditulis aplikasi saat tombolnya ditekan. Nama customer hanya masuk ke database aplikasi, tidak dicetak.
        update: { name: `${dasar}/wtAudit/atur${randomBytes(8).toString("hex")}`, fields: { uid: teks(""), nama: teks(minta.oleh || "pemilik aplikasi"), peran: teks("admin"), aksi: teks("Tandai tidak perlu dibalas"), toko: teks(s.toko), ringkas: teks(`${s.nama || s.namaWa || "Tanpa nama"}: ${LUAR[t.alasan]}`.slice(0, 300)) } },
        updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }],
        currentDocument: { exists: false },
      },
    );
  });
  if (!writes.length) return catat("Tidak ada chat yang perlu ditandai.");
  if (minta.terapkan !== true) return catat("Belum diterapkan: ini baru pemeriksaan.");
  const c = await api("POST", `${alamat}:commit`, { writes });
  if (!c.ok) throw new Henti(`Tanda tidak tersimpan (HTTP ${c.status}). Jalankan lagi.`);
  catat("Tersimpan, dan tercatat di riwayat aktivitas aplikasi.");
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  jalan().catch((e) => {
    console.log(e instanceof Henti ? `- BERHENTI: ${e.message}` : "- BERHENTI: skrip berhenti karena galat yang tidak dikenal."); // isi galat tidak dicetak
    process.exit(1);
  });
}
