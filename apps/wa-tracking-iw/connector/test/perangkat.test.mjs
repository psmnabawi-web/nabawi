import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BukuKontak } from "../src/kontak.mjs";
import { Perangkat } from "../src/perangkat.mjs";
import { HpTiruan, diam, sampai, tunggu, waPesan } from "./bantu/tiruan.mjs";

const TOKO = "628110000001";
const A = "6281234567801";
const HARI = 86400e3;
function siapkan(opsi = {}, { folder = mkdtempSync(join(tmpdir(), "wt-")), tolak = "" } = {}) {
  const hp = opsi instanceof HpTiruan ? opsi : new HpTiruan({ nomor: TOKO, ...opsi });
  const x = { hp, folder, status: [], taut: [], pesan: [], lama: [], grup: [] };
  x.p = new Perangkat("ARIFIN", {
    folder, catat: diam, buku: new BukuKontak({ catat: diam }), sambungan: hp.sambungan,
    waktu: { tenang: 40, riwayat: 15, maksRiwayat: 60, grup: 10, kode: 1 },
    saatPesan: async (d) => void x.pesan.push(...d), saatLama: async (n) => void x.lama.push(...n), saatStatus: (s) => x.status.push(s), saatTaut: (t) => x.taut.push(t),
    saatNomor: () => tolak, saatGrup: (g) => (x.grup = g),
  });
  x.akhir = () => x.status.at(-1);
  return x;
}
async function tertaut(opsi, lain) {
  const x = siapkan(opsi, lain);
  await x.p.mulai({ tautBaru: true });
  await sampai(() => x.akhir()?.status === "tunggu-qr", "QR tampil");
  await x.hp.pindai();
  await sampai(() => x.akhir().status === "tersambung", "tersambung");
  return x;
}

test("tautkan lewat QR: QR tampil, dipindai, lalu tersambung dengan nomor toko", async () => {
  const x = await tertaut();
  assert.deepEqual(x.status.map((s) => s.status), ["menyambung", "tunggu-qr", "menyambung", "tersambung"]);
  assert.deepEqual(x.taut.filter(Boolean), [{ qr: "QR-1" }]);
  assert.equal(x.taut.at(-1), null, "QR dihapus setelah dipakai");
  assert.deepEqual([x.akhir().nomor, x.akhir().nama, x.akhir().galat], [TOKO, "IW Uji", ""]);
  await x.p.berhenti();
});

test("QR yang berganti dikirim ulang tanpa mengubah status", async () => {
  const x = siapkan();
  await x.p.mulai({ tautBaru: true });
  await sampai(() => x.taut.length === 1);
  x.hp.gantiQr("QR-2");
  await tunggu(5);
  assert.deepEqual(x.taut, [{ qr: "QR-1" }, { qr: "QR-2" }]);
  assert.equal(x.status.filter((s) => s.status === "tunggu-qr").length, 1);
  await x.p.berhenti();
});

test("tautkan lewat kode: kodenya untuk nomor yang diketik", async () => {
  const x = siapkan();
  await x.p.mulai({ tautBaru: true, nomorKode: TOKO });
  await sampai(() => x.akhir().status === "tunggu-kode");
  assert.deepEqual([x.hp.kodeUntuk, x.taut.at(-1)], [TOKO, { kode: "ABCD2345" }]);
  await x.hp.pindai();
  await sampai(() => x.akhir().status === "tersambung");
  await x.p.berhenti();
});

test("kode ditolak WhatsApp: pesannya jelas dan tautannya dibuang", async () => {
  const x = siapkan();
  x.hp.tolakKode = true;
  await x.p.mulai({ tautBaru: true, nomorKode: TOKO });
  await sampai(() => x.akhir().status === "belum");
  assert.match(x.akhir().galat, /menolak membuat kode/);
  assert.equal(x.p.adaTautan(), false);
});

for (const [cara, nomorKode, status] of [["QR", "", "tunggu-qr"], ["kode", TOKO, "tunggu-kode"]])
  test(`${cara} habis waktunya sebelum dipakai`, async () => {
    const x = siapkan();
    await x.p.mulai({ tautBaru: true, nomorKode });
    await sampai(() => x.akhir().status === status);
    x.hp.putus(408);
    await sampai(() => x.akhir().status === "belum");
    await tunggu(20);
    assert.match(x.akhir().galat, /habis waktunya/);
    assert.equal(x.status.filter((s) => s.status === "belum").length, 1, "dilaporkan sekali");
    assert.equal(x.p.adaTautan(), false);
  });

