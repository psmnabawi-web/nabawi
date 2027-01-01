// Keadaan penghubung WhatsApp di Google Cloud. Hanya membaca, tidak mengubah apa pun.
//   FIREBASE_TOKEN=... node connector/deploy/periksa.mjs
//
// Hasilnya tampil di log repo publik, jadi yang dicetak hanya keadaan dan jumlah. Nama toko, nama grup, nomor telepon, dan isi galat tidak.
import { Henti, buatApi, cariProyek, catat } from "../../scripts/google.mjs";
import { LAPORAN_AWAL, POLA } from "../../shared/defaults.mjs";
import { daftarJam, grupRekap } from "../../shared/laporan.mjs";
import { NAMA, catatanMesin, halamanPembayaran, pembayaran } from "./mesin-google.mjs";

const api = buatApi();
const proyek = await cariProyek(api);
if (!proyek) throw new Henti("Project WA Tracking Inti Warna belum ada.");

const akun = await pembayaran(api, proyek);
catat(akun ? "Akun pembayaran: sudah dipilih" : `Akun pembayaran: belum dipilih, pemilik memilihnya di ${halamanPembayaran(proyek)}`);

const semua = akun ? await api("GET", `https://compute.googleapis.com/compute/v1/projects/${proyek}/aggregated/instances?filter=${encodeURIComponent(`name=${NAMA}`)}`, undefined, { proyek }) : { ok: false };
const mesin = Object.values(semua.j?.items || {}).flatMap((x) => x.instances || []).find((x) => x.name === NAMA);
catat(mesin ? `Mesin: ${mesin.status} di ${mesin.zone.split("/").pop()}, ${mesin.machineType.split("/").pop()}, menyala sejak ${mesin.lastStartTimestamp || "-"}` : semua.ok ? "Mesin: belum ada" : "Mesin: belum bisa dibaca, layanan mesin Google belum menyala");
if (mesin) (await catatanMesin(api, proyek)).slice(-8).forEach((x) => console.log(`  ${x}`));

const nilai = (v) => v?.stringValue ?? Number(v?.integerValue ?? v?.doubleValue ?? 0);
/** Isi satu dokumen Firestore sebagai objek biasa. */
const biasa = (v) => {
  if (v?.mapValue) return bacaIsi(v.mapValue.fields);
  if (v?.arrayValue) return (v.arrayValue.values || []).map(biasa);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  return v.timestampValue ?? nilai(v);
};
const bacaIsi = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, biasa(v)]));
const { ok, j } = await api("GET", `https://firestore.googleapis.com/v1/projects/${proyek}/databases/(default)/documents/wtPerangkat?pageSize=100`);
if (!ok) throw new Henti("Database tidak terbaca.");
const isi = Object.fromEntries((j.documents || []).map((d) => [d.name.split("/").pop(), d.fields || {}]));
const { _penghubung: hub, _pengirim: pengirim, ...toko } = isi;
const detik = hub ? Math.round((Date.now() - nilai(hub.at)) / 1000) : Infinity;
catat(hub ? `Penghubung: terakhir melapor ${detik} detik lalu, versi ${nilai(hub.versi) || "-"}, programnya menyala sejak ${Math.round((Date.now() - nilai(hub.mulai)) / 60e3)} menit lalu` : "Penghubung: belum pernah melapor");
// 3 = VERSI_ANGKA di shared/engine.mjs: nota belanja dan ucapan pamit customer sudah dihitung untuk chat lama.
if (hub) catat(`Chat lama: ${Number(nilai(hub.angka)) >= 3 ? "sudah dibaca ulang untuk nota belanja dan ucapan pamit customer" : "belum dibaca ulang untuk ucapan pamit customer, dikerjakan penghubung sekitar 1 menit sesudah menyala"}`);
// Telepon yang tersambung dihitung sebagai balasan toko. Yang dicetak hanya ya atau tidak sejak penghubung menyala, bukan jumlahnya.
if (hub) {
  const t = hub.telepon ? biasa(hub.telepon) : null;
  catat(
    `Telepon: ${
      !t
        ? "penghubung versi ini belum membaca panggilan"
        : t.diangkat || t.catatan
          ? `sudah ada panggilan tersambung yang terbaca sejak penghubung menyala (${[t.diangkat && "kabar diangkat", t.catatan && "catatan panggilan di chat"].filter(Boolean).join(" dan ")})`
          : t.masuk
            ? "ada panggilan masuk yang terbaca sejak penghubung menyala, belum ada yang terbaca diangkat"
            : "belum ada panggilan yang terbaca sejak penghubung menyala"
    }${
      // Alasan panggilan berakhir adalah kata dari WhatsApp (misalnya timeout), bukan data orang. Dipakai untuk memastikan cara membaca telepon yang diangkat.
      Array.isArray(t?.akhir) && t.akhir.length ? `. Alasan panggilan berakhir yang terbaca: ${t.akhir.map((a) => String(a).replace(/[^a-z0-9_-]/g, "").slice(0, 24)).filter(Boolean).join(", ")}` : ""
    }`,
  );
}
const jumlah = {};
for (const x of Object.values(toko)) jumlah[nilai(x.status) || "belum"] = (jumlah[nilai(x.status) || "belum"] || 0) + 1;
catat(`Toko: ${Object.entries(jumlah).map(([k, n]) => `${n} ${k}`).join(", ") || "belum ada yang ditautkan"}`);
catat(`Chat masuk: ${Object.values(toko).filter((x) => Date.now() - nilai(x.terakhirPesan) < 24 * 3600e3).length} dari ${Object.keys(toko).length} toko dalam 24 jam terakhir`);

