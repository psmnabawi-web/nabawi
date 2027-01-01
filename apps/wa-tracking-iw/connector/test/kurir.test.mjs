import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { fotoTitipan, jalankanKurir } from "../src/kurir/kurir.mjs";
import { cariPenitip, dikenal } from "../src/kurir/penitip.mjs";
import { kotakTiruan } from "./bantu/kotak.mjs";
import { HpTiruan, diam, sampai, tunggu } from "./bantu/tiruan.mjs";

const NOMOR = "628110000099";
const ORANG = "628120000001";
const G = (n) => `12036300000000000${n}@g.us`;
const saya = { id: "998877665544@lid", phoneNumber: `${NOMOR}@s.whatsapp.net` };
const GRUP = [{ id: G(1), subject: "Grup Satu", participants: [saya] }, { id: G(2), subject: "Grup Dua", announce: true, participants: [saya] }];
const PNG = new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#ffffff"/><rect x="100" y="50" width="200" height="200" fill="#dc3c3d"/></svg>').render().asPng();
const FOTO = { jpeg: Buffer.from("isi-foto-uji"), lebar: 1080, tinggi: 1384, kecil: Buffer.from("kecil") };
const SEHARI = 24 * 3600e3;

/** Kurir yang menyala dengan WhatsApp dan database tiruan. */
async function nyalakan({ db = kotakTiruan(), hp = new HpTiruan({ nomor: NOMOR, lid: "998877665544", grup: GRUP }), folder = mkdtempSync(join(tmpdir(), "kurir-")), ...lain } = {}) {
  const x = { db, hp, folder, mati: [], geser: 0 };
  Object.assign(x, await jalankanKurir({ db, folder, catat: diam, sambungan: hp.sambungan, foto: async () => FOTO, tidur: async () => {}, jam: () => Date.now() + x.geser, waktu: { denyut: 20, perangkat: { tenang: 40, grup: 5, kode: 1 } }, saatMati: (a) => x.mati.push(a), ...lain }));
  x.status = () => db.baca("st_kurir", "status");
  x.dok = (id) => db.baca("st_kurir_kirim", id);
  x.perintah = async (jenis, isi = {}) => {
    const id = `p${Math.random()}`;
    await db.collection("st_kurir_perintah").doc(id).set({ status: "baru", jenis, dibuat: Date.now() + x.geser, ...isi });
    return sampai(() => { const p = db.baca("st_kurir_perintah", id); return ["selesai", "gagal"].includes(p.status) && p; }, `perintah ${jenis}`);
  };
  x.titip = (id, isi = {}) => db.collection("st_kurir_kirim").doc(id).set({ status: "baru", tujuan: G(1), teks: "*Rekap* uji", gambar: PNG, cadangan: "rekap versi teks", dibuat: Date.now() + x.geser, sampai: Date.now() + x.geser + 60e3, ...isi });
  x.selesai = (id) => sampai(() => ["terkirim", "gagal"].includes(x.dok(id)?.status) && x.dok(id), `titipan ${id}`);
  return x;
}
async function tertaut(opsi) {
  const x = await nyalakan(opsi);
  assert.equal((await x.perintah("taut-qr", { perangkat: "Service Time" })).status, "selesai");
  await sampai(() => x.db.baca("st_kurir", "taut")?.qr, "QR tampil");
  await x.hp.pindai();
  await sampai(() => x.status().status === "tersambung", "tersambung");
  return x;
}

test("gambar titipan jadi foto JPEG berukuran sama, dan berkas lain ditolak", async () => {
  const f = await fotoTitipan(PNG);
  assert.deepEqual([f.lebar, f.tinggi, f.jpeg.subarray(0, 2).toString("hex"), f.kecil.subarray(0, 2).toString("hex")], [400, 300, "ffd8", "ffd8"]);
  const jpeg = createRequire(import.meta.url)("jpeg-js").decode(f.jpeg);
  const titik = (x, y) => [...jpeg.data.subarray((y * 400 + x) * 4, (y * 400 + x) * 4 + 3)];
  const dekat = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 8);
  assert.ok(dekat(titik(10, 10), [255, 255, 255]) && dekat(titik(200, 150), [0xdc, 0x3c, 0x3d]), "warnanya tetap");
  await assert.rejects(fotoTitipan(Buffer.from("<html>bukan gambar sama sekali</html>")), /bukan gambar PNG/);
  await assert.rejects(fotoTitipan(undefined), /bukan gambar PNG/);
  const raksasa = Buffer.from(PNG);
  raksasa.writeUInt32BE(50000, 16);
  await assert.rejects(fotoTitipan(raksasa), /tidak wajar/);
});