for (const [cara, nomorKode, status] of [["QR", "", "tunggu-qr"], ["kode", TOKO, "tunggu-kode"]])
  test(`dibatalkan waktu menunggu ${cara}: kembali ke belum ditautkan, tanpa pesan galat`, async () => {
    const x = siapkan();
    await x.p.mulai({ tautBaru: true, nomorKode });
    await sampai(() => x.akhir().status === status);
    await x.p.lepas("belum");
    await tunggu(20);
    assert.deepEqual([x.akhir().status, x.akhir().galat, x.taut.at(-1), x.p.adaTautan()], ["belum", "", null, false]);
    assert.equal(x.status.filter((s) => s.status === "belum").length, 1, "dilaporkan sekali");
  });

test("server WhatsApp tidak menjawab sebelum QR tampil", async () => {
  const x = siapkan();
  x.hp.offline = true;
  await x.p.mulai({ tautBaru: true });
  await sampai(() => x.akhir().status === "belum");
  await tunggu(20);
  assert.match(x.akhir().galat, /tidak menjawab/);
  assert.equal(x.status.filter((s) => s.status === "belum").length, 1, "dilaporkan sekali");
});

test("nomor yang sudah dipakai toko lain ditolak dan dilepas dari HP", async () => {
  const x = siapkan({}, { tolak: "Nomor ini sudah dipakai Tunas Jaya." });
  await x.p.mulai({ tautBaru: true });
  await sampai(() => x.akhir()?.status === "tunggu-qr");
  await x.hp.pindai();
  await sampai(() => x.akhir().status === "belum");
  assert.deepEqual([x.akhir().galat, x.hp.keluar, x.p.adaTautan()], ["Nomor ini sudah dipakai Tunas Jaya.", 1, false]);
});

test("putus sebentar tidak dilaporkan, putus lama dilaporkan, tersambung lagi dilaporkan", async () => {
  const x = await tertaut();
  const n = x.status.length;
  x.hp.putus(428);
  await tunggu(5);
  x.hp.nyambungLagi();
  await tunggu(70);
  assert.deepEqual(x.status.slice(n).map((s) => s.status), ["tersambung"], "tidak pernah tampil terputus");
  x.hp.putus(428);
  await tunggu(20);
  x.hp.putus(428);
  await sampai(() => x.akhir().status === "menyambung-ulang", "putus lama tampil");
  x.hp.nyambungLagi();
  await sampai(() => x.akhir().status === "tersambung");
  await x.p.berhenti();
});

/* ---------- akun toko: chatnya ditahan sampai tokonya dipastikan ---------- */
const GRUP = [{ id: "1@g.us", subject: "SCM IW", participants: [{ id: "628120000001@s.whatsapp.net" }] }];
async function ditahan(tahan = 5000) {
  const nomor = [];
  const x = siapkan({ grup: GRUP });
  x.p.saatNomor = (d) => (nomor.push(d), "");
  await x.p.mulai({ tautBaru: true, tahan });
  await sampai(() => x.akhir()?.status === "tunggu-qr");
  await x.hp.pindai();
  await sampai(() => x.akhir().status === "tersambung");
  const kini = Date.now();
  x.hp.riwayat([waPesan(A, "ada cat?", kini - 2 * HARI), waPesan("6281234567802", "halo", kini - 60 * HARI)]);
  x.hp.terima(waPesan("6281234567803", "berapa?", kini));
  await tunggu(90); // lebih lama dari waktu riwayat dan grup
  return Object.assign(x, { nomor });
}
const isiPesan = (x) => x.pesan.map((p) => p.nomor).sort();

test("belum dipastikan: tersambung, tetapi chat, nomor lama, dan grupnya belum dicatat", async () => {
  const x = await ditahan();
  assert.deepEqual([x.pesan.length, x.lama.length, x.grup.length, x.p.perluDipastikan()], [0, 0, 0, true]);
  assert.equal(x.p.buku.pernahChat(A), false);
  assert.ok(x.akhir().pastikanSampai > Date.now(), "batas waktunya tampil di aplikasi");
  assert.deepEqual(x.nomor.map((n) => n.sementara), [true], "nomornya baru diperiksa, belum menjadi nomor toko ini");
  await x.p.lepas();
});

