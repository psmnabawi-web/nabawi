import test from "node:test";
import assert from "node:assert/strict";
import { proto } from "baileys";
import { bacaPanggilan, bacaPesan, jidDiabaikan, kunciJid } from "../src/pesan.mjs";
import { waPesan } from "./bantu/tiruan.mjs";

const AT = Date.UTC(2026, 11, 22, 3, 0);
const SEKARANG = AT + 3600e3;
const baca = (m, x = {}) => bacaPesan(m, { sekarang: SEKARANG, ...x });
const isi = async (message) => { const r = await baca(waPesan("6281234567801", "", AT, { isi: message })); return r && [r.pesan.tipe, r.pesan.teks]; };

test("grup, status, siaran, saluran, dan bot tidak dibaca", async () => {
  for (const jid of ["120363041234567890@g.us", "status@broadcast", "628123@broadcast", "120363001234@newsletter", "13135550002@c.us", undefined]) assert.equal(jidDiabaikan(jid), true, String(jid));
  assert.equal(jidDiabaikan("6281234567801@s.whatsapp.net"), false);
  assert.equal(jidDiabaikan("123456789012345@lid"), false);
  assert.equal(await baca(waPesan("120363041234567890@g.us", "halo grup", AT)), null);
});

test("nomor dibaca tanpa kode perangkat, nomor yang bukan nomor orang ditolak", () => {
  assert.equal(kunciJid("6281234567801:12@s.whatsapp.net"), "6281234567801");
  assert.equal(kunciJid("123456789012345:3@lid"), "lid123456789012345");
  assert.equal(kunciJid("0@s.whatsapp.net"), "");
  assert.equal(kunciJid("120363041234567890@g.us"), "");
});

test("alamat tersembunyi dicarikan nomor aslinya", async () => {
  const lid = "123456789012345@lid";
  const a = await baca(waPesan(lid, "halo", AT, { alt: "6281234567801@s.whatsapp.net" }));
  assert.deepEqual([a.nomor, a.lid], ["6281234567801", "lid123456789012345"]);
  const b = await baca(waPesan(lid, "halo", AT), { cariNomor: async () => "6281234567802:5@s.whatsapp.net" });
  assert.equal(b.nomor, "6281234567802");
  const c = await baca(waPesan(lid, "halo", AT), { cariNomor: async () => { throw new Error("belum ada"); } });
  assert.deepEqual([c.nomor, c.lid], ["lid123456789012345", "lid123456789012345"]);
});

test("jenis pesan dan teksnya", async () => {
  assert.deepEqual(await isi({ conversation: "ada cat?" }), ["teks", "ada cat?"]);
  assert.deepEqual(await isi({ extendedTextMessage: { text: "https://x" } }), ["teks", "https://x"]);
  assert.deepEqual(await isi({ ephemeralMessage: { message: { extendedTextMessage: { text: "pesan sementara" } } } }), ["teks", "pesan sementara"]);
  assert.deepEqual(await isi({ viewOnceMessageV2: { message: { imageMessage: { caption: "warna ini" } } } }), ["foto", "warna ini"]);
  assert.deepEqual(await isi({ documentWithCaptionMessage: { message: { documentMessage: { fileName: "po.pdf", caption: "PO proyek" } } } }), ["dokumen", "PO proyek"]);
  assert.deepEqual(await isi({ audioMessage: {} }), ["suara", ""]);
  assert.deepEqual(await isi({ stickerMessage: {} }), ["stiker", ""]);
  assert.deepEqual(await isi({ locationMessage: { name: "Rumah", address: "Jl. Riau" } }), ["lokasi", "Rumah, Jl. Riau"]);
  assert.deepEqual(await isi({ editedMessage: { message: { conversation: "2 pail ya" } } }), ["teks", "2 pail ya"], "pesan lama yang pernah diedit, datang dari riwayat");
  assert.deepEqual(await isi({ productMessage: { product: { title: "Cat 20 kg" } } }), ["katalog", "Cat 20 kg"]);
});

test("panggilan yang tersambung dicatat sebagai balasan toko, yang tidak terjawab tidak dicatat", async () => {
  // Bentuk asli dari WhatsApp: lewat encode dan decode, jadi hasil panggilan berupa angka dan lamanya berupa Long.
  const asli = (c) => proto.Message.decode(proto.Message.encode({ callLogMesssage: c }).finish());
  const masuk = await baca(waPesan("6281234567801", "", AT, { isi: asli({ isVideo: false, callOutcome: 0, durationSecs: 240, callType: 0 }), nama: "Budi" }));
  assert.deepEqual([masuk.nomor, masuk.pesan.arah, masuk.pesan.tipe, masuk.pesan.teks, masuk.pesan.at], ["6281234567801", "keluar", "telepon", "Dari customer, tersambung 4 mnt", AT]);
  const keluar = await baca(waPesan("6281234567801", "", AT, { dari: "keluar", isi: asli({ isVideo: true, callOutcome: 0, durationSecs: 50 }) }));
  assert.deepEqual([keluar.pesan.arah, keluar.pesan.teks], ["keluar", "Video dari toko, tersambung 50 dtk"]);
  assert.deepEqual(bacaPanggilan({ callOutcome: 4 }), ["telepon", "Dari customer, diangkat toko"], "diangkat di HP toko, lamanya tidak diketahui");
  assert.deepEqual(bacaPanggilan({ durationSecs: 95 }, true), ["telepon", "Dari toko, tersambung 2 mnt"], "hasil tidak diisi tetapi ada lamanya");
  for (const c of [{ callOutcome: 1 }, { callOutcome: 2 }, { callOutcome: 3, durationSecs: 0 }, { callOutcome: 5 }, { callOutcome: 6 }, { callOutcome: 7 }, {}, { durationSecs: 0 }])
    assert.equal(await isi(asli(c)), null, `tidak tersambung: ${JSON.stringify(c)}`);
});

test("reaksi, hapus, dan edit bukan percakapan", async () => {
  for (const m of [{ reactionMessage: { text: "👍" } }, { protocolMessage: { type: 0 } }, { editedMessage: { message: { protocolMessage: { type: 14, editedMessage: { conversation: "x" } } } } }, { senderKeyDistributionMessage: {} }, { pollUpdateMessage: {} }, {}, null]) assert.equal(await isi(m), null, JSON.stringify(m));
});

test("arah, nama WhatsApp, dan catatan ke diri sendiri", async () => {
  const a = await baca(waPesan("6281234567801", "Ada Pak", AT, { dari: "keluar", nama: "IW Arifin" }));
  assert.equal(a.pesan.arah, "keluar");
  assert.equal(a.namaWa, "", "nama pengirim di pesan keluar adalah nama toko, bukan nama customer");
  assert.equal((await baca(waPesan("6281234567801", "halo", AT, { nama: " Pak Budi " }))).namaWa, "Pak Budi");
  assert.equal(await baca(waPesan("6281234567801", "catatan", AT, { dari: "keluar" }), { sendiri: ["6281234567801"] }), null);
});

test("waktu dari HP yang salah tidak menghasilkan chat dari masa depan, teks panjang dipotong", async () => {
  const depan = await baca(waPesan("6281234567801", "halo", SEKARANG + 86400e3));
  assert.equal(depan.pesan.at, SEKARANG + 60e3);
  const long = await baca({ ...waPesan("6281234567801", "x".repeat(5000), AT), messageTimestamp: { toNumber: () => AT / 1000 } });
  assert.equal(long.pesan.at, AT);
  assert.equal(long.pesan.teks.length, 1500);
});