const dokumen = `https://firestore.googleapis.com/v1/projects/${proyek}/databases/(default)/documents`;
const [config, grup, riwayat] = await Promise.all(["config", "grup", "status"].map(async (x) => {
  const d = await api("GET", `${dokumen}/wtLaporan/${x}`);
  if (!d.ok && d.status !== 404) throw new Henti("Pengaturan laporan grup tidak terbaca.");
  return bacaIsi(d.j?.fields);
}));
const lap = { ...LAPORAN_AWAL, ...config };
const kirimAkhir = (riwayat.log || [])[0];
/** Sebab percobaan menautkan yang terakhir gagal, dengan kata sendiri, karena isi galatnya bisa memuat nama toko. */
const sebab = [[/menolak membuat kode/, "WhatsApp menolak membuat kode"], [/habis waktunya/, "QR atau kode habis waktunya"], [/tidak menjawab/, "server WhatsApp tidak menjawab"], [/nomor WhatsApp toko/, "yang ditautkan ternyata nomor toko"], [/./, "sebab lain"]];
const gagalTaut = sebab.find(([pola]) => pola.test(nilai(pengirim?.galat) || ""))?.[1];
const menit = pengirim ? Math.round((Date.now() - nilai(pengirim.sejak)) / 60e3) : 0;
catat(`Nomor pengirim laporan: ${pengirim ? `${nilai(pengirim.status) || "belum"} sejak ${menit} menit lalu${gagalTaut ? `, terakhir gagal: ${gagalTaut}` : ""}` : "belum pernah dicoba ditautkan"}, ${(grup.daftar || []).length} grup terbaca`);
catat(`Laporan grup: ${lap.aktif ? "menyala" : "mati"}, lewat ${lap.lewat === "fonnte" ? "Fonnte" : "nomor pengirim"}, ${lap.jadwal === "waktu" ? "setiap akhir pembagian waktu" : `jam ${daftarJam(lap.jam).join(" dan ")} WIB`}, rekap semua toko ke ${grupRekap(lap).length} grup (${grupRekap(lap).filter((id) => (grup.daftar || []).some((x) => x.id === id && !x.tutup)).length} masih bisa dikirimi nomor pengirim), ${Object.keys(lap.grupToko || {}).length} grup toko`);
// Rekap pagi: sehari penuh kemarin dan gambar tren respon harian per toko. Yang dicetak hanya jamnya dan ya atau tidak.
const g = hub?.gambar ? biasa(hub.gambar) : null;
const kata = (v, ya, tidak) => (v === true ? ya : v === false ? tidak : "belum diuji");
catat(`Rekap pagi: ${POLA.jam.test(lap.jamPagi || "") ? `menyala, jam ${lap.jamPagi} WIB ke ${grupRekap(lap).length} grup` : "tidak dinyalakan"}. Gambar grafik: ${!g ? "penghubung versi ini belum membuat gambar" : `${kata(g.buat, "bisa dibuat di mesin ini", "TIDAK bisa dibuat di mesin ini")}, ${kata(g.unggah, "uji unggah dari nomor pengirim berhasil", "uji unggah dari nomor pengirim GAGAL")}. Rekap kemarin dengan angka sungguhan, disusun tanpa dikirim: ${kata(g.isi, "berhasil", "GAGAL")}${g.isi ? `, ${g.muat ? "muat di satu foto" : "terlalu panjang untuk satu foto, rinciannya jadi pesan kedua"}` : ""}`}`);
// Dari catatan kirim hanya jumlah grupnya yang dicetak, karena kalimatnya bisa memuat nama grup.
const nGrup = /(\d+) grup terkirim/.exec(String(kirimAkhir?.teks || ""))?.[1];
catat(kirimAkhir ? `Kiriman terakhir: ${kirimAkhir.lewati ? "dilewati" : kirimAkhir.ok ? "berhasil" : "gagal"}${nGrup ? `, ${nGrup} grup terkirim` : ""}, ${new Date(kirimAkhir.at).toISOString()}` : "Kiriman terakhir: belum ada");

const [awal, orang, masuk] = await Promise.all([
  api("GET", `${dokumen}/wtAwal/admin`),
  api("GET", `${dokumen}/wtPengguna?pageSize=300`),
  api("POST", `https://identitytoolkit.googleapis.com/v1/projects/${proyek}/accounts:query`, { returnUserInfo: false }, { proyek }),
]);
if (!awal.ok || !orang.ok || !masuk.ok) throw new Henti("Akun pengguna tidak terbaca.");
const akunIsi = (orang.j.documents || []).map((d) => d.fields || {});
catat(`Akun: admin pertama ${awal.j.fields?.dipakai?.booleanValue ? "sudah dibuat, tautannya tidak berlaku lagi" : "belum dibuat, tautannya masih berlaku"}. ${akunIsi.length} pengguna, ${akunIsi.filter((x) => nilai(x.peran) === "admin").length} admin, ${Number(masuk.j.recordsCount || 0)} akun login`);

if (!mesin || mesin.status !== "RUNNING" || detik > 300) throw new Henti("Penghubung tidak menyala.");