test("dipastikan benar: semua yang ditahan dicatat, dan chat berikutnya langsung dicatat", async () => {
  const x = await ditahan();
  x.p.pastikan();
  await sampai(() => x.pesan.length === 2 && x.grup.length === 1, "chat yang ditahan dan grupnya dicatat");
  assert.deepEqual([isiPesan(x), x.lama, x.p.perluDipastikan(), x.akhir().pastikanSampai], [[A, "6281234567803"], ["6281234567802"], false, 0]);
  assert.equal(x.p.buku.pernahChat(A), true);
  assert.deepEqual([x.nomor.length, x.nomor[1].nomor, !!x.nomor[1].sementara], [2, TOKO, false], "sekarang tercatat sebagai nomor toko");
  x.hp.terima(waPesan(A, "jadi beli", Date.now()));
  await sampai(() => x.pesan.length === 3);
  x.p.pastikan(); // tekan dua kali tidak menggandakan
  await tunggu(10);
  assert.equal(x.pesan.length, 3);
  await x.p.berhenti();
});

test("tidak ada yang menjawab: dicatat sendiri setelah waktunya habis", async () => {
  const x = await ditahan(150);
  await sampai(() => x.pesan.length === 2, "dicatat setelah waktunya habis");
  assert.deepEqual([x.p.perluDipastikan(), x.akhir().pastikanSampai], [false, 0]);
  await x.p.berhenti();
});

test("salah toko: dilepas dari HP, tidak ada satu pun chat yang tercatat", async () => {
  const x = await ditahan();
  await x.p.putuskan("belum");
  await tunggu(30);
  assert.deepEqual([x.pesan.length, x.lama.length, x.grup.length, x.hp.keluar, x.p.adaTautan(), x.akhir().status], [0, 0, 0, 1, false, "belum"]);
  // Toko yang benar menautkan sesudahnya: mulai dari kosong.
  await x.p.mulai({ tautBaru: true, tahan: 5000 });
  await sampai(() => x.akhir().status === "tunggu-qr");
  await x.hp.pindai();
  await sampai(() => x.akhir().status === "tersambung");
  x.p.pastikan();
  await sampai(() => x.grup.length === 1);
  assert.equal(x.pesan.length, 0, "chat dari tautan yang salah tidak terbawa");
  await x.p.berhenti();
});

test("penghubung dimatikan sebelum dipastikan: chatnya tetap tercatat, karena WhatsApp tidak mengirim riwayat dua kali", async () => {
  const x = await ditahan();
  await x.p.berhenti();
  assert.deepEqual([isiPesan(x), x.lama], [[A, "6281234567803"], ["6281234567802"]]);
  const y = siapkan(x.hp, { folder: x.folder });
  await y.p.mulai();
  await sampai(() => y.akhir()?.status === "tersambung");
  assert.deepEqual([y.p.perluDipastikan(), "pastikanSampai" in y.akhir()], [false, false]);
  await y.p.berhenti();
});

test("putus sebentar sebelum dipastikan: pertanyaannya tetap ada, dan waktunya tidak mulai dari awal", async () => {
  const x = await ditahan();
  const batas = x.akhir().pastikanSampai;
  x.hp.putus(428);
  await tunggu(5);
  x.hp.nyambungLagi();
  await tunggu(30);
  assert.deepEqual([x.akhir().status, x.akhir().pastikanSampai, x.pesan.length], ["tersambung", batas, 0]);
  x.p.pastikan();
  await sampai(() => x.pesan.length === 2);
  await x.p.berhenti();
});

test("dikeluarkan dari HP: tautan dibuang dan diminta menautkan lagi", async () => {
  const x = await tertaut();
  x.hp.putus(401);
  await sampai(() => x.akhir().status === "dikeluarkan");
  assert.match(x.akhir().galat, /Tautkan lagi/);
  assert.equal(existsSync(join(x.folder, "sesi-ARIFIN.db")), false);
});

test("sambungan diambil alih program lain: berhenti, tidak berebut", async () => {
  const x = await tertaut();
  x.hp.putus(440);
  await sampai(() => x.akhir().status === "kendala");
  assert.equal(x.p.sock, null);
  assert.equal(x.p.adaTautan(), true, "tautannya masih ada, cukup Sambung ulang");
});

test("penghubung dinyalakan ulang: menyambung sendiri tanpa QR", async () => {
  const x = await tertaut();
  await x.p.berhenti();
  const y = siapkan(x.hp, { folder: x.folder });
  await y.p.mulai();
  await sampai(() => y.akhir()?.status === "tersambung");
  assert.deepEqual([y.status.length, y.taut.filter(Boolean).length], [1, 0]);
  await y.p.berhenti();
});

