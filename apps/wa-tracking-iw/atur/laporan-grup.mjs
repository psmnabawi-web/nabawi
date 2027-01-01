// Mengubah pengaturan laporan grup atas permintaan pemilik, tanpa membuka aplikasi: jam kirim, rekap pagi dengan grafik, dan grup tambahan untuk rekap semua toko.
//   FIREBASE_TOKEN=... node atur/laporan-grup.mjs
// Permintaannya ada di atur/laporan-grup.json. Selama "terapkan" masih false, skrip ini hanya melihat dan melapor.
//
// Repo dan log-nya publik, jadi nama grup tidak ditulis di mana pun: yang disimpan sidik jari (sha256) namanya,
// dan yang dicetak hanya jumlah dan hasil. Grup hanya ditambahkan bila tepat satu grup yang cocok.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Henti, buatApi, cariProyek, catat } from "../scripts/google.mjs";
import { LAPORAN_AWAL, MAKS_GRUP_REKAP, POLA } from "../shared/defaults.mjs";
import { daftarJam, grupRekap } from "../shared/laporan.mjs";
import { dariWib, wib } from "../shared/engine.mjs";

const VERSI_PENGHUBUNG = [1, 3, 0]; // sebelum versi ini penghubung hanya mengirim rekap ke satu grup, dan isinya masih cara lama
const VERSI_PAGI = [1, 7, 0]; // sebelum versi ini penghubung belum mengenal rekap pagi dengan grafik
/** Versi penghubung yang menyala ("1.7.0+abc") tidak lebih lama dari `minimal`. */
export function cukupVersi(versi, minimal) {
  const v = String(versi || "").split("+")[0].split(".").map(Number);
  return v.length === 3 && v.every(Number.isFinite) && (v[0] - minimal[0] || v[1] - minimal[1] || v[2] - minimal[2]) >= 0;
}
const sidik = (t) => createHash("sha256").update(t).digest("hex");
/** Nama grup tanpa spasi, tanda baca, dan emoji, huruf kecil semua. */
export const rapat = (nama) => String(nama || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
export const kata = (nama) => String(nama || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Grup yang dimaksud sebuah permintaan. `persis` = sidik jari nama rapatnya. `semuaKata` = setiap isinya daftar sidik jari kata,
 * dan nama grup harus memuat paling sedikit satu kata dari setiap daftar. Yang persis didahulukan.
 */
export function cariGrup(daftar, { persis = [], semuaKata = [] }) {
  const tepat = daftar.filter((g) => persis.includes(sidik(rapat(g.nama))));
  if (tepat.length) return { cara: "nama persis", cocok: tepat };
  if (!semuaKata.length) return { cara: "nama persis", cocok: [] };
  const mirip = daftar.filter((g) => {
    const punya = new Set(kata(g.nama).map(sidik));
    return semuaKata.every((pilihan) => pilihan.some((s) => punya.has(s)));
  });
  return { cara: "kata di namanya", cocok: mirip };
}

/**
 * Rekap pagi yang diminta dikirim sekali di luar jam tetapnya: minta.pagiSekali = { tanggal, jam }. Hasilnya jam itu selama masih akan datang
 * di hari yang sama, selain itu "". Jadi menjalankan alat ini sekali lagi sesudah jamnya lewat memasang kembali jam tetapnya (minta.jamPagi).
 * Kirimannya tetap lewat jadwal penghubung, yang hanya mengirim satu rekap pagi per hari.
 */
export function pagiSekali(minta, kini) {
  const s = minta.pagiSekali;
  if (!s) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.tanggal || "") || !POLA.jam.test(s.jam || "") || !minta.jamPagi) throw new Henti("Permintaan rekap pagi sekali tidak sah.");
  return s.tanggal === wib(kini).tanggal && kini < dariWib(s.tanggal, s.jam) ? s.jam : "";
}

/**
 * Rekap pagi hari itu menurut catatan penghubung (wtLaporan/status). Yang dicetak hanya jamnya, jumlah grupnya, dan dengan atau tanpa gambar:
 * catatan aslinya bisa memuat nama grup.
 */
