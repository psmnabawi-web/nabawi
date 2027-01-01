import test from "node:test";
import assert from "node:assert/strict";
import { LAPORAN_AWAL, SETELAN_AWAL, TOKO_AWAL } from "../../shared/defaults.mjs";
import { dariWib, hitungSesi } from "../../shared/engine.mjs";
import { Laporan, alasanFonnte, jadwalTiba } from "../src/laporan.mjs";
import { dbTiruan, diam } from "./bantu/tiruan.mjs";

const HARI = "2026-12-22";
const T = (hhmm, tgl = HARI) => dariWib(tgl, hhmm);
const G = (n) => `12036300000000000${n}@g.us`;
const toko = TOKO_AWAL.slice(0, 3);
function sesiDb() {
  const buat = (kode, nomor, tgl, jam, nama, teks, balas = 3) => {
    const at = T(jam, tgl);
    const pesan = [{ id: `${nomor}${at}`, arah: "masuk", tipe: "teks", teks, at }, { id: `b${nomor}${at}`, arah: "keluar", tipe: "teks", teks: "Ada Pak", at: at + balas * 60e3 }];
    return [`${kode}_${nomor}_${at}`, { toko: kode, kontak: `${kode}_${nomor}`, nomor, nama, namaWa: nama.replace("SCM ", ""), kontakBaru: false, ...hitungSesi(pesan, toko[0], SETELAN_AWAL) }];
  };
  return Object.fromEntries([
    buat("ARIFIN", "6281234567801", HARI, "09:00", "Pak Budi", "ada cat jotun? berapa harganya"),
    buat("ARIFIN", "6281234567802", HARI, "10:00", "SCM Rani", "stok thinner aman?"),
    buat("TJ", "6281234567803", HARI, "11:00", "Bu Sari", "mau beli 2 pail", 20),
    buat("ARIFIN", "6281234567804", "2026-12-05", "09:00", "Pak Joko", "harga kuas berapa"),
    buat("ARIFIN", "6281234567805", "2026-11-20", "09:00", "Lama", "harga?"),
  ]);
}
/** lewat: "fonnte" memakai panggilan tiruan ke Fonnte, "nomor" memakai nomor pengirim tiruan. Isi yang dikirim sama-sama masuk ke `kirim`. */
function siapkan({ lewat = "fonnte", config = {}, kini = T("17:15"), token = "TOKEN-UJI", jawab = () => ({ status: true }), hasil = () => ({ ok: true }), kendala = "", status = { ARIFIN: { status: "tersambung" } }, db, foto, hasilFoto = () => ({ ok: true }) } = {}) {
  const d = db || dbTiruan({ wtSesi: sesiDb(), wtRahasia: token ? { fonnte: { token } } : {} });
  const jam = { kini };
  const kirim = [];
  const nomor = { kendala, kirim: async (grup, message, id) => { kirim.push({ target: grup, message, id }); return hasil(grup, kirim.length); } };
  // Nomor pengirim yang bisa mengirim foto. Fotonya dicatat bersama keterangannya.
  const kirimGambar = async (grup, { teks, ...f }, id) => { kirim.push({ target: grup, message: teks, id, foto: f }); return hasilFoto(grup, kirim.length); };
  const l = new Laporan({
    db: d, catat: diam, setelan: () => SETELAN_AWAL, toko: () => toko, perangkat: () => status, pengirim: () => ({ kendala: () => nomor.kendala, kirim: nomor.kirim, ambilGrup: async () => 7, ...(foto ? { kirimGambar } : {}) }),
    ...(foto ? { foto } : { foto: async () => { throw new Error("alat gambar tidak ada"); } }),
    daftar: () => ({ isi: {}, customer: {}, tokoIw: {}, grup: {}, multi: {} }), jam: () => jam.kini, tidur: async () => {},
    panggil: async (t, jalur, isi = {}) => { kirim.push({ t, jalur, ...isi }); return jawab(jalur, isi, kirim.length); },
  });
  l.config = { ...LAPORAN_AWAL, lewat, jam: ["17:15"], grupManajemen: G(1), grupToko: { ARIFIN: G(2), TJ: G(3) }, diubahAt: T("08:00"), ...config };
  return { l, db: d, jam, kirim, nomor, log: () => d.baca("wtLaporan", "status")?.log || [] };
}

