// Keadaan penghubung WhatsApp di Google Cloud. Hanya membaca, tidak mengubah apa pun.
//   FIREBASE_TOKEN=... node connector/deploy/periksa.mjs
//
// Hasilnya tampil di log repo publik, jadi yang dicetak hanya keadaan dan jumlah. Nama toko, nomor telepon, dan isi galat tidak.
import { Henti, buatApi, cariProyek, catat } from "../../scripts/google.mjs";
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
const { ok, j } = await api("GET", `https://firestore.googleapis.com/v1/projects/${proyek}/databases/(default)/documents/wtPerangkat?pageSize=100`);
if (!ok) throw new Henti("Database tidak terbaca.");
const isi = Object.fromEntries((j.documents || []).map((d) => [d.name.split("/").pop(), d.fields || {}]));
const { _penghubung: hub, ...toko } = isi;
const detik = hub ? Math.round((Date.now() - nilai(hub.at)) / 1000) : Infinity;
catat(hub ? `Penghubung: terakhir melapor ${detik} detik lalu, versi ${nilai(hub.versi) || "-"}` : "Penghubung: belum pernah melapor");
const jumlah = {};
for (const x of Object.values(toko)) jumlah[nilai(x.status) || "belum"] = (jumlah[nilai(x.status) || "belum"] || 0) + 1;
catat(`Toko: ${Object.entries(jumlah).map(([k, n]) => `${n} ${k}`).join(", ") || "belum ada yang ditautkan"}`);

const dokumen = `https://firestore.googleapis.com/v1/projects/${proyek}/databases/(default)/documents`;
const [awal, orang, masuk] = await Promise.all([
  api("GET", `${dokumen}/wtAwal/admin`),
  api("GET", `${dokumen}/wtPengguna?pageSize=300`),
  api("POST", `https://identitytoolkit.googleapis.com/v1/projects/${proyek}/accounts:query`, { returnUserInfo: false }, { proyek }),
]);
if (!awal.ok || !orang.ok || !masuk.ok) throw new Henti("Akun pengguna tidak terbaca.");
const akunIsi = (orang.j.documents || []).map((d) => d.fields || {});
catat(`Akun: admin pertama ${awal.j.fields?.dipakai?.booleanValue ? "sudah dibuat, tautannya tidak berlaku lagi" : "belum dibuat, tautannya masih berlaku"}. ${akunIsi.length} pengguna, ${akunIsi.filter((x) => nilai(x.peran) === "admin").length} admin, ${Number(masuk.j.recordsCount || 0)} akun login`);

if (!mesin || mesin.status !== "RUNNING" || detik > 300) throw new Henti("Penghubung tidak menyala.");