export function ringkasPagi(status, tanggal) {
  const n = Object.keys(status?.terkirim?.[`${tanggal}_harian`] || {}).length;
  const c = (status?.log || []).filter((x) => String(x.teks || "").startsWith("Rekap pagi jam") && wib(x.at).tanggal === tanggal);
  if (!n && !c.length) return "Rekap pagi hari ini: belum dikirim";
  const gagal = c[0] && !c[0].ok ? ", kiriman terakhirnya ada yang gagal" : "";
  if (!n) return `Rekap pagi hari ini: belum sampai ke grup mana pun${gagal}`;
  const sampai = c.filter((x) => /\b[1-9]\d* grup terkirim/.test(x.teks));
  return `Rekap pagi hari ini: terkirim ke ${n} grup${sampai.length ? ` jam ${sampai.map((x) => wib(x.at).hhmm.replace(":", ".")).reverse().join(" dan ")}, ${sampai.some((x) => x.teks.includes("teksnya saja")) ? "teks saja karena gambarnya tidak bisa dikirim" : "dengan gambar"}` : ""}${gagal}`;
}

/** Pengaturan baru dari pengaturan sekarang dan permintaannya. Tidak menyentuh apa pun selain jam dan grup rekap. */
export function susun(lap, daftarGrup, minta) {
  const kabar = [];
  const baru = {};
  if (minta.jam) {
    const jam = daftarJam(minta.jam);
    if (jam.length !== minta.jam.length || lap.jadwal !== "harian") throw new Henti("Jam kirim di permintaan tidak sah, atau laporannya tidak memakai jam tetap.");
    if (JSON.stringify(daftarJam(lap.jam)) !== JSON.stringify(jam)) {
      baru.jam = jam;
      kabar.push(`jam kirim diganti menjadi ${jam.length} jam`);
    } else kabar.push("jam kirim sudah sesuai");
  }
  // Rekap pagi: "08:00" menyalakan, "" mematikan. Bila tidak disebut di permintaan, tidak disentuh.
  if (typeof minta.jamPagi === "string") {
    if (minta.jamPagi && !POLA.jam.test(minta.jamPagi)) throw new Henti("Jam rekap pagi di permintaan tidak sah.");
    if ((lap.jamPagi || "") !== minta.jamPagi) {
      baru.jamPagi = minta.jamPagi;
      kabar.push(minta.jamPagi ? `rekap pagi dengan grafik dinyalakan jam ${minta.jamPagi}` : "rekap pagi dengan grafik dimatikan");
    } else kabar.push(minta.jamPagi ? `rekap pagi dengan grafik sudah menyala jam ${minta.jamPagi}` : "rekap pagi dengan grafik memang tidak menyala");
  }
  const rekap = grupRekap(lap);
  for (const [i, g] of (minta.tambahGrup || []).entries()) {
    const { cara, cocok } = cariGrup(daftarGrup, g);
    const sebut = `grup ke-${i + 1} di permintaan`;
    if (cocok.length !== 1) {
      kabar.push(`${sebut}: ${cocok.length ? `${cocok.length} grup cocok lewat ${cara}, jadi tidak dipilih` : "tidak ada di daftar grup nomor pengirim"}`);
      continue;
    }
    const [x] = cocok;
    const bentuk = `${cara}, ${kata(x.nama).length} kata, ${rapat(x.nama).length} huruf`;
    if (!POLA.grup.test(x.id)) kabar.push(`${sebut}: id grupnya tidak sah`);
    else if (x.tutup) kabar.push(`${sebut}: cocok (${bentuk}), tetapi hanya admin grup yang bisa mengirim di sana`);
    else if (rekap.includes(x.id)) kabar.push(`${sebut}: sudah menjadi tujuan rekap (${bentuk})`);
    else if (rekap.length >= MAKS_GRUP_REKAP) kabar.push(`${sebut}: tujuan rekap sudah ${MAKS_GRUP_REKAP} grup`);
    else {
      rekap.push(x.id);
      baru.grupManajemen = rekap[0];
      baru.grupTambahan = rekap.slice(1);
      kabar.push(`${sebut}: ditambahkan (${bentuk}), tujuan rekap menjadi ${rekap.length} grup`);
    }
  }
  const nama = (id) => daftarGrup.find((g) => g.id === id)?.nama || "grup yang dipilih";
  const ringkas = [baru.jam && `Jam kirim ${baru.jam.map((j) => j.replace(":", ".")).join(" dan ")}`, baru.jamPagi !== undefined && (baru.jamPagi ? `Rekap pagi dengan grafik jam ${baru.jamPagi.replace(":", ".")}` : "Rekap pagi dengan grafik dimatikan"), baru.grupManajemen && `Rekap semua toko ke ${rekap.map(nama).join(" dan ")}`].filter(Boolean).join(". ");
  return { baru, kabar, ringkas };
}