for (const [cara, nomorKode, status] of [["QR", "", "tunggu-qr"], ["kode", TOKO, "tunggu-kode"]])
  test(`mati di tengah menautkan lewat ${cara}: tidak menautkan sendiri dengan data yang belum disetujui HP`, async () => {
    const x = siapkan();
    await x.p.mulai({ tautBaru: true, nomorKode });
    await sampai(() => x.akhir().status === status);
    await x.p.berhenti();
    const y = siapkan(x.hp, { folder: x.folder });
    await y.p.mulai();
    assert.deepEqual([y.akhir().status, y.taut.filter(Boolean).length, y.p.adaTautan()], ["belum", 0, false]);
  });

test("riwayat: yang masih dalam masa baca diproses, yang lebih lama hanya menandai nomor lama", async () => {
  const x = await tertaut();
  const kini = Date.now();
  x.hp.riwayat([waPesan(A, "ada cat?", kini - 2 * HARI), waPesan("6281234567802", "halo", kini - 60 * HARI)], [{ id: `${A}@s.whatsapp.net`, name: "Pak Budi Proyek" }]);
  x.hp.riwayat([waPesan(A, "berapa?", kini - 2 * HARI + 60e3)]);
  await sampai(() => x.pesan.length === 2, "riwayat diproses");
  assert.deepEqual(x.lama, ["6281234567802"]);
  assert.equal(x.p.buku.nama(A).nama, "Pak Budi Proyek");
  assert.equal(x.p.buku.pernahChat(A), true);
  await x.p.berhenti();
});

test("riwayat yang belum sempat diproses tidak hilang saat penghubung dimatikan", async () => {
  const x = await tertaut();
  x.p.waktu.riwayat = 5000;
  x.p.waktu.maksRiwayat = 5000;
  x.hp.riwayat([waPesan(A, "ada cat?", Date.now() - HARI)]);
  await tunggu(5);
  assert.equal(x.pesan.length, 0);
  await x.p.berhenti();
  assert.equal(x.pesan.length, 1);
});

test("chat baru dari nomor tersembunyi dicatat dengan nomor aslinya", async () => {
  const x = await tertaut({ lidKeNomor: { "123456789012345@lid": `${A}@s.whatsapp.net` } });
  x.hp.terima(waPesan("123456789012345@lid", "halo", Date.now(), { nama: "Budi" }), waPesan("120363041234567890@g.us", "grup", Date.now()));
  await sampai(() => x.pesan.length === 1);
  assert.deepEqual([x.pesan[0].nomor, x.pesan[0].lid, x.p.buku.nama(A).namaWa], [A, "lid123456789012345", "Budi"]);
  await x.p.berhenti();
});

test("daftar anggota grup dibaca, nomor tersembunyi dicarikan nomornya", async () => {
  const x = await tertaut({
    lidKeNomor: { "222222222222222@lid": "628120000002@s.whatsapp.net" },
    grup: [{ id: "1@g.us", subject: "SCM IW", participants: [{ id: "111111111111111@lid", phoneNumber: "628120000001@s.whatsapp.net" }, { id: "222222222222222@lid" }, { id: "628110000001:3@s.whatsapp.net" }] }],
  });
  await sampai(() => x.grup.length === 1, "grup dibaca");
  assert.deepEqual(x.grup[0], { id: "1@g.us", nama: "SCM IW", anggota: [["lid111111111111111", "628120000001"], ["lid222222222222222", "628120000002"], ["628110000001"]] });
  await x.p.berhenti();
});

test("putuskan dari aplikasi: keluar dari HP, tautan dan buku kontak dihapus", async () => {
  const x = await tertaut();
  x.p.buku.catatNama(A, { disimpan: "Pak Budi" });
  await x.p.putuskan();
  assert.deepEqual([x.hp.keluar, x.p.adaTautan(), x.p.buku.nama(A).nama], [1, false, ""]);
  assert.deepEqual(x.akhir(), { status: "belum", galat: "", nomor: "", nama: "" });
  assert.equal(x.status.some((s) => s.status === "dikeluarkan"), false, "diputus sendiri, bukan dikeluarkan");
});

test("menautkan lagi membuang tautan lama", async () => {
  const x = await tertaut();
  x.hp.putus(440);
  await sampai(() => x.akhir().status === "kendala");
  await x.p.mulai({ tautBaru: true });
  await sampai(() => x.akhir().status === "tunggu-qr");
  await x.p.lepas("belum");
  assert.equal(x.akhir().status, "belum");
});