test("jadwal harian dan per waktu", () => {
  const c = { ...LAPORAN_AWAL };
  const kunci = (cfg, ...jam) => jadwalTiba(cfg, SETELAN_AWAL, T(...jam)).map((x) => x.kunci);
  assert.deepEqual(kunci(c, "11:59"), []);
  assert.deepEqual(kunci(c, "12:00"), [`${HARI}_12:00`], "bawaannya jam 12.00 dan 17.00");
  assert.deepEqual(kunci(c, "13:29"), [`${HARI}_12:00`]);
  assert.deepEqual(kunci(c, "13:30"), [], "telat 1,5 jam tidak dikirim lagi");
  assert.deepEqual(kunci(c, "17:00"), [`${HARI}_17:00`]);
  assert.deepEqual(kunci({ ...c, jam: "17:15" }, "17:15"), [`${HARI}_17:15`], "pengaturan lama yang isinya satu jam");
  assert.deepEqual(kunci({ ...c, jam: ["10:00", "10:30"] }, "10:40"), [`${HARI}_10:00`, `${HARI}_10:30`], "yang tertahan tetap menyusul, karena setiap laporan berisi jamnya sendiri");
  assert.deepEqual(kunci({ ...c, jam: ["23:30"] }, "00:20", "2026-12-23"), [`${HARI}_23:30`], "lewat tengah malam tetap laporan hari sebelumnya");
  const w = { ...c, jadwal: "waktu" };
  assert.deepEqual(jadwalTiba(w, SETELAN_AWAL, T("12:09")), []);
  assert.deepEqual(jadwalTiba(w, SETELAN_AWAL, T("12:10")).map((x) => x.kunci), [`${HARI}_pagi`]);
  assert.deepEqual(jadwalTiba(w, SETELAN_AWAL, T("17:10")).map((x) => x.kunci), [`${HARI}_siang`]);
});

test("laporan harian: satu kali per grup, internal tidak dihitung leads, token tidak bocor", async () => {
  const x = siapkan();
  assert.equal(await x.l.cek(), 3);
  assert.deepEqual(x.kirim.map((k) => [k.jalur, k.target]), [["/send", G(1)], ["/send", G(2)], ["/send", G(3)]]);
  const [manajemen, arifin, tj] = x.kirim.map((k) => k.message);
  assert.match(manajemen, /\*Rekap WA Inti Warna\*/);
  assert.match(manajemen, /Leads: 2 customer bertanya/);
  assert.match(manajemen, /1 chat internal/);
  assert.match(arifin, /Leads: 1 customer bertanya/);
  assert.match(manajemen, /jam 17\.15\nLeads dan waktu respon dari chat yang masuk jam 08\.00-17\.15\n/);
  assert.match(manajemen, /Rata-rata respon: 12 mnt \(target 5 mnt\)\nDari 2 chat customer: 2 dibalas\n/, "rata-rata dari 3 menit dan 20 menit");
  assert.equal(/dalam 5 menit/i.test(x.kirim.map((k) => k.message).join()), false, "persen dibalas dalam target tidak ditulis");
  assert.equal(/Bulan ini|Kemarin/.test(x.kirim.map((k) => k.message).join()), false, "laporan hanya berisi hari itu, chat tanggal 5 tidak ikut");
  assert.match(tj, /WhatsApp toko sedang tidak tersambung/);
  assert.equal(/628123/.test(x.kirim.map((k) => k.message).join()), false, "nomor customer tidak pernah utuh");
  x.jam.kini += 60e3;
  assert.equal(await x.l.cek(), 0, "menit berikutnya tidak dikirim lagi");
  assert.deepEqual([x.log().length, x.log()[0].ok, x.log()[0].teks], [1, true, "Laporan jam 17.15, Selasa, 22 Des 2026: 3 grup terkirim"]);
  assert.equal(JSON.stringify([...x.db.isi.get("wtLaporan")]).includes("TOKEN-UJI"), false);
});

test("penghubung dinyalakan ulang di jam laporan: tidak terkirim dua kali", async () => {
  const x = siapkan();
  await x.l.cek();
  const y = siapkan({ db: x.db, kini: T("17:40") });
  await y.l.muat();
  assert.equal(await y.l.cek(), 0);
  assert.equal(y.kirim.length, 0);
});