test("menautkan lewat QR: nama perangkatnya dari penitip, nomornya hanya 3 angka terakhir, grupnya terbaca", async () => {
  const x = await tertaut();
  assert.deepEqual(x.hp.opsi.peramban, ["Service Time", "Chrome", "120.0.0"]);
  await sampai(() => x.db.baca("st_kurir", "grup") && !x.db.baca("st_kurir", "taut"), "grup terbaca dan QR dihapus");
  assert.deepEqual(x.db.baca("st_kurir", "grup").daftar, [{ id: G(2), nama: "Grup Dua", tutup: true }, { id: G(1), nama: "Grup Satu" }]);
  const s = x.status();
  assert.deepEqual([s.nomor, s.galat, s.at > Date.now() - 5000, s.mesin.length], ["…099", "", true, 36]);
  assert.equal((await x.perintah("taut-qr")).galat, "Nomor pengirim sudah tersambung. Putuskan dulu bila mau mengganti nomor.");
  assert.equal(x.hp.terkirim.length, 0);
  await x.tutup();
  assert.deepEqual([x.status().mesin, x.status().at], ["", 0], "giliran dilepas");
});

test("menautkan lewat kode: nomornya tidak tertinggal di perintahnya, dan bisa dibatalkan", async () => {
  const x = await nyalakan();
  assert.equal((await x.perintah("taut-kode", { nomor: "0812" })).galat, "Nomor WhatsApp-nya belum benar.");
  assert.equal((await x.perintah("taut-kode", { nomor: NOMOR })).nomor, undefined);
  await sampai(() => x.db.baca("st_kurir", "taut")?.kode === "ABCD2345" && x.status().status === "tunggu-kode", "kode tampil");
  assert.deepEqual([x.hp.kodeUntuk, x.hp.opsi.peramban[0]], [NOMOR, "Kurir Grafik"]);
  await x.perintah("batal-taut");
  await sampai(() => x.status().status === "belum" && !x.db.baca("st_kurir", "taut"), "dibatalkan");
  assert.equal(existsSync(join(x.folder, "sesi-_pengirim.db")), false);
  await x.tutup();
});

test("foto ke grup: keterangannya ikut, dijawab di dokumennya, dan gambarnya tidak disimpan lagi", async () => {
  const x = await tertaut();
  await x.titip("2027-01-01_11_a");
  const d = await x.selesai("2027-01-01_11_a");
  assert.deepEqual([d.status, d.bentuk, d.alasan, "gambar" in d], ["terkirim", "gambar", "", false]);
  const [p] = x.hp.terkirim;
  assert.deepEqual([x.hp.terkirim.length, p.jid, p.teks, p.foto.lebar, p.foto.jenis, p.dipastikan], [1, G(1), "*Rekap* uji", 1080, "image/jpeg", true]);
  assert.match(p.id, /^3EB0[0-9A-F]{18}$/);
  // Chat pribadi dan grup lain di nomor itu tidak dibuka. Yang diproses hanya tanda terima dari tujuan kiriman.
  const { abaikan, riwayat } = x.hp.opsi;
  assert.deepEqual([abaikan(G(1)), abaikan(G(2)), abaikan(`${ORANG}@s.whatsapp.net`), abaikan("status@broadcast"), riwayat], [false, true, true, true, false]);
  await x.tutup();
});

test("foto gagal dibuat atau diunggah: pesan teks cadangannya yang dikirim, sekali saja", async () => {
  const x = await tertaut();
  x.hp.tolakUnggah = true;
  await x.titip("a");
  const d = await x.selesai("a");
  assert.deepEqual([d.status, d.bentuk, d.alasan], ["terkirim", "teks", "Gambar grafik tidak bisa diunggah ke WhatsApp"]);
  await x.titip("b", { cadangan: "" });
  assert.deepEqual([(await x.selesai("b")).status, x.dok("b").alasan], ["gagal", "Gambar grafik tidak bisa diunggah ke WhatsApp"]);
  assert.deepEqual(x.hp.terkirim.map((p) => p.teks), ["rekap versi teks"]);
  await x.tutup();
  const y = await tertaut({ foto: async () => { throw new Error("rusak"); } });
  await y.titip("c");
  assert.deepEqual([(await y.selesai("c")).bentuk, y.dok("c").alasan], ["teks", "Gambarnya tidak bisa diolah"]);
  await y.tutup();
});

