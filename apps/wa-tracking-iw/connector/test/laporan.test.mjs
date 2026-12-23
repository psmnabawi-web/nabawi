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
function siapkan({ config = {}, kini = T("17:15"), token = "TOKEN-UJI", jawab = () => ({ status: true }), db } = {}) {
  const d = db || dbTiruan({ wtSesi: sesiDb(), wtRahasia: token ? { fonnte: { token } } : {} });
  const jam = { kini };
  const kirim = [];
  const l = new Laporan({
    db: d, catat: diam, setelan: () => SETELAN_AWAL, toko: () => toko, perangkat: () => ({ ARIFIN: { status: "tersambung" } }),
    daftar: () => ({ isi: {}, customer: {}, tokoIw: {}, grup: {}, multi: {} }), jam: () => jam.kini, tidur: async () => {},
    panggil: async (t, jalur, isi = {}) => { kirim.push({ t, jalur, ...isi }); return jawab(jalur, isi, kirim.length); },
  });
  l.config = { ...LAPORAN_AWAL, aktif: true, grupManajemen: G(1), grupToko: { ARIFIN: G(2), TJ: G(3) }, diubahAt: T("08:00"), ...config };
  return { l, db: d, jam, kirim, log: () => d.baca("wtLaporan", "status")?.log || [] };
}

test("jadwal harian dan per waktu", () => {
  const c = { ...LAPORAN_AWAL, jam: "17:15" };
  assert.deepEqual(jadwalTiba(c, SETELAN_AWAL, T("17:14")), []);
  assert.deepEqual(jadwalTiba(c, SETELAN_AWAL, T("17:15")).map((x) => x.kunci), [`${HARI}_harian`]);
  assert.deepEqual(jadwalTiba(c, SETELAN_AWAL, T("20:15")), [], "telat lebih dari 3 jam tidak dikirim");
  assert.deepEqual(jadwalTiba({ ...c, jam: "23:30" }, SETELAN_AWAL, T("00:20", "2026-12-23")).map((x) => x.kunci), [`${HARI}_harian`], "lewat tengah malam tetap laporan hari sebelumnya");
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
  assert.match(arifin, /Bulan ini sampai 22 Des: 2 leads/, "bulan lalu tidak ikut");
  assert.match(tj, /WhatsApp toko sedang tidak tersambung/);
  assert.equal(/628123/.test(x.kirim.map((k) => k.message).join()), false, "nomor customer tidak pernah utuh");
  x.jam.kini += 60e3;
  assert.equal(await x.l.cek(), 0, "menit berikutnya tidak dikirim lagi");
  assert.deepEqual([x.log().length, x.log()[0].ok, x.log()[0].teks], [1, true, "Laporan Selasa, 22 Des 2026: 3 grup terkirim"]);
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
  assert.match(x.log()[0].teks, /Gagal ke Manajemen, Arifin, Tunas Jaya: Token Fonnte salah atau sudah diganti\. Tidak dicoba lagi/);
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
  assert.match(x.log()[0].teks, /Tes laporan Arifin: terkirim/);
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