/**
 * Siapa yang mengubah laporan grup, tanpa nama: akun admin diberi nomor menurut urutan dibuatnya.
 * audit = [{ at (ms), uid, aksi, ringkas }], pengguna = [{ uid, peran, dibuat (ms) }]. Hasilnya baris siap cetak, yang terbaru dulu.
 * Dari ringkasan hanya jam kirim yang diambil. Nama grup dan nama orang tidak pernah ikut.
 */
export function riwayatUbah(audit, pengguna) {
  const admin = pengguna.filter((u) => u.peran === "admin").sort((a, b) => a.dibuat - b.dibuat || (a.uid < b.uid ? -1 : 1)).map((u) => u.uid);
  return audit
    .filter((a) => a.aksi === "Ubah laporan grup")
    .sort((a, b) => b.at - a.at)
    .map((a) => {
      const ke = admin.indexOf(a.uid);
      const siapa = !a.uid ? "oleh alat ini" : ke >= 0 ? `lewat aplikasi oleh akun admin ke-${ke + 1} dari ${admin.length} (urutan dibuat)` : "lewat aplikasi oleh akun yang sekarang bukan admin";
      const jam = String(a.ringkas || "").split("rekap")[0].match(/\b([01]\d|2[0-3])\.[0-5]\d\b/g) || [];
      return `${wib(a.at).hhmm.replace(":", ".")} WIB ${siapa}${jam.length ? `, jam kirim ${jam.join(" ")}` : ""}`;
    });
}

/**
 * Kunci laporan grup: selama dokumen wtLaporan/kunci ada, hanya akun di dalamnya yang bisa mengubah jam kirim dan grup (dijaga aturan database).
 * minta = "admin-pertama" (pasang untuk akun admin yang dibuat paling dulu), "tutup" (tidak ada akun yang bisa mengubah dari aplikasi,
 * perubahan hanya lewat alat ini), "lepas", atau kosong (tidak disentuh).
 * Hasilnya { aksi: "pasang" | "tutup" | "lepas" | "", uid, kabar }. Nama orang tidak pernah masuk kabar.
 */
export const KUNCI_TUTUP = "tertutup"; // bukan uid akun mana pun, jadi aturan database menolak semua akun
export function aturKunci(minta, kunciKini, pengguna) {
  const admin = pengguna.filter((u) => u.peran === "admin" && u.aktif !== false).sort((a, b) => a.dibuat - b.dibuat || (a.uid < b.uid ? -1 : 1));
  const ke = kunciKini?.uid ? admin.findIndex((u) => u.uid === kunciKini.uid) : -1;
  const kini = !kunciKini?.uid ? "tidak ada" : kunciKini.uid === KUNCI_TUTUP ? "tertutup untuk semua akun" : ke >= 0 ? `menyala untuk akun admin ke-${ke + 1} dari ${admin.length}` : "menyala untuk akun yang sekarang bukan admin aktif";
  if (!minta) return { aksi: "", kabar: `kunci laporan grup: ${kini}` };
  if (minta === "lepas") return kunciKini?.uid ? { aksi: "lepas", kabar: `kunci laporan grup ${kini}, akan dilepas` } : { aksi: "", kabar: "kunci laporan grup: tidak ada, tidak ada yang dilepas" };
  if (minta === "tutup")
    return kunciKini?.uid === KUNCI_TUTUP
      ? { aksi: "", kabar: `kunci laporan grup sudah ${kini}` }
      : { aksi: "tutup", uid: KUNCI_TUTUP, kabar: `kunci laporan grup ${kini}, akan ditutup untuk semua akun: jam kirim dan grup hanya bisa diubah lewat alat ini` };
  if (minta !== "admin-pertama") throw new Henti("Isi kunci di permintaan tidak dikenal. Pakai admin-pertama, tutup, atau lepas.");
  if (!admin.length) throw new Henti("Tidak ada akun admin aktif untuk memegang kunci.");
  if (kunciKini?.uid === admin[0].uid) return { aksi: "", kabar: `kunci laporan grup sudah ${kini}` };
  return { aksi: "pasang", uid: admin[0].uid, kabar: `kunci laporan grup ${kini}, akan dipasang untuk akun admin ke-1 dari ${admin.length} (yang dibuat paling dulu)` };
}