test("foto ke satu nomor untuk mencoba hasilnya", async () => {
  const x = await tertaut();
  await x.titip("coba", { tujuan: ORANG });
  assert.equal((await x.selesai("coba")).bentuk, "gambar");
  assert.deepEqual([x.hp.terkirim[0].jid, x.hp.terkirim[0].foto.tinggi], [`${ORANG}@s.whatsapp.net`, 1384]);
  x.hp.bukanWa = ["628999999999"];
  await x.titip("salah", { tujuan: "628999999999" });
  assert.equal((await x.selesai("salah")).alasan, "Nomor tujuannya tidak terdaftar di WhatsApp");
  await x.tutup();
});

test("yang tidak wajar ditolak: tujuan tidak dikenal, kosong, lewat waktu, grup khusus admin, lewat batas sehari", async () => {
  const x = await tertaut({ maksSehari: 2 });
  await x.titip("a", { tujuan: "status@broadcast" });
  await x.titip("b", { gambar: undefined, cadangan: "" });
  await x.titip("c", { sampai: Date.now() - 1 });
  await x.titip("d", { tujuan: G(2) });
  assert.deepEqual([(await x.selesai("a")).alasan, (await x.selesai("b")).alasan, (await x.selesai("c")).alasan], ["Tujuannya tidak dikenal", "Titipannya kosong", "Titipannya sudah lewat waktu"]);
  assert.match((await x.selesai("d")).alasan, /Jadikan nomor pengirim admin grupnya/);
  await x.titip("e");
  await x.titip("f");
  await x.titip("g");
  assert.deepEqual([(await x.selesai("e")).status, (await x.selesai("f")).status, (await x.selesai("g")).alasan], ["terkirim", "terkirim", "Batas 2 kiriman sehari sudah tercapai"]);
  x.geser = SEHARI + 1000;
  await x.titip("h");
  assert.equal((await x.selesai("h")).status, "terkirim", "besoknya boleh lagi");
  await x.tutup();
});

test("WhatsApp terlambat menjawab: dicoba sekali lagi dengan tanda yang sama, lalu dilaporkan gagal", async () => {
  const x = await tertaut();
  x.hp.tolakKirim = 408;
  await x.titip("a");
  assert.deepEqual([(await x.selesai("a")).status, x.dok("a").alasan, x.hp.unggahan.length], ["gagal", "WhatsApp belum menjawab", 2]);
  x.hp.tolakKirim = 429;
  await x.titip("b");
  assert.match((await x.selesai("b")).alasan, /membatasi/);
  assert.equal(x.hp.unggahan.length, 3, "yang ditolak pasti tidak diulang");
  await x.tutup();
});

test("nomor sedang terputus: titipan menunggu, yang dibatalkan dan lewat waktu tidak dikirim, sisanya menyusul berurutan", async () => {
  const x = await tertaut();
  x.hp.putus(428);
  await sampai(() => !x.kurir.pengirim.hidup, "putus");
  for (const [i, id] of ["z", "y", "x", "w"].entries()) await x.titip(id, { dibuat: Date.now() + i, teks: id, ...(id === "x" ? { sampai: Date.now() + 30 } : {}) });
  await tunggu(50);
  assert.deepEqual(["z", "y", "x", "w"].map((id) => x.dok(id).status), ["baru", "baru", "baru", "baru"]);
  await x.db.collection("st_kurir_kirim").doc("y").update({ status: "batal" });
  await sampai(() => x.status().status === "menyambung-ulang", "putusnya dilaporkan");
  x.hp.nyambungLagi();
  await x.selesai("w");
  assert.deepEqual(x.hp.terkirim.map((p) => p.teks), ["z", "w"]);
  assert.deepEqual([x.dok("y").status, x.dok("x").alasan], ["batal", "Titipannya sudah lewat waktu"]);
  await x.tutup();
});

test("kurir mati di tengah mengirim: diteruskan sesudah menyala lagi dengan tanda pesan yang sama", async () => {
  const x = await tertaut();
  await x.titip("a");
  await x.selesai("a");
  await x.tutup();
  // Seolah-olah mati sesudah mengambil titipannya dan sebelum menjawab.
  await x.titip("a", { status: "jalan" });
  const y = await nyalakan({ db: x.db, hp: x.hp, folder: x.folder });
  await y.selesai("a");
  assert.equal(x.hp.terkirim.length, 2);
  assert.equal(x.hp.terkirim[0].id, x.hp.terkirim[1].id, "di grup tetap tampil sekali");
  await y.tutup();
});