test("yang gagal dicoba lagi 5 menit kemudian, yang sudah terkirim tidak diulang", async () => {
  let rusak = true;
  const x = siapkan({ jawab: (j, isi) => (isi.target === G(2) && rusak ? { status: false, reason: "target invalid" } : { status: true }) });
  assert.equal(await x.l.cek(), 2);
  assert.match(x.log()[0].teks, /2 grup terkirim\. Gagal ke Arifin: Fonnte: target invalid\. Dicoba lagi 5 menit lagi/);
  x.jam.kini += 60e3;
  assert.equal(await x.l.cek(), 0);
  assert.equal(x.kirim.length, 3, "belum 5 menit, belum dicoba lagi");
  rusak = false;
  x.jam.kini += 5 * 60e3;
  assert.equal(await x.l.cek(), 1);
  assert.deepEqual([x.kirim.length, x.kirim.at(-1).target], [4, G(2)]);
});

test("token salah: berhenti di percobaan pertama, 3 kali putaran lalu menyerah", async () => {
  const x = siapkan({ jawab: () => ({ status: false, reason: "invalid token" }) });
  for (let i = 0; i < 6; i++) {
    await x.l.cek();
    x.jam.kini += 5 * 60e3;
  }
  assert.equal(x.kirim.length, 3, "satu panggilan per putaran");
  assert.equal(x.log().length, 3);
  assert.match(x.log()[0].teks, /Gagal ke Rekap semua toko, Arifin, Tunas Jaya: Token Fonnte salah atau sudah diganti\. Tidak dicoba lagi/);
});

test("lewat nomor pengirim: jam 10.00 dan 14.00, satu pesan untuk semua toko, tanpa rupiah", async () => {
  const x = siapkan({ lewat: "nomor", kini: T("09:59"), config: { jam: ["10:00", "14:00"], grupToko: {} } });
  const isi = [...x.db.isi.get("wtSesi").values()].find((s) => s.tanggal === HARI && s.nama === "Pak Budi");
  Object.assign(isi, { hasil: "closing", nilai: 1250000 });
  assert.equal(await x.l.cek(), 0);
  x.jam.kini = T("10:00");
  assert.equal(await x.l.cek(), 1);
  x.jam.kini = T("10:01");
  assert.equal(await x.l.cek(), 0, "tidak diulang");
  x.jam.kini = T("14:00");
  assert.equal(await x.l.cek(), 1);
  assert.deepEqual(x.kirim.map((k) => k.target), [G(1), G(1)]);
  assert.match(x.kirim[0].message, /Selasa, 22 Des 2026, jam 10\.00\nLeads dan waktu respon dari chat yang masuk jam 08\.00-10\.00\n/);
  assert.match(x.kirim[0].message, /Leads: 1 customer bertanya\nRata-rata respon: 3 mnt \(target 5 mnt\)\nDari 1 chat customer: 1 dibalas\n/);
  assert.match(x.kirim[0].message, /Closing: 1 /);
  assert.equal(/Hari ini jam/.test(x.kirim[0].message), false);
  assert.match(x.kirim[1].message, /jam 14\.00\nLeads dan waktu respon dari chat yang masuk jam 10\.00-14\.00\n/);
  assert.match(x.kirim[1].message, /Leads: 1 customer bertanya\nRata-rata respon: 20 mnt \(target 5 mnt\)\nDari 1 chat customer: 1 dibalas\n/, "chat jam 09.00 sudah dilaporkan jam 10.00");
  assert.match(x.kirim[1].message, /Hari ini jam 08\.00-14\.00: 2 leads, rata-rata respon 12 mnt, closing 1 \(50%\)/);
  assert.equal(/Rp/.test(x.kirim.map((k) => k.message).join()), false, "nilai rupiah tidak ikut kecuali dinyalakan");
  assert.notEqual(x.kirim[0].id, x.kirim[1].id);
  assert.match(x.kirim[0].id, /^3EB0[0-9A-F]{18}$/);
  const y = siapkan({ lewat: "nomor", db: x.db, kini: T("14:05"), config: { jam: ["14:00"], grupToko: {}, nilai: true } });
  assert.equal(await y.l.cek(), 1);
  assert.match(y.kirim[0].message, /nilai Rp 1\.250\.000/);
});