test("panggilan masuk yang diangkat di HP toko dicatat sebagai balasan lewat telepon, yang tidak terjawab tidak dicatat", async () => {
  const x = await tertaut({ lidKeNomor: { "123456789012345@lid": "6281234567802@s.whatsapp.net" } });
  const kini = new Date();
  const jid = `${A}:7@s.whatsapp.net`;
  // Berdering lalu diangkat. Kabar "diangkat" tidak membawa nomor penelepon, jadi dicocokkan lewat id panggilan.
  x.hp.panggilan({ id: "P1", status: "offer", from: jid, chatId: `${A}@s.whatsapp.net`, date: kini, isVideo: false, isGroup: false });
  await tunggu(20);
  assert.equal(x.pesan.length, 0, "baru berdering, belum ada yang dicatat");
  x.hp.panggilan({ id: "P1", status: "accept", from: `${TOKO}:3@s.whatsapp.net`, chatId: `${A}@s.whatsapp.net`, date: kini });
  await sampai(() => x.pesan.length === 1);
  assert.deepEqual(
    [x.pesan[0].nomor, x.pesan[0].pesan.id, x.pesan[0].pesan.arah, x.pesan[0].pesan.tipe, x.pesan[0].pesan.teks],
    [A, "telepon-P1", "keluar", "telepon", "Dari customer, diangkat toko"],
  );
  x.hp.panggilan({ id: "P1", status: "accept", chatId: `${A}@s.whatsapp.net`, date: kini }, { id: "P1", status: "terminate", chatId: `${A}@s.whatsapp.net`, date: kini });
  // Tidak terjawab, ditolak, dan dibatalkan penelepon: tidak ada yang dicatat. Begitu juga kabar diangkat tanpa tawaran, dan panggilan grup.
  x.hp.panggilan({ id: "P2", status: "offer", from: jid, date: kini }, { id: "P2", status: "timeout", date: kini }, { id: "P2", status: "accept", date: kini });
  x.hp.panggilan({ id: "P3", status: "offer", from: jid, date: kini }, { id: "P3", status: "reject", date: kini });
  x.hp.panggilan({ id: "P4", status: "offer", from: jid, date: kini }, { id: "P4", status: "terminate", date: kini });
  x.hp.panggilan({ id: "P5", status: "accept", from: jid, date: kini });
  x.hp.panggilan({ id: "P6", status: "offer", from: jid, date: kini, isGroup: true, groupJid: "120363041234567890@g.us" }, { id: "P6", status: "accept", date: kini });
  // Penelepon dengan alamat tersembunyi dicatat dengan nomor aslinya. Video juga dihitung.
  x.hp.panggilan({ id: "P7", status: "offer", from: "123456789012345:2@lid", date: kini, isVideo: true }, { id: "P7", status: "accept", date: kini });
  await sampai(() => x.pesan.length === 2);
  await tunggu(30);
  assert.equal(x.pesan.length, 2);
  assert.deepEqual([x.pesan[1].nomor, x.pesan[1].pesan.teks], ["6281234567802", "Video dari customer, diangkat toko"]);
  assert.deepEqual(x.p.telepon, { masuk: 5, diangkat: 2, catatan: 0 }); // panggilan grup dan kabar tanpa tawaran tidak dihitung
  // Tanpa kabar "diangkat": panggilan yang selesai dengan alasan diangkat di perangkat lain (HP toko) tetap dicatat. Alasan lain tidak.
  x.hp.panggilan({ id: "P8", status: "offer", from: jid, date: kini });
  x.hp.panggilan({ id: "P8", status: "terminate", date: kini, alasan: "accepted_elsewhere" });
  x.hp.panggilan({ id: "P9", status: "offer", from: jid, date: kini });
  x.hp.panggilan({ id: "P9", status: "terminate", date: kini, alasan: "Caller Hung-Up!" });
  await sampai(() => x.pesan.length === 3);
  await tunggu(30);
  assert.deepEqual([x.pesan.length, x.pesan[2].pesan.id, x.pesan[2].pesan.teks], [3, "telepon-P8", "Dari customer, diangkat toko"]);
  assert.deepEqual([x.p.telepon, [...x.p.alasanSelesai]], [{ masuk: 7, diangkat: 3, catatan: 0 }, ["accepted_elsewhere", "callerhung-up"]]);
  // Catatan panggilan yang ikut di chat (dengan lamanya) dibaca lewat jalur pesan biasa.
  x.hp.terima(waPesan(A, "", Date.now(), { isi: { callLogMesssage: { callOutcome: 0, durationSecs: 240 } } }));
  await sampai(() => x.pesan.length === 4);
  assert.deepEqual([x.pesan[3].pesan.tipe, x.pesan[3].pesan.teks, x.p.telepon.catatan], ["telepon", "Dari customer, tersambung 4 mnt", 1]);
  await x.p.berhenti();
});