test("satu nomor satu kurir: mesin kedua ditolak selama yang pertama menyala, dan yang tergantikan berhenti sendiri", async () => {
  const x = await nyalakan();
  await assert.rejects(nyalakan({ db: x.db }), /Kurir lain masih menyala/);
  await x.db.collection("st_kurir").doc("status").set({ mesin: "mesin-lain", at: Date.now() }, { merge: true });
  await sampai(() => x.mati.length, "berhenti sendiri");
  assert.match(x.mati[0], /Kurir lain/);
  await x.tutup();
  const y = await nyalakan({ db: x.db });
  await y.tutup();
});

test("izin database belum ada atau dicabut: tidak menyala, dan minta dinyalakan ulang", async () => {
  const db = kotakTiruan();
  db.galat = Object.assign(new Error("PERMISSION_DENIED"), { code: 7 });
  await assert.rejects(nyalakan({ db }), { code: 7 });
  db.galat = null;
  const x = await nyalakan({ db });
  db.putuskanPemantau(Object.assign(new Error("PERMISSION_DENIED"), { code: 7 }));
  await sampai(() => x.mati.length, "minta dinyalakan ulang");
  assert.equal(x.mati[0], "pemantau database berhenti");
  await x.tutup();
});

test("perintah: uji unggah tidak mengirim pesan, yang basi dan tidak dikenal ditolak, memutuskan menghapus tautannya", async () => {
  const x = await tertaut();
  assert.equal((await x.perintah("uji-unggah")).status, "selesai");
  assert.deepEqual([x.hp.unggahan.length, x.hp.terkirim.length], [1, 0]);
  assert.equal((await x.perintah("grup")).n, 2);
  assert.match((await x.perintah("grup", { dibuat: Date.now() - 10 * 60e3 })).galat, /terlalu lama menunggu/);
  assert.equal((await x.perintah("constructor")).galat, "Perintah ini tidak dikenal.");
  await x.perintah("putus");
  await sampai(() => x.status().status === "belum" && x.status().nomor === "", "putus");
  assert.deepEqual([x.hp.keluar, existsSync(join(x.folder, "sesi-_pengirim.db"))], [1, false]);
  assert.equal((await x.perintah("uji-unggah")).galat, "Nomor pengirim laporan belum ditautkan.");
  assert.equal((await x.perintah("sambung")).galat, "Nomor pengirimnya belum ditautkan.");
  await x.tutup();
});

test("titipan dan perintah lama dihapus setelah 7 hari", async () => {
  const x = await nyalakan();
  await x.titip("lama", { status: "terkirim", dibuat: Date.now() - 8 * SEHARI });
  await x.titip("baru", { status: "terkirim" });
  assert.equal(await x.kurir.bersihkan(), 1);
  assert.deepEqual(x.db.semua("st_kurir_kirim"), ["baru"]);
  await x.tutup();
});

test("penitip: hanya project yang sidiknya tercatat, dan nama uji hanya berlaku di emulator", async () => {
  const asli = process.env.FIRESTORE_EMULATOR_HOST;
  delete process.env.FIRESTORE_EMULATOR_HOST;
  try {
    assert.deepEqual([dikenal("demo-kurir"), dikenal("wa-tracking-iw"), dikenal(""), dikenal(undefined)], [false, false, false, false]);
    process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
    assert.deepEqual([dikenal("demo-kurir"), dikenal("bukan-demo")], [true, false]);
    const tanya = [];
    const ambil = async (url, { headers }) => {
      tanya.push([new URL(url).hostname, headers["Metadata-Flavor"] || headers.authorization]);
      if (url.includes("metadata")) return Response.json({ access_token: "tok" });
      if (url.includes("pageToken=dua")) return Response.json({ projects: [{ projectId: "demo-mati", lifecycleState: "DELETE_REQUESTED" }, { projectId: "demo-kurir", lifecycleState: "ACTIVE" }] });
      return Response.json({ projects: [{ projectId: "project-orang", lifecycleState: "ACTIVE" }], nextPageToken: "dua" });
    };
    assert.equal(await cariPenitip({ ambil }), "demo-kurir");
    assert.deepEqual(tanya, [["metadata.google.internal", "Google"], ["cloudresourcemanager.googleapis.com", "Bearer tok"], ["cloudresourcemanager.googleapis.com", "Bearer tok"]]);
    assert.equal(await cariPenitip({ ambil: async (url) => Response.json(url.includes("metadata") ? { access_token: "tok" } : {}) }), "", "belum ada yang memberi izin");
    await assert.rejects(cariPenitip({ ambil: async () => new Response("", { status: 403 }) }), /kode 403/);
  } finally {
    if (asli === undefined) delete process.env.FIRESTORE_EMULATOR_HOST;
    else process.env.FIRESTORE_EMULATOR_HOST = asli;
  }
});