test("nomor pengirim sedang putus: ditunggu, tidak menghabiskan jatah, lalu terkirim begitu tersambung", async () => {
  const x = siapkan({ lewat: "nomor", kini: T("17:15"), kendala: "Nomor pengirim laporan sedang tidak tersambung" });
  for (const jam of ["17:15", "17:16", "17:20", "17:21", "17:40"]) {
    x.jam.kini = T(jam);
    assert.equal(await x.l.cek(), 0);
  }
  assert.equal(x.kirim.length, 0);
  assert.deepEqual([x.log().length, x.log()[0].ok], [1, false], "dicatat sekali saja");
  assert.match(x.log()[0].teks, /Laporan jam 17\.15, .*: belum terkirim\. Nomor pengirim laporan sedang tidak tersambung\. Dikirim begitu siap, paling lambat jam 18\.45/);
  x.nomor.kendala = "";
  x.jam.kini = T("17:41");
  assert.equal(await x.l.cek(), 3);
  const y = siapkan({ lewat: "nomor", kendala: "Nomor pengirim laporan sedang tidak tersambung" });
  await y.l.cek();
  y.nomor.kendala = "";
  y.jam.kini = T("18:45");
  assert.equal(await y.l.cek(), 0, "sudah lewat batas");
});

test("rekap ke dua grup: isinya sama, dicatat per grup, dan hanya grup yang gagal yang diulang", async () => {
  let rusak = true;
  const config = { jam: ["10:00"], grupTambahan: [G(4), G(1), "bukan-grup"], grupToko: {} };
  const hasil = (grup) => (grup === G(4) && rusak ? { ok: false, alasan: "Nomor pengirim bukan anggota grup ini, atau tidak boleh mengirim ke sini" } : { ok: true });
  const x = siapkan({ lewat: "nomor", config, kini: T("10:00"), hasil });
  await x.l.simpanGrup([{ id: G(1), nama: "Leader Toko IW" }, { id: G(4), nama: "Koordinator Toko IW" }]);
  assert.equal(await x.l.cek(), 1);
  assert.deepEqual(x.kirim.map((k) => k.target), [G(1), G(4)], "grup yang kembar dan yang tidak sah dibuang");
  assert.equal(x.kirim[0].message, x.kirim[1].message, "dua grup membaca isi yang sama");
  assert.match(x.kirim[0].message, /\*Rekap WA Inti Warna\*/);
  assert.notEqual(x.kirim[0].id, x.kirim[1].id);
  assert.match(x.log()[0].teks, /^Laporan jam 10\.00, .*: 1 grup terkirim\. Gagal ke Rekap semua toko ke Koordinator Toko IW: Nomor pengirim bukan anggota grup ini.*\. Dicoba lagi 5 menit lagi$/);
  x.jam.kini += 60e3;
  assert.equal(await x.l.cek(), 0, "belum 5 menit");
  rusak = false;
  x.jam.kini += 5 * 60e3;
  assert.equal(await x.l.cek(), 1);
  assert.deepEqual(x.kirim.map((k) => k.target), [G(1), G(4), G(4)], "grup yang sudah menerima tidak dikirimi lagi");
  assert.equal(x.kirim[1].id, x.kirim[2].id, "percobaan ulang tampil sekali di grup");
  assert.match(x.log()[0].teks, /: 1 grup terkirim$/);
  // Penghubung dinyalakan ulang di jam yang sama: dua-duanya sudah tercatat, dan nama grupnya terbaca lagi dari database.
  const y = siapkan({ lewat: "nomor", db: x.db, config, kini: x.jam.kini + 60e3 });
  await y.l.muat();
  assert.equal(await y.l.cek(), 0);
  assert.equal(y.kirim.length, 0);
  await y.l.tes({ ke: "manajemen", grup: G(4) });
  assert.match(y.log()[0].teks, /^Tes Rekap semua toko ke Koordinator Toko IW: terkirim$/);
});