/* ---------- Firestore lewat REST ---------- */
const biasa = (v) => {
  if (v?.mapValue) return bacaIsi(v.mapValue.fields);
  if (v?.arrayValue) return (v.arrayValue.values || []).map(biasa);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  return v.stringValue ?? v.timestampValue ?? Number(v.integerValue ?? v.doubleValue ?? 0);
};
const bacaIsi = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, biasa(v)]));
const tulisIsi = (v) => (Array.isArray(v) ? { arrayValue: { values: v.map(tulisIsi) } } : { stringValue: String(v) });

async function jalan() {
  const minta = JSON.parse(readFileSync(new URL("./laporan-grup.json", import.meta.url), "utf8"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(minta.berlakuSampai || "") || new Date().toISOString().slice(0, 10) > minta.berlakuSampai) return catat("Permintaan ini sudah lewat masanya. Tidak ada yang diubah.");
  const api = buatApi();
  const proyek = await cariProyek(api);
  if (!proyek) throw new Henti("Project WA Tracking Inti Warna belum ada.");
  const dasar = `projects/${proyek}/databases/(default)/documents`;
  const alamat = `https://firestore.googleapis.com/v1/${dasar}`;
  const [config, grup, hub, riwayat] = await Promise.all(["wtLaporan/config", "wtLaporan/grup", "wtPerangkat/_penghubung", "wtLaporan/status"].map((x) => api("GET", `${alamat}/${x}`)));
  if (!config.ok) throw new Henti(config.status === 404 ? "Laporan grup belum pernah diatur di aplikasi." : "Pengaturan laporan grup tidak terbaca.");
  if (!grup.ok || !hub.ok) throw new Henti("Daftar grup atau keadaan penghubung tidak terbaca.");
  const lap = { ...LAPORAN_AWAL, ...bacaIsi(config.j.fields) };
  const daftar = (bacaIsi(grup.j.fields).daftar || []).filter((g) => g && typeof g.id === "string");
  const versi = String(bacaIsi(hub.j.fields).versi || "");
  catat(`Sekarang: ${daftarJam(lap.jam).length} jam kirim, ${grupRekap(lap).length} grup rekap, ${daftar.length} grup terbaca dari nomor pengirim, penghubung versi ${versi.split("+")[0] || "-"}`);
  catat(riwayat.ok ? ringkasPagi(bacaIsi(riwayat.j.fields), wib(Date.now()).tanggal) : "Catatan kiriman tidak terbaca");
  // Siapa yang terakhir mengubah tidak dicetak, hanya kapan dan lewat mana. Namanya ada di Catatan Aktivitas aplikasi.
  catat(`Pengaturan terakhir diubah ${lap.diubahAt || "-"}, ${lap.diubahOleh === minta.oleh ? "oleh alat ini" : "lewat aplikasi oleh akun admin"}`);

  // Perubahan hari ini, supaya terlihat akun mana yang menyimpan. Bila tidak terbaca, pemeriksaan lain tetap jalan.
  const awalHari = new Date(dariWib(wib(Date.now()).tanggal, "00:00")).toISOString();
  const [aud, org] = await Promise.all([
    api("POST", `${alamat}:runQuery`, { structuredQuery: { from: [{ collectionId: "wtAudit" }], where: { fieldFilter: { field: { fieldPath: "at" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: awalHari } } }, orderBy: [{ field: { fieldPath: "at" }, direction: "DESCENDING" }], limit: 1000 } }),
    api("GET", `${alamat}/wtPengguna?pageSize=200`),
  ]);
  const pengguna = org.ok ? (org.j.documents || []).map((d) => ({ uid: d.name.split("/").pop(), ...(({ peran, aktif, nama, dibuatAt }) => ({ peran, aktif, nama, dibuat: Date.parse(dibuatAt || d.createTime) || 0 }))(bacaIsi(d.fields)) })) : null;
  if (aud.ok && pengguna && Array.isArray(aud.j)) {
    const audit = aud.j.filter((x) => x.document).map((x) => bacaIsi(x.document.fields)).map((x) => ({ ...x, at: Date.parse(x.at) }));
    const baris = riwayatUbah(audit, pengguna);
    catat(`Perubahan laporan grup hari ini: ${baris.length || "tidak ada"}`);
    baris.slice(0, 12).forEach((b) => catat(`  ${b}`));
  } else catat("Riwayat perubahan hari ini tidak terbaca.");

  const sekali = pagiSekali(minta, Date.now());
  if (sekali) catat(`Rekap pagi hari ini diminta dikirim jam ${sekali}. Jalankan alat ini lagi sesudahnya untuk kembali ke jam ${minta.jamPagi}`);
  const { baru, kabar, ringkas } = susun(lap, daftar, sekali ? { ...minta, jamPagi: sekali } : minta);
  // Kunci: dokumen tersendiri, supaya aplikasi tidak bisa memasang atau melepasnya.
  const kunciDok = await api("GET", `${alamat}/wtLaporan/kunci`);
  if (!kunciDok.ok && kunciDok.status !== 404) throw new Henti("Kunci laporan grup tidak terbaca.");
  if (minta.kunci && !pengguna) throw new Henti("Daftar akun tidak terbaca, jadi kunci tidak diubah.");
  const kunci = aturKunci(minta.kunci || "", kunciDok.ok ? bacaIsi(kunciDok.j.fields) : null, pengguna || []);
  kabar.push(kunci.kabar);
  kabar.forEach((k) => catat(k[0].toUpperCase() + k.slice(1)));
  if (!Object.keys(baru).length && !kunci.aksi) return catat("Tidak ada yang perlu diubah.");
  if (minta.terapkan !== true) return catat("Belum diterapkan: ini baru pemeriksaan.");
  if (!cukupVersi(versi, VERSI_PENGHUBUNG)) throw new Henti("Penghubung yang menyala belum versi baru, jadi pengaturannya belum diubah.");
  if (baru.jamPagi && !cukupVersi(versi, VERSI_PAGI)) throw new Henti("Penghubung yang menyala belum bisa mengirim rekap pagi, jadi pengaturannya belum diubah.");

  const catatan = (aksi, isi) => ({
    update: { name: `${dasar}/wtAudit/atur${randomBytes(8).toString("hex")}`, fields: { uid: tulisIsi(""), nama: tulisIsi(minta.oleh), peran: tulisIsi("admin"), aksi: tulisIsi(aksi), toko: tulisIsi(""), ringkas: tulisIsi(isi.slice(0, 300)) } },
    updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }],
    currentDocument: { exists: false },
  });
  const writes = [];
  if (Object.keys(baru).length)
    writes.push(
      {
        update: { name: `${dasar}/wtLaporan/config`, fields: { ...Object.fromEntries(Object.entries(baru).map(([k, v]) => [k, tulisIsi(v)])), diubahOleh: tulisIsi(minta.oleh) } },
        updateMask: { fieldPaths: [...Object.keys(baru), "diubahOleh"] },
        updateTransforms: [{ fieldPath: "diubahAt", setToServerValue: "REQUEST_TIME" }],
        currentDocument: { updateTime: config.j.updateTime }, // bila admin menyimpan di saat yang sama, tidak ada yang tertimpa
      },
      catatan("Ubah laporan grup", ringkas),
    );
  if (kunci.aksi === "pasang") {
    const pemegang = pengguna.find((u) => u.uid === kunci.uid);
    writes.push(
      { update: { name: `${dasar}/wtLaporan/kunci`, fields: { uid: tulisIsi(kunci.uid), nama: tulisIsi(pemegang.nama || ""), oleh: tulisIsi(minta.oleh) } }, updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }] },
      catatan("Kunci laporan grup", `Jam kirim dan grup tujuan hanya bisa diubah dari akun ${pemegang.nama || "pemilik"}`),
    );
  } else if (kunci.aksi === "tutup") {
    writes.push(
      { update: { name: `${dasar}/wtLaporan/kunci`, fields: { uid: tulisIsi(KUNCI_TUTUP), nama: tulisIsi("pemilik aplikasi, untuk semua akun"), oleh: tulisIsi(minta.oleh) } }, updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }] },
      catatan("Kunci laporan grup", "Jam kirim dan grup tujuan tidak bisa diubah dari aplikasi oleh akun mana pun. Perubahan lewat pemilik aplikasi"),
    );
  } else if (kunci.aksi === "lepas") {
    writes.push({ delete: `${dasar}/wtLaporan/kunci` }, catatan("Lepas kunci laporan grup", "Semua admin bisa mengubah jam kirim dan grup tujuan lagi"));
  }
  const r = await api("POST", `${alamat}:commit`, { writes });
  if (!r.ok) throw new Henti(`Pengaturan tidak tersimpan (HTTP ${r.status}). Jalankan lagi.`);
  catat("Tersimpan, dan tercatat di riwayat aktivitas aplikasi.");
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  try {
    await jalan();
  } catch (e) {
    if (!(e instanceof Henti)) throw new Error("Skrip berhenti karena galat yang tidak dikenal."); // isi galat tidak dicetak: bisa memuat nama grup
    console.log(`- BERHENTI: ${e.message}`);
    process.exitCode = 1;
  }
}
