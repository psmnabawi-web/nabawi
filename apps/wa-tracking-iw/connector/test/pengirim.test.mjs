import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pengirim } from "../src/pengirim.mjs";
import { HpTiruan, diam, sampai, tunggu, waPesan } from "./bantu/tiruan.mjs";

const NOMOR = "628110000099";
const G = (n) => `12036300000000000${n}@g.us`;
const saya = { id: "998877665544@lid", phoneNumber: `${NOMOR}@s.whatsapp.net` };
const orang = { id: "628120000001@s.whatsapp.net" };
const GRUP = [
  { id: G(1), subject: "  Leader   Toko IW ", participants: [saya, orang] },
  { id: G(2), subject: "Pengumuman IW", announce: true, participants: [saya, { ...orang, admin: "superadmin" }] },
  { id: G(3), subject: "Pengumuman Leader", announce: true, participants: [{ ...saya, admin: "admin" }, orang] },
  { id: G(4), subject: "Komunitas IW", isCommunity: true, participants: [saya] },
];
function siapkan({ folder = mkdtempSync(join(tmpdir(), "wt-")), hp = new HpTiruan({ nomor: NOMOR, lid: "998877665544", grup: GRUP }), tolak = "" } = {}) {
  const x = { hp, folder, status: [], grup: null };
  x.p = new Pengirim({
    folder, catat: diam, sambungan: hp.sambungan, waktu: { tenang: 40, grup: 5, kode: 1 },
    saatStatus: (s) => x.status.push(s), saatTaut: () => {}, saatNomor: () => tolak, saatGrup: async (g) => void (x.grup = g),
  });
  return x;
}
async function tertaut(opsi) {
  const x = siapkan(opsi);
  await x.p.mulai({ tautBaru: true });
  await sampai(() => x.status.at(-1)?.status === "tunggu-qr", "QR tampil");
  await x.hp.pindai();
  await sampai(() => x.status.at(-1).status === "tersambung", "tersambung");
  return x;
}

test("setelah ditautkan, daftar grupnya langsung terbaca: komunitas dilewati, grup khusus admin ditandai", async () => {
  const x = await tertaut();
  await sampai(() => x.grup, "daftar grup");
  assert.deepEqual(x.grup, [{ id: G(1), nama: "Leader Toko IW" }, { id: G(2), nama: "Pengumuman IW", tutup: true }, { id: G(3), nama: "Pengumuman Leader" }]);
  await x.p.berhenti();
});

test("chat yang masuk ke nomor pengirim tidak diproses sama sekali", async () => {
  const x = await tertaut();
  for (const nama of ["messages.upsert", "messaging-history.set", "contacts.upsert", "contacts.update"]) assert.equal(x.hp.sock.ev.listenerCount(nama), 0, nama);
  x.hp.terima(waPesan("628120000001", "harga cat berapa", Date.now()));
  await tunggu(10);
  assert.equal(x.hp.opsi.riwayat, false, "chat lama tidak diunduh");
  await x.p.berhenti();
});

test("kirim ke grup: ditunggu sampai diterima server, dan isinya disimpan untuk anggota yang HP-nya sedang mati", async () => {
  const x = await tertaut();
  const { abaikan, cariPesan } = x.hp.opsi;
  assert.deepEqual([abaikan(G(1)), abaikan("status@broadcast"), abaikan(`${NOMOR}@s.whatsapp.net`)], [true, true, false]);
  assert.deepEqual(await x.p.kirim(G(1), "*Rekap* hari ini", "3EB0AA"), { ok: true });
  assert.deepEqual(x.hp.terkirim, [{ jid: G(1), id: "3EB0AA", teks: "*Rekap* hari ini", dipastikan: true }]);
  assert.deepEqual([abaikan(G(1)), abaikan(G(2))], [false, true], "hanya grup tujuan yang tanda terimanya diproses");
  assert.deepEqual(await cariPesan({ id: "3EB0AA" }), { extendedTextMessage: { text: "*Rekap* hari ini" } });
  assert.equal(await cariPesan({ id: "3EB0BB" }), undefined);
  await x.p.berhenti();
  // Penghubung dinyalakan ulang: catatannya masih ada. Setelah nomornya dilepas, ikut hilang.
  const y = siapkan({ folder: x.folder, hp: x.hp });
  await y.p.mulai();
  await sampai(() => y.p.hidup, "tersambung lagi");
  assert.deepEqual(await y.hp.opsi.cariPesan({ id: "3EB0AA" }), { extendedTextMessage: { text: "*Rekap* hari ini" } });
  await y.p.putuskan();
  assert.equal(existsSync(join(x.folder, "laporan-terkirim.json")), false);
});

test("tidak bisa dikirim: alasannya jelas dan tidak ada yang terkirim", async () => {
  const x = siapkan();
  assert.deepEqual(await x.p.kirim(G(1), "x", "3EB0"), { ok: false, semua: true, alasan: "Nomor pengirim laporan belum ditautkan" });
  const y = await tertaut();
  const alasan = async (grup) => (await y.p.kirim(grup, "x", "3EB0")).alasan;
  assert.match(await alasan(G(9)), /bukan anggota grup ini/);
  assert.match(await alasan(G(2)), /Jadikan nomor pengirim admin grupnya/);
  assert.deepEqual(await y.p.kirim(G(3), "x", "3EB0CC"), { ok: true }, "admin boleh mengirim di grup khusus admin");
  y.hp.tolakKirim = 408;
  assert.deepEqual(await y.p.kirim(G(1), "x", "3EB0"), { ok: false, semua: true, alasan: "WhatsApp belum menjawab" });
  y.hp.tolakKirim = 429;
  assert.match(await alasan(G(1)), /membatasi/);
  y.hp.tolakKirim = 479;
  assert.match(await alasan(G(1)), /WhatsApp menolak \(kode 479\)/);
  assert.equal(y.hp.terkirim.length, 1);
  y.hp.putus(428);
  await sampai(() => !y.p.hidup, "putus");
  assert.equal(y.p.kendala(), "Nomor pengirim laporan sedang tidak tersambung");
  await y.p.berhenti();
});

test("pesan galat menyebut nomor pengirim, bukan HP toko", async () => {
  const x = await tertaut();
  x.hp.putus(401);
  await sampai(() => x.status.at(-1).status === "dikeluarkan");
  assert.equal(x.status.at(-1).galat, "Tautan dilepas dari HP nomor pengirim atau oleh WhatsApp. Tautkan lagi untuk mengirim laporan lagi.");
  assert.equal(x.p.kendala(), "Nomor pengirim laporan belum ditautkan");
});