test("grup tambahan dipasang setelah versi lama mengirim: grup pertama tidak terulang, grup baru menerima", async () => {
  const lama = siapkan({ lewat: "nomor", config: { jam: ["10:00"], grupToko: {} }, kini: T("10:00") });
  assert.equal(await lama.l.cek(), 1);
  assert.deepEqual(Object.keys(lama.db.baca("wtLaporan", "status").terkirim[`${HARI}_10:00`]), ["manajemen"], "tanda grup pertama sama dengan versi sebelumnya");
  const baru = siapkan({ lewat: "nomor", db: lama.db, config: { jam: ["10:00"], grupTambahan: [G(4)], grupToko: {} }, kini: T("10:03") });
  await baru.l.muat();
  assert.equal(await baru.l.cek(), 1);
  assert.deepEqual(baru.kirim.map((k) => k.target), [G(4)]);
  assert.match(baru.log()[0].teks, /: 1 grup terkirim$/);
  // Grup pertama dikosongkan: grup tambahan naik menjadi grup pertama, dan tidak dikirimi dua kali.
  const naik = siapkan({ lewat: "nomor", db: lama.db, config: { jam: ["10:00"], grupManajemen: "", grupTambahan: [G(4)], grupToko: {} }, kini: T("10:04") });
  await naik.l.muat();
  assert.equal(await naik.l.cek(), 0);
});

test("percobaan ulang memakai tanda pesan yang sama, jadi di grup tampil sekali", async () => {
  let n = 0;
  const x = siapkan({ lewat: "nomor", config: { grupToko: {} }, hasil: () => (n++ ? { ok: true } : { ok: false, semua: true, alasan: "WhatsApp belum menjawab" }) });
  assert.equal(await x.l.cek(), 0);
  assert.match(x.log()[0].teks, /Gagal ke Rekap semua toko: WhatsApp belum menjawab\. Dicoba lagi 5 menit lagi/);
  x.jam.kini += 5 * 60e3;
  assert.equal(await x.l.cek(), 1);
  assert.equal(x.kirim[0].id, x.kirim[1].id);
});

test("belum ada WhatsApp toko yang ditautkan: laporan dilewati dan dicatat, bukan dikirim kosong", async () => {
  const x = siapkan({ lewat: "nomor", status: {}, db: dbTiruan({ wtSesi: {} }) });
  assert.equal(await x.l.cek(), 0);
  x.jam.kini += 60e3;
  assert.equal(await x.l.cek(), 0);
  assert.equal(x.kirim.length, 0);
  assert.deepEqual([x.log().length, x.log()[0].lewati], [1, true]);
  assert.match(x.log()[0].teks, /Rekap semua toko, Arifin, Tunas Jaya dilewati karena belum ada WhatsApp toko yang ditautkan/);
  // Satu toko sudah ditautkan: rekapnya dikirim, toko yang belum ditautkan disebut di dalamnya.
  const y = siapkan({ lewat: "nomor", db: dbTiruan({ wtSesi: {} }) });
  assert.equal(await y.l.cek(), 2);
  assert.match(y.kirim[0].message, /Belum ada chat di jam ini: Arifin/);
  assert.match(y.kirim[0].message, /WhatsApp toko belum ditautkan: Tunas Jaya, Al Fatih/);
  assert.match(y.log()[0].teks, /2 grup terkirim\. Tunas Jaya dilewati/);
});

test("tes dan daftar grup lewat nomor pengirim", async () => {
  const x = siapkan({ lewat: "nomor" });
  await x.l.tes({ ke: "manajemen", grup: G(9) });
  await x.l.tes({ ke: "manajemen", grup: G(9) });
  assert.notEqual(x.kirim[0].id, x.kirim[1].id, "tes boleh diulang dan tampil lagi");
  assert.equal(await x.l.ambilGrup(), 7);
  await x.l.tes({ ke: "manajemen", grup: G(8), lewat: "fonnte" });
  assert.equal(x.kirim[2].jalur, "/send", "pilihan di layar yang belum disimpan tetap dipakai");
  x.nomor.kendala = "Nomor pengirim laporan belum ditautkan";
  await assert.rejects(x.l.tes({ ke: "manajemen", grup: G(9) }), /belum ditautkan\./);
  await assert.rejects(x.l.ambilGrup(), /belum ditautkan\./);
});

test("tidak ada kiriman mendadak: dimatikan, belum jamnya, atau baru dinyalakan setelah jamnya lewat", async () => {
  const mati = siapkan({ config: { aktif: false } });
  assert.equal(await mati.l.cek(), 0);
  const baru = siapkan({ config: { diubahAt: T("17:20") }, kini: T("17:25") });
  assert.equal(await baru.l.cek(), 0);
  assert.equal(mati.kirim.length + baru.kirim.length, 0);
});

test("tes dari aplikasi: terkirim ke grup yang dipilih, gagal dijelaskan", async () => {
  const x = siapkan({ config: { aktif: false } });
  assert.deepEqual(await x.l.tes({ ke: "ARIFIN", grup: G(9) }), { ok: true });
  assert.deepEqual([x.kirim.length, x.kirim[0].target], [1, G(9)]);
  assert.match(x.log()[0].teks, /^Tes Arifin: terkirim$/);
  const y = siapkan({ jawab: () => ({ status: false, reason: "request invalid on disconnected device" }) });
  await assert.rejects(y.l.tes({ ke: "manajemen", grup: G(9) }), /Nomor Fonnte sedang tidak tersambung\./);
  await assert.rejects(siapkan({ token: "" }).l.tes({ ke: "manajemen", grup: G(9) }), /Token Fonnte belum diisi/);
});

test("daftar grup: hanya id yang sah, dan tidak memperbarui terlalu sering", async () => {
  const x = siapkan({ jawab: (j) => (j === "/fetch-group" ? { status: true } : { status: true, data: [{ id: G(2), name: "Kru Arifin" }, { id: "bukan-grup", name: "x" }, { id: G(1), name: "" }] }) });
  assert.equal(await x.l.ambilGrup(), 2);
  assert.deepEqual(x.db.baca("wtLaporan", "grup").daftar, [{ id: G(2), nama: "Kru Arifin" }, { id: G(1), nama: "Tanpa nama" }]);
  await x.l.ambilGrup();
  assert.deepEqual(x.kirim.map((k) => k.jalur), ["/fetch-group", "/get-whatsapp-group", "/get-whatsapp-group"]);
});

test("alasan gagal dari Fonnte dibuat mudah dibaca", () => {
  assert.equal(alasanFonnte({ reason: "insufficient quota" }), "Kuota Fonnte habis");
  assert.equal(alasanFonnte({ detail: "token invalid" }), "Token Fonnte salah atau sudah diganti");
  assert.equal(alasanFonnte({ detail: "you have no whatsapp group yet" }), "Nomor Fonnte belum masuk ke grup mana pun");
  assert.equal(alasanFonnte(null), "Fonnte: tidak ada keterangan");
});

/* ---------- rekap pagi ---------- */
const BESOK = "2026-12-23";
const fotoUji = async (svg) => ({ jpeg: Buffer.from(svg.slice(0, 40)), lebar: 1080, tinggi: 900, kecil: Buffer.from("kecil") });
const pagi = (opsi = {}) => siapkan({ lewat: "nomor", kini: T("08:00", BESOK), foto: fotoUji, ...opsi, config: { jam: ["12:00", "17:00"], jamPagi: "08:00", grupTambahan: [G(4)], diubahAt: T("07:00"), ...opsi.config } });

test("rekap pagi: jam 08.00, sekali, hanya ke grup rekap, foto tren dengan keterangan sehari penuh kemarin", async () => {
  assert.deepEqual(jadwalTiba({ ...LAPORAN_AWAL, jamPagi: "08:00" }, SETELAN_AWAL, T("08:00", BESOK)).map((x) => [x.kunci, x.hari]), [[`${BESOK}_harian`, HARI]]);
  assert.deepEqual(jadwalTiba({ ...LAPORAN_AWAL, jamPagi: "08:00" }, SETELAN_AWAL, T("09:30", BESOK)), [], "telat 1,5 jam tidak dikirim lagi");
  assert.deepEqual(jadwalTiba({ ...LAPORAN_AWAL, jamPagi: "12:00" }, SETELAN_AWAL, T("12:00", BESOK)).map((x) => x.kunci), [`${BESOK}_harian`, `${BESOK}_12:00`], "boleh sejam dengan laporan biasa");
  assert.deepEqual(jadwalTiba(LAPORAN_AWAL, SETELAN_AWAL, T("08:00", BESOK)), [], "tidak dikirim selama belum dinyalakan");

  const x = pagi({ kini: T("07:59", BESOK) });
  assert.equal(await x.l.cek(), 0);
  x.jam.kini = T("08:00", BESOK);
  assert.equal(await x.l.cek(), 2);
  assert.deepEqual(x.kirim.map((k) => k.target), [G(1), G(4)], "grup toko tidak menerima rekap pagi");
  const [a, b] = x.kirim;
  assert.match(a.message, /^\*Rekap Harian WA Inti Warna\*\nSelasa, 22 Des 2026, sehari penuh\n\nLeads: 2 customer bertanya\nRata-rata respon: 12 mnt \(target 5 mnt\)\nDari 2 chat customer: 2 dibalas\n/);
  assert.match(a.message, /\n\n\*Per toko\*\nArifin: 1 leads, respon 3 mnt, closing 0\nTunas Jaya: 1 leads, respon 20 mnt, closing 0\n/);
  assert.match(a.message, /\*Rata-rata respon 22 Des 2026\*: 12 mnt$/, "sebelum aplikasi dipakai: hari itu saja");
  assert.equal(/Pak Budi|Bu Sari|62812/.test(a.message), false, "nama dan nomor customer tidak ditulis");
  assert.equal(a.message, b.message, "semua grup membaca isi yang sama");
  assert.deepEqual([a.foto.lebar, a.foto.tinggi, a.foto.kecil.toString()], [1080, 900, "kecil"]);
  assert.match(a.foto.jpeg.toString(), /^<svg xmlns/);
  assert.match(a.id, /^3EB0[0-9A-F]{18}$/);
  assert.notEqual(a.id, b.id);
  assert.match(x.log()[0].teks, /^Rekap pagi jam 08\.00, Rabu, 23 Des 2026: 2 grup terkirim$/);
  x.jam.kini = T("08:01", BESOK);
  assert.equal(await x.l.cek(), 0, "tidak diulang");
  // Laporan jam 12.00 hari itu tetap jalan sendiri, dengan bentuk yang lama.
  x.jam.kini = T("12:00", BESOK);
  assert.equal(await x.l.cek(), 4);
  assert.match(x.kirim[2].message, /^\*Rekap WA Inti Warna\*\nRabu, 23 Des 2026, jam 12\.00\n/);
  assert.equal(x.kirim[2].foto, undefined);
});

test("rekap pagi tanpa gambar: alat gambar rusak atau foto ditolak WhatsApp, teksnya tetap sampai dan dicatat", async () => {
  const rusak = pagi({ foto: async () => { throw new Error("tidak ada alat"); } });
  assert.equal(await rusak.l.cek(), 2);
  assert.deepEqual(rusak.kirim.map((k) => [k.target, !!k.foto]), [[G(1), false], [G(4), false]]);
  assert.match(rusak.kirim[0].message, /^\*Rekap Harian WA Inti Warna\*/);
  assert.match(rusak.log()[0].teks, /: 2 grup terkirim\. Gambar grafiknya tidak bisa dikirim, jadi yang terkirim teksnya saja$/);

  const ditolak = pagi({ hasilFoto: () => ({ ok: false, gambar: true, alasan: "Gambar grafik tidak bisa diunggah ke WhatsApp" }) });
  assert.equal(await ditolak.l.cek(), 2);
  assert.deepEqual(ditolak.kirim.map((k) => !!k.foto), [true, false, true, false], "foto dicoba dulu, lalu teksnya");
  assert.notEqual(ditolak.kirim[0].id, ditolak.kirim[1].id);
  assert.equal(ditolak.log()[0].ok, true);

  // Grupnya sendiri yang bermasalah: tidak diganti teks, dicoba lagi seperti laporan biasa.
  const grup = pagi({ hasilFoto: (g) => (g === G(4) ? { ok: false, alasan: "Nomor pengirim bukan anggota grup ini, atau tidak boleh mengirim ke sini" } : { ok: true }) });
  assert.equal(await grup.l.cek(), 1);
  assert.deepEqual(grup.kirim.map((k) => [k.target, !!k.foto]), [[G(1), true], [G(4), true]]);
  assert.match(grup.log()[0].teks, /1 grup terkirim\. Gagal ke .*bukan anggota grup ini.*Dicoba lagi 5 menit lagi$/);

  // Lewat Fonnte tidak ada jalan untuk foto: teksnya saja.
  const fonnte = pagi({ lewat: "fonnte" });
  assert.equal(await fonnte.l.cek(), 2);
  assert.deepEqual(fonnte.kirim.map((k) => k.jalur), ["/send", "/send"]);
});

test("rekap pagi: keterangan yang terlalu panjang untuk satu foto dikirim sebagai teks sesudah fotonya", async () => {
  const banyak = Array.from({ length: 40 }, (_, i) => ({ kode: `T${String(i).padStart(2, "0")}`, nama: `IW Toko Nomor ${i} Yang Namanya Panjang`, pendek: `Toko Nomor ${i} Panjang`, aktif: true }));
  const isi = Object.fromEntries(banyak.map((t, i) => {
    const at = T("09:00") + i * 60e3;
    const pesan = [{ id: `m${i}`, arah: "masuk", tipe: "teks", teks: "harga cat berapa", at }, { id: `k${i}`, arah: "keluar", tipe: "teks", teks: "Ada", at: at + 60e3 }];
    return [`${t.kode}_${i}`, { toko: t.kode, kontak: `${t.kode}_6281${i}`, nomor: `62810000${i}`, nama: "", namaWa: "", kontakBaru: false, ...hitungSesi(pesan, t, SETELAN_AWAL) }];
  }));
  const x = pagi({ db: dbTiruan({ wtSesi: isi }), config: { grupTambahan: [] }, status: Object.fromEntries(banyak.map((t) => [t.kode, { status: "tersambung" }])) });
  x.l.toko = () => banyak;
  assert.equal(await x.l.cek(), 1);
  assert.deepEqual(x.kirim.map((k) => !!k.foto), [true, false]);
  assert.match(x.kirim[0].message, /^\*Rekap Harian WA Inti Warna\*\nSelasa, 22 Des 2026, sehari penuh\nRinciannya di pesan berikutnya\.$/);
  assert.ok(x.kirim[1].message.length > 1024);
});

test("uji gambar sesudah rekap pagi dinyalakan: dibuat, diunggah, dan rekap kemarin disusun, tanpa mengirim pesan", async () => {
  const mati = pagi({ config: { jamPagi: "" } });
  assert.deepEqual(await mati.l.ujiGambar(), { buat: null, unggah: null, isi: null, muat: null }, "tidak diuji selama rekap pagi mati");
  const x = pagi({ kini: T("10:00", BESOK), foto: async (svg) => ({ ...(await fotoUji(svg)), jpeg: Buffer.from(svg) }) });
  const unggah = [];
  const p = x.l.pengirim();
  x.l.pengirim = () => ({ ...p, ujiUnggah: async (foto) => unggah.push(foto.jpeg.toString()) > 0 });
  assert.deepEqual(await x.l.ujiGambar(), { buat: true, unggah: true, isi: true, muat: true });
  assert.equal(unggah.length, 1);
  assert.match(unggah[0], /width="320"/, "yang diunggah gambar uji yang kecil, bukan rekapnya");
  assert.deepEqual([x.kirim.length, x.log().length], [0, 0], "tidak ada pesan yang dikirim dan tidak ada riwayat kirim");
  await x.l.ujiGambar();
  assert.equal(unggah.length, 1, "cukup sekali");
  const rusak = pagi({ kini: T("10:00", BESOK), foto: async () => { throw new Error("tidak ada alat"); } });
  assert.deepEqual(await rusak.l.ujiGambar(), { buat: false, unggah: null, isi: null, muat: null });
});

test("tes rekap pagi dari aplikasi: foto dan keterangan yang sama dengan kiriman pagi", async () => {
  const x = pagi({ kini: T("10:00", BESOK) });
  await x.l.tes({ ke: "pagi", grup: G(9) });
  assert.deepEqual(x.kirim.map((k) => [k.target, !!k.foto]), [[G(9), true]]);
  assert.match(x.kirim[0].message, /^\*Rekap Harian WA Inti Warna\*\nSelasa, 22 Des 2026, sehari penuh\n/);
  assert.match(x.log()[0].teks, /^Tes Rekap pagi ke grup yang dipilih: terkirim$/);
  await assert.rejects(x.l.tes({ ke: "TIDAKADA", grup: G(9) }), /Tokonya tidak ditemukan/);
});
