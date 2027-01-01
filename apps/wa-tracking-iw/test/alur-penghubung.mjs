// Uji penghubung WhatsApp yang sebenarnya bersama aplikasi web di browser, memakai emulator login dan database di komputer ini.
// Yang ditiru hanya WhatsApp (HP toko) dan Fonnte. Semua nomor dan nama di sini karangan.
//   npm --prefix web run build
//   npx firebase emulators:exec --only auth,firestore --project demo-wa-iw "node test/alur-penghubung.mjs"
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AUTH, akunAuth, bacaDok, bacaKoleksi, kosongkan, sajikan, tulisDok, PROYEK } from "./bantu/emulator.mjs";
import { HpTiruan, sampai, tunggu, waPesan } from "../connector/test/bantu/tiruan.mjs";
import { buatCatatan } from "../connector/src/catat.mjs";
import { jalankan } from "../connector/src/penghubung.mjs";
import { wib } from "../shared/engine.mjs";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, "jalankan lewat firebase emulators:exec");
const { chromium } = createRequire(import.meta.url)("playwright");
const PORT = Number(process.env.PORT_UJI || 4330);
const URL_APP = `http://127.0.0.1:${PORT}`;
const FOTO = process.env.FOTO || "";
if (FOTO) mkdirSync(FOTO, { recursive: true });
const acak = () => `Uji${Math.random().toString(36).slice(2, 10)}7a`;
const KODE = `uji${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
const MENIT = 60e3;
const HARI = 24 * 60 * MENIT;

let n = 0;
const lulus = (t) => console.log(`${String(++n).padStart(2)}. ${t}`);
const galat = [];

/* ---------- WhatsApp dan Fonnte tiruan ---------- */
const NO = {
  arifin: "628110000001", tj: "628110000002", hr: "628110000008", pengirim: "628110000099",
  lina: "6281234500021", beni: "6281234500022",
  dewi: "6281234500001", rani: "6281234500002", sari: "6281234500003", tukang: "6281234500004", sapa: "6281234500005", jalan: "6281234500006", lama: "6281234500007", baru: "6281234500008", andi: "6281234500010", rutin: "6281234500011",
};
const LID_BARU = "123456789012345@lid";
const GRUP = { leader: "120363000000000021@g.us", kru: "120363000000000022@g.us", umum: "120363000000000023@g.us", fonnte: "120363000000000031@g.us" };
const anggotaGrup = (...n) => n.map((x) => ({ id: `${x}@s.whatsapp.net` }));
const hp = {
  ARIFIN: new HpTiruan({
    nomor: NO.arifin, lid: "900000000000001", nama: "Inti Warna Arifin", lidKeNomor: { [LID_BARU]: `${NO.baru}@s.whatsapp.net` },
    grup: [
      { id: "120363000000000011@g.us", subject: "SCM IW", participants: [NO.andi, NO.arifin].map((x) => ({ id: `${x}@s.whatsapp.net` })) },
      { id: "120363000000000012@g.us", subject: "Tukang Langganan IW", participants: [NO.tukang, NO.arifin].map((x) => ({ id: `${x}@s.whatsapp.net` })) },
    ],
  }),
  TJ: new HpTiruan({ nomor: NO.tj, nama: "Tunas Jaya" }),
  AF: new HpTiruan({ nomor: NO.arifin, nama: "Inti Warna Arifin" }),
  // Nomor lain yang khusus mengirim laporan. Mula-mula HP-nya memakai nomor toko, yang harus ditolak.
  _pengirim: new HpTiruan({
    nomor: NO.arifin, nama: "Laporan IW",
    grup: [
      { id: GRUP.umum, subject: "Pengumuman Leader Regional", announce: true, participants: anggotaGrup(NO.pengirim, NO.andi) },
      { id: GRUP.kru, subject: "Kru Arifin", participants: anggotaGrup(NO.pengirim, NO.dewi) },
      { id: GRUP.leader, subject: "Leader Toko IW", participants: anggotaGrup(NO.pengirim, NO.andi, NO.dewi) },
    ],
  }),
};
const fonnte = [];
const panggilFonnte = async (token, jalur, isi = {}) => {
  fonnte.push({ token, jalur, ...isi });
  if (token !== "token-uji-emulator") return { status: false, reason: "invalid token" };
  if (jalur === "/get-whatsapp-group") return { status: true, data: [{ id: GRUP.fonnte, name: "Manajemen IW" }, { id: "120363000000000032@g.us", name: "Kru Tunas Jaya" }] };
  return { status: true };
};
const log = [];
const catat = buatCatatan({ level: "debug", tujuan: { write: (x) => log.push(x) } });
const nyala = (folder) =>
  jalankan({
    env: { FIREBASE_PROJECT: PROYEK, DATA_DIR: folder }, catat, panggilFonnte, sambungan: (x) => hp[x.kode].sambungan(x), saatMati: (alasan) => log.push(`MATI ${alasan}`),
    waktu: { denyut: 1500, menit: 1000, ulangi: 500, antarToko: 20, internal: 150, tulis: 200, antarGrup: 20, perangkat: { tenang: 1500, riwayat: 250, maksRiwayat: 2000, grup: 300, kode: 20 } },
  });

await kosongkan();
await tulisDok("wtAwal", "admin", { hash: createHash("sha256").update(KODE).digest("hex"), dipakai: false });
const server = await sajikan(new URL("../web/dist", import.meta.url).pathname, PORT, {
  tambahan: { "/konfigurasi.json": { apiKey: "uji", projectId: PROYEK, authDomain: "uji.localhost", emulator: { auth: AUTH, firestore: ["127.0.0.1", 8080] } } },
});
const browser = await chromium.launch();

async function layar({ lebar = 1366, tinggi = 900, nama = "", sentuh = false } = {}) {
  const p = await (await browser.newContext({ viewport: { width: lebar, height: tinggi }, ...(sentuh ? { isMobile: true, hasTouch: true } : {}) })).newPage();
  p.on("console", (m) => m.type() === "error" && !/status of 400|cleardot/.test(m.text() + m.location().url) && galat.push(`${nama}: ${m.text()}`));
  p.on("pageerror", (e) => galat.push(`${nama}: PAGEERROR ${e.message}`));
  p.setDefaultTimeout(15000);
  return p;
}
const foto = async (p, nama) => FOTO && (await p.waitForTimeout(400), p.screenshot({ path: `${FOTO}/${nama}.png` }));
const roti = (p, teks) => p.locator("#akar-toast .toast", { hasText: teks }).first().waitFor();
const buka = async (p, h) => { await p.evaluate((x) => (location.hash = x), h); await p.waitForFunction((x) => document.querySelector(`[data-menu="${x}"]`)?.getAttribute("aria-current") === "page", h); await p.waitForTimeout(150); };
const jumlah = async (p, jenis) => Number((await p.textContent(`#isi [data-jumlah="${jenis}"]`)).replace(/\./g, ""));
const jumlahSemua = async (p) => ({ customer: await jumlah(p, "customer"), cek: await jumlah(p, "cek"), internal: await jumlah(p, "internal") });
const tutupSapa = async (p) => { const b = p.locator("#akar-modal .btn[data-tutup]").first(); await b.waitFor({ timeout: 4000 }).catch(() => {}); if (await b.count()) await b.click().catch(() => {}); };
async function samaDi(p, harap, ket) {
  let ada;
  await sampai(async () => { ada = await jumlahSemua(p); return JSON.stringify(ada) === JSON.stringify(harap); }, ket, 12000).catch(() => assert.deepEqual(ada, harap, ket));
}
async function masuk(p, u, s) {
  await p.goto(URL_APP);
  await p.fill('[name="username"]', u);
  await p.fill('[name="sandi"]', s);
  await p.click(".btn-utama");
}

const folder = mkdtempSync(join(tmpdir(), "wt-hub-"));
let hub;
let kode = 0;
try {
  /* ---------- menyala sebelum aplikasinya dipakai ---------- */
  hub = await nyala(folder);
  await sampai(async () => (await bacaDok("wtPerangkat", "_penghubung"))?.versi, "lapor menyala");
  assert.equal(hub.toko.size, 0);
  await assert.rejects(nyala(mkdtempSync(join(tmpdir(), "wt-hub2-"))), /Penghubung lain masih menyala/);
  lulus("Penghubung menyala walaupun toko belum ada, dan penghubung kedua di mesin lain ditolak");

  const a = await layar({ nama: "admin" });
  const sandiAdmin = acak();
  await a.goto(`${URL_APP}/#mulai-${KODE}`);
  for (const [k, v] of [["nama", "Pemilik Uji"], ["username", "pemilik.uji"], ["baru", sandiAdmin], ["ulang", sandiAdmin]]) await a.fill(`[name="${k}"]`, v);
  await a.click(".btn-utama");
  await a.waitForSelector(".atas");
  await tutupSapa(a);
  await sampai(() => hub.toko.size === 10, "10 toko terbaca penghubung");
  await buka(a, "whatsapp");
  await a.locator("#w-hub", { hasText: "0 dari 10 toko tersambung" }).waitFor();
  assert.equal(await a.locator('[data-aksi="taut"]:not([disabled])').count(), 10);
  lulus("Admin pertama dibuat, 10 toko langsung terbaca penghubung, tombol Tautkan aktif");

  /* ---------- riwayat chat di HP toko ---------- */
  const kini = Date.now();
  // Semua chat riwayat jatuh di jam buka kemarin, supaya hasilnya sama jam berapa pun uji ini dijalankan.
  const kemarin = Date.parse(`${wib(kini - HARI).tanggal}T10:00:00+07:00`);
  const riwayat = [
    waPesan(NO.dewi, "bon tadi sudah disetor?", kemarin - HARI, { nama: "Dewi" }),
    waPesan(NO.dewi, "sudah kak", kemarin - HARI + 2 * MENIT, { dari: "keluar" }),
    waPesan(NO.rani, "thinner masih ada berapa?", kemarin, { nama: "Rani" }),
    waPesan(NO.andi, "besok pagi saya kirim ya", kemarin + 5 * MENIT, { nama: "Andi" }),
    waPesan(NO.sari, "harga cat dasar berapa?", kemarin + 10 * MENIT, { nama: "Sari" }),
    waPesan(NO.sari, "Selamat pagi Bu, di Inti Warna 350 ribu 1 pail", kemarin + 14 * MENIT, { dari: "keluar" }),
    waPesan(NO.tukang, "ada warna putih tulang?", kemarin + 20 * MENIT, { nama: "Pak Tono" }),
    waPesan(NO.sapa, "halo", kemarin + 30 * MENIT, { nama: "Joko" }),
    waPesan(NO.jalan, "surat jalan sudah dikirim?", kemarin + 40 * MENIT, { nama: "Hendra" }),
    waPesan(NO.tj, "mutasi barang ya", kemarin + 50 * MENIT, { nama: "Tunas Jaya" }),
    waPesan(NO.lama, "halo", kini - 60 * HARI, { nama: "Bu Wati" }),
    waPesan(NO.lama, "cat tembok ready?", kemarin + 60 * MENIT, { nama: "Bu Wati" }),
    waPesan("120363000000000012@g.us", "chat grup tidak dibaca", kemarin, { nama: "Pak Tono" }),
    waPesan("status@broadcast", "status tidak dibaca", kemarin, { nama: "Sari" }),
  ];
  const kontak = [{ id: `${NO.dewi}@s.whatsapp.net`, name: "Kru Dewi" }, { id: `${NO.rani}@s.whatsapp.net`, name: "SCM Rani" }, { id: `${NO.sari}@s.whatsapp.net`, name: "Bu Sari" }];

  /* ---------- tautkan lewat QR ---------- */
  const kartu = (nama) => a.locator("#w-daftar .alat").filter({ has: a.locator(".alat-atas b", { hasText: nama }) });
  await kartu("IW Arifin Ahmad").locator('[data-aksi="taut"]').click();
  await a.click('[data-cara="qr"]');
  await a.waitForSelector("#akar-modal .qr svg");
  await foto(a, "h01-qr");
  assert.equal((await bacaDok("wtTaut", "ARIFIN")).qr, "QR-1");
  await hp.ARIFIN.pindai();
  await a.locator("#akar-modal", { hasText: "tersambung" }).locator(".btn[data-tutup]").waitFor();
  await foto(a, "h02-tersambung");
  hp.ARIFIN.riwayat(riwayat.slice(0, 8), kontak);
  await tunggu(60);
  hp.ARIFIN.riwayat(riwayat.slice(8));
  await a.click("#akar-modal .btn-utama[data-tutup]");
  await kartu("IW Arifin Ahmad").locator("text=Tersambung").first().waitFor();
  await sampai(async () => !(await bacaDok("wtTaut", "ARIFIN")), "QR dihapus dari database");
  lulus("QR dari penghubung tampil di browser, dipindai HP toko, status berubah jadi tersambung, QR langsung dihapus");

  await buka(a, "leads");
  await samaDi(a, { customer: 4, cek: 2, internal: 3 }, "riwayat 30 hari terpisah");
  let sesi = await bacaKoleksi("wtSesi");
  assert.equal(sesi.length, 9, "chat grup, status, dan chat 60 hari lalu tidak ikut");
  const punya = (nomor) => sesi.filter((s) => s.nomor === nomor);
  assert.deepEqual([punya(NO.sari)[0].respon, punya(NO.sari)[0].nama, punya(NO.sari)[0].namaWa, punya(NO.sari)[0].kontakBaru, punya(NO.sari)[0].salam], [240, "Bu Sari", "Sari", true, true]);
  assert.equal(punya(NO.lama)[0].kontakBaru, false, "sudah pernah chat 60 hari lalu, jadi bukan nomor baru");
  await foto(a, "h03-leads");
  lulus("Riwayat chat dibaca: 4 customer, 2 perlu dicek, 3 internal (kru, SCM dari nama kontak, SCM dari anggota grup)");

  await buka(a, "nomor");
  await a.locator("#n-grup .grup-baris", { hasText: "SCM IW" }).waitFor();
  assert.equal(await a.locator("#n-grup .grup-baris", { hasText: "SCM IW" }).locator("input").isChecked(), true);
  assert.equal(await a.locator("#n-grup .grup-baris", { hasText: "Tukang Langganan IW" }).locator("input").isChecked(), false);
  await foto(a, "h04-grup");
  lulus("Grup dari HP toko tampil di Nomor Internal: SCM IW dianggap internal, grup tukang langganan tidak");

  /* ---------- tautkan lewat kode ---------- */
  await buka(a, "whatsapp");
  await kartu("Tunas Jaya").locator('[data-aksi="taut"]').click();
  await a.click('[data-cara="kode"]');
  await a.fill("#t-nomor input", "0811 0000 002");
  await a.click("#t-lanjut button");
  await a.locator("#akar-modal .kode-taut", { hasText: "ABCD-2345" }).waitFor();
  assert.equal(hp.TJ.kodeUntuk, NO.tj);
  await foto(a, "h05-kode");
  await hp.TJ.pindai();
  await a.click("#akar-modal .btn-utama[data-tutup]");
  await buka(a, "leads");
  await samaDi(a, { customer: 4, cek: 1, internal: 4 }, "nomor toko Tunas Jaya pindah ke internal");
  lulus("Tautkan lewat kode berhasil. Begitu Tunas Jaya tersambung, chat dari nomornya di toko lain otomatis jadi internal");

  await buka(a, "whatsapp");
  await kartu("Al Fatih").locator('[data-aksi="taut"]').click();
  await a.click('[data-cara="qr"]');
  await a.waitForSelector("#akar-modal .qr svg");
  await hp.AF.pindai();
  await a.locator("#akar-modal .kosong", { hasText: "Nomor ini sudah dipakai IW Arifin Ahmad" }).waitFor();
  assert.equal(hp.AF.keluar, 1, "dilepas juga dari HP");
  assert.equal(await kartu("Al Fatih").locator('[data-aksi="sambung"]').count(), 0, "tidak ada tautan yang bisa disambung ulang");
  await foto(a, "h06-nomor-kembar");
  await a.keyboard.press("Escape");
  lulus("Satu nomor untuk dua toko ditolak dengan pesan yang jelas");

  /* ---------- chat langsung ---------- */
  await buka(a, "leads");
  hp.ARIFIN.terima(waPesan(LID_BARU, "mau pesan 3 pail nippon", Date.now() - 3 * MENIT, { nama: "Pak Doni", id: "LANGSUNG-1" }));
  await samaDi(a, { customer: 5, cek: 1, internal: 4 }, "chat baru tampil");
  hp.ARIFIN.terima(waPesan(LID_BARU, "Siap Pak, totalnya 1.050.000 -Kepala", Date.now() - MENIT, { dari: "keluar" }), waPesan(LID_BARU, "mau pesan 3 pail nippon", Date.now() - 3 * MENIT, { nama: "Pak Doni", id: "LANGSUNG-1" }));
  const doni = await sampai(async () => (await bacaKoleksi("wtSesi")).find((s) => s.nomor === NO.baru && s.nKeluar === 1), "balasan tercatat");
  assert.deepEqual([doni.nMasuk, doni.suhu, doni.ajak, doni.kontakBaru, doni.nama], [1, "hot", true, true, "Pak Doni"], "nomor tersembunyi dikenali, pesan kembar tidak dihitung dua kali");
  await a.fill('[name="cari"]', "Doni");
  await a.click(`#l-tabel [data-buka="${doni.id}"] .tautan-baris`);
  await a.locator("#r-chat .gelembung", { hasText: "mau pesan 3 pail nippon" }).waitFor();
  await a.locator("#r-fakta", { hasText: "Sesuai, paling lama 5 menit" }).waitFor();
  await foto(a, "h07-chat-langsung");
  await a.locator('#r-hasil [name="hasil"][value="closing"]').check({ force: true });
  await a.fill('#r-hasil [name="nilai"]', "1050000");
  await a.click("#r-hasil .btn-utama");
  await roti(a, "ditandai closing");
  hp.ARIFIN.terima(waPesan(LID_BARU, "sudah transfer ya", Date.now(), { nama: "Pak Doni" }));
  const setelah = await sampai(async () => { const s = await bacaDok("wtSesi", doni.id); return s.nMasuk === 2 && s; }, "chat sesudah closing");
  assert.deepEqual([setelah.hasil, setelah.nilai, setelah.ditandaiOleh, setelah.indikasi], ["closing", 1050000, "Pemilik Uji", true]);
  lulus("Chat baru tampil dalam hitungan detik, dan hasil closing dari orang tidak tertimpa chat berikutnya");

  /* ---------- customer bertanya lalu menelepon, toko mengangkat ---------- */
  hp.ARIFIN.terima(waPesan(LID_BARU, "kak ongkir ke Rumbai berapa ya?", Date.now(), { nama: "Pak Doni" }));
  await sampai(async () => (await bacaDok("wtSesi", doni.id)).menunggu === true, "customer menunggu balasan");
  // Berdering saja belum dihitung. Begitu diangkat di HP toko, chatnya terhitung dibalas lewat telepon.
  hp.ARIFIN.panggilan({ id: "TEL-1", status: "offer", from: LID_BARU, date: new Date(), isVideo: false });
  await tunggu(300);
  assert.equal((await bacaDok("wtSesi", doni.id)).menunggu, true);
  hp.ARIFIN.panggilan({ id: "TEL-1", status: "accept", date: new Date() });
  const ditelepon = await sampai(async () => { const s = await bacaDok("wtSesi", doni.id); return s.telepon === true && s; }, "telepon yang diangkat tercatat");
  assert.deepEqual([ditelepon.menunggu, ditelepon.nMasuk, ditelepon.hasil, ditelepon.teksAkhir], [false, 3, "closing", "[Telepon] Dari customer, diangkat toko"]);
  await a.locator("#r-chat .gelembung.keluar", { hasText: "Dari customer, diangkat toko" }).locator("time", { hasText: "Dijawab lewat telepon" }).waitFor();
  await foto(a, "h07b-dijawab-lewat-telepon");
  // Panggilan tidak terjawab dari nomor lain tidak membuat chat apa pun.
  const sebelumTelepon = (await bacaKoleksi("wtSesi")).length;
  hp.ARIFIN.panggilan({ id: "TEL-2", status: "offer", from: "6281299990000@s.whatsapp.net", date: new Date() }, { id: "TEL-2", status: "timeout", date: new Date() });
  hp.ARIFIN.panggilan({ id: "TEL-3", status: "offer", from: "6281299990001@s.whatsapp.net", date: new Date() }, { id: "TEL-3", status: "accept", date: new Date() });
  await tunggu(500);
  assert.equal((await bacaKoleksi("wtSesi")).length, sebelumTelepon, "telepon tanpa chat tidak membuka chat baru");
  await a.locator("#akar-modal [data-tutup]").first().click();
  await a.fill('[name="cari"]', "");
  lulus("Customer bertanya lalu menelepon dan diangkat: chatnya langsung terhitung dibalas lewat telepon. Telepon tanpa chat tidak membuka chat baru");

  /* ---------- nama kontak diganti jadi internal ---------- */
  hp.ARIFIN.sock.ev.emit("contacts.upsert", [{ id: `${NO.sapa}@s.whatsapp.net`, name: "Gudang IW Joko" }]);
  await samaDi(a, { customer: 4, cek: 1, internal: 5 }, "nama kontak baru dibaca");
  lulus("Kontak disimpan di HP toko sebagai \"Gudang IW Joko\": chat lamanya langsung pindah ke internal");

  /* ---------- perintah admin ---------- */
  await buka(a, "pengguna");
  await a.click("[data-tambah]");
  await a.fill('#akar-modal [name="nama"]', "Kepala Arifin");
  await a.fill('#akar-modal [name="username"]', "kepala.arifin");
  await a.locator('#akar-modal [name="peran"][value="leader"]').check({ force: true });
  await a.locator('#akar-modal [name="toko"][value="ARIFIN"]').check({ force: true });
  const sandi1 = await a.inputValue('#akar-modal [name="sandi"]');
  await a.click("#akar-modal .btn-utama");
  await a.locator("#akar-modal h2", { hasText: "Akun siap dipakai" }).waitFor();
  await a.click("#akar-modal .btn-utama[data-tutup]");
  const k = await layar({ nama: "kepala", lebar: 390, tinggi: 844 });
  const mulaiPakai = async (sandi) => {
    await masuk(k, "kepala.arifin", sandi);
    await k.locator("h1", { hasText: "Buat kata sandi baru" }).waitFor();
    const baru = acak();
    await k.fill('[name="baru"]', baru);
    await k.fill('[name="ulang"]', baru);
    await k.click(".btn-utama");
    await k.waitForSelector(".atas");
    return baru;
  };
  const sandiLama = await mulaiPakai(sandi1);
  await tutupSapa(k);
  await buka(k, "whatsapp");
  await k.locator("#w-hub", { hasText: "1 dari 1 toko tersambung" }).waitFor();
  assert.equal(await k.locator("#w-daftar .alat").count(), 1);
  await foto(k, "h08-kepala-toko-hp");
  const barisUser = a.locator("#p-isi tr", { hasText: "kepala.arifin" });
  await barisUser.locator("[data-reset]").click();
  await a.click("[data-ya]");
  await a.locator("#akar-modal h2", { hasText: "Akun siap dipakai" }).waitFor();
  const sandi2 = (await a.textContent("#akar-modal .pratinjau")).match(/Kata sandi awal: (\S+)/)[1];
  await a.click("#akar-modal .btn-utama[data-tutup]");
  await k.locator(".salah", { hasText: "direset admin" }).waitFor();
  await masuk(k, "kepala.arifin", sandiLama);
  await k.locator(".salah", { hasText: "Username atau kata sandi salah" }).waitFor();
  await mulaiPakai(sandi2);
  const perintah = await bacaKoleksi("wtPerintah");
  assert.equal(JSON.stringify(perintah).includes(sandi2), false, "kata sandi sementara tidak tertinggal di database");
  assert.equal(log.join("").includes(sandi2), false, "dan tidak tertulis di catatan kerja");
  await barisUser.locator("[data-hapus]").click();
  await a.click("[data-ya]");
  await roti(a, "dihapus");
  await k.waitForSelector('[name="username"]');
  assert.deepEqual([(await akunAuth()).length, (await bacaKoleksi("wtPengguna")).length], [1, 1]);
  await k.context().close();
  lulus("Reset sandi dan hapus akun dijalankan penghubung: sandi lama mati, sandi sementara tidak tersimpan di mana pun");

  await buka(a, "pengaturan");
  await a.fill('[name="jamBuka"]', "07:00");
  await a.click("text=Simpan target dan waktu");
  await roti(a, "Pengaturan disimpan");
  await sampai(() => hub.gudang.menunggu() === 0);
  await a.locator("[data-hitung], button:has-text('Hitung ulang')").first().click();
  if (await a.locator("[data-ya]").count()) await a.click("[data-ya]");
  await roti(a, "10");
  lulus("Hitung ulang dijalankan dari Pengaturan untuk 10 sesi");

  /* ---------- laporan grup ---------- */
  const bukaLaporan = async () => { await a.evaluate(() => (location.hash = "pengaturan/laporan")); await a.waitForSelector("#l-siap li"); };
  const siapPengirim = a.locator("#l-siap li").first();
  /** Jam di laporan mengikuti menit saat dikirim, jadi tidak ikut dibandingkan. */
  const samakan = (t) => t.replace(/\*/g, "").replace(/\d\d\.\d\d/g, "jj.mm");
  // Tokonya sudah tersambung, nomor pengirimnya belum: aplikasi harus bilang sendiri bahwa laporannya belum jalan.
  const belumJalan = a.locator("#isi .peringatan", { hasText: "Laporan otomatis ke grup belum jalan" });
  await buka(a, "whatsapp");
  await belumJalan.filter({ hasText: "Nomor pengirimnya belum ditautkan" }).waitFor();
  await foto(a, "h08b-laporan-belum-jalan");
  await buka(a, "beranda");
  await belumJalan.locator("a").click();
  await a.locator("#l-siap", { hasText: "Belum lengkap" }).waitFor();
  await a.locator("#p-teks", { hasText: "Leads: 1 customer bertanya" }).waitFor();
  await foto(a, "h09-laporan-baru");
  await a.click('[data-lipat="cara"] summary');
  await a.locator('[name="lewat"][value="fonnte"]').check({ force: true });
  await a.fill("#l-token", "token-uji-emulator");
  await a.click("[data-token]");
  await roti(a, "Token disimpan");
  await a.click("[data-grup]");
  await roti(a, "2 grup ditemukan");
  await a.selectOption('[name="g-manajemen"]', GRUP.fonnte);
  await a.click("[data-tes]");
  await a.click("[data-ya]");
  await roti(a, "Terkirim ke Manajemen IW");
  const tesFonnte = fonnte.filter((x) => x.jalur === "/send").at(-1);
  assert.equal(tesFonnte.target, GRUP.fonnte);
  assert.match(tesFonnte.message, /\*Rekap WA Inti Warna\*/);
  assert.equal((await bacaDok("wtLaporan", "config")).lewat, undefined, "pilihan di layar tidak tersimpan sebelum ditekan Simpan");
  lulus("Laporan lewat Fonnte tetap bisa dipakai: token tersimpan di server, daftar grup terbaca, tes terkirim");

  /* ---------- nomor pengirim laporan ---------- */
  await a.reload();
  await a.waitForSelector("#l-siap li"); // alamatnya langsung ke bagian Laporan grup
  await siapPengirim.locator('[data-wa="taut"]').click();
  await a.locator("#akar-modal .dialog", { hasText: "bukan nomor WhatsApp toko" }).waitFor();
  await a.click('[data-cara="qr"]');
  await a.waitForSelector("#akar-modal .qr svg");
  await hp._pengirim.pindai();
  await a.locator("#akar-modal .kosong", { hasText: "Nomor ini nomor WhatsApp toko IW Arifin Ahmad" }).waitFor();
  assert.equal(hp._pengirim.keluar, 1, "dilepas juga dari HP");
  hp._pengirim.nomor = NO.pengirim;
  await a.click("#akar-modal [data-lagi]");
  await a.click('[data-cara="kode"]');
  await a.fill("#t-nomor input", "0811 0000 099");
  await a.click("#t-lanjut button");
  await a.locator("#akar-modal .kode-taut", { hasText: "ABCD-2345" }).waitFor();
  assert.equal(hp._pengirim.kodeUntuk, NO.pengirim);
  await foto(a, "h10-kode-pengirim");
  await hp._pengirim.pindai();
  await a.locator("#akar-modal .kosong", { hasText: "Nomor pengirim tersambung" }).waitFor();
  await a.click("#akar-modal .btn-utama[data-tutup]");
  await sampai(async () => (await a.inputValue('[name="g-manajemen"]')) === GRUP.leader, "grup leader dipilihkan");
  assert.match(await a.textContent("#l-ket-grup"), /Dipilihkan karena namanya cocok/);
  assert.deepEqual(await a.locator('[name="jam"]').evaluateAll((d) => d.map((y) => y.value)), ["12:00", "17:00"]);
  await foto(a, "h11-grup-dipilihkan");
  await a.click("text=Simpan laporan grup");
  await roti(a, "Tersimpan. Laporan dikirim jam 12.00 dan 17.00");
  await a.locator("#l-siap .pil", { hasText: "Menyala" }).waitFor();
  const cfg = await bacaDok("wtLaporan", "config");
  assert.deepEqual([cfg.aktif, cfg.lewat, cfg.jadwal, cfg.jam, cfg.grupManajemen, cfg.grupToko, cfg.nilai], [true, "nomor", "harian", ["12:00", "17:00"], GRUP.leader, {}, false]);
  await sampai(async () => (await bacaDok("wtInternal", "otomatis"))?.pengirim?.[0] === NO.pengirim, "nomor pengirim masuk nomor internal");
  assert.deepEqual((await bacaDok("wtLaporan", "grup")).daftar.map((g) => [g.nama, !!g.tutup]), [["Kru Arifin", false], ["Leader Toko IW", false], ["Pengumuman Leader Regional", true]]);
  for (const h of ["whatsapp", "beranda"]) { await buka(a, h); assert.equal(await belumJalan.count(), 0, `${h}: tidak ada lagi yang perlu disiapkan`); }
  await bukaLaporan();
  lulus("Selama belum siap, Beranda dan WhatsApp Toko memberi tahu. Nomor pengirim ditautkan lewat kode, nomor toko ditolak, grup Leader Toko IW langsung dipilihkan, jam 12.00 dan 17.00 tersimpan");

  await a.locator("#p-teks", { hasText: "Leads: 1 customer bertanya" }).waitFor();
  const pratinjau = await a.textContent("#p-teks");
  await a.click("[data-tes]");
  await a.click("[data-ya]");
  await roti(a, "Terkirim ke Leader Toko IW");
  const { terkirim } = hp._pengirim;
  assert.deepEqual([terkirim.length, terkirim[0].jid, terkirim[0].dipastikan], [1, GRUP.leader, true]);
  assert.equal(samakan(terkirim[0].teks), samakan(pratinjau), "yang dikirim sama persis dengan pratinjau");
  assert.match(terkirim[0].teks, /Leads: 1 customer bertanya \(1 nomor baru\)/, "chat internal kemarin dan hari ini tidak ikut");
  assert.doesNotMatch(terkirim[0].teks, /Rp|Doni/, "tanpa rupiah dan tanpa nama customer");
  // Jam kirim dibuat satu menit lagi, disimpan sebelum jamnya tiba: harus terkirim sendiri, satu kali per grup.
  const x = wib(Date.now() + MENIT + 5000);
  const lewatTengahMalam = x.hhmm === "00:00" || x.hhmm === "00:01";
  await a.click('[data-lipat="toko"] summary');
  await a.selectOption('[name="g-ARIFIN"]', GRUP.kru);
  // Rekap semua toko juga dikirim ke grup kedua.
  assert.equal(await a.locator("#p-grup").isVisible(), false, "satu grup rekap: tidak ada pilihan grup tes");
  await a.click("[data-tambah-grup]");
  assert.match(await a.locator(`[name="g-lain"] option[value="${GRUP.umum}"]`).textContent(), /khusus admin grup/);
  await a.selectOption('[name="g-lain"]', GRUP.kru);
  assert.deepEqual(await a.locator("#p-grup option").allTextContents(), ["Leader Toko IW", "Kru Arifin"]);
  await foto(a, "h11b-dua-grup-rekap");
  await a.locator('[name="jam"]').nth(0).fill(x.hhmm);
  await a.locator('[name="jam"]').nth(1).fill(wib(Date.now() + 6 * 60 * MENIT).hhmm);
  assert.match(await a.textContent("#l-ket-jam"), /^Laporan jam \d\d\.\d\d berisi chat \d\d\.\d\d-\d\d\.\d\d dan jam /);
  await a.click("text=Simpan laporan grup");
  await sampai(async () => { const c = await bacaDok("wtLaporan", "config"); return c.grupToko.ARIFIN === GRUP.kru && c.grupTambahan?.[0] === GRUP.kru && c.grupManajemen === GRUP.leader; }, "jam kirim dan grup kedua tersimpan");
  assert.ok((await bacaKoleksi("wtAudit")).some((x) => x.aksi === "Ubah laporan grup" && /rekap semua toko ke Leader Toko IW dan Kru Arifin, 1 grup toko/.test(x.ringkas)), "catatan aktivitas menyebut kedua grupnya");
  await sampai(() => terkirim.length >= 4, "laporan terjadwal terkirim", 90e3);
  await tunggu(2500);
  assert.deepEqual(terkirim.slice(1).map((f) => f.jid), [GRUP.leader, GRUP.kru, GRUP.kru]);
  assert.equal(terkirim[1].teks, terkirim[2].teks, "dua grup rekap menerima isi yang sama");
  assert.match(terkirim[1].teks, /\*Rekap WA Inti Warna\*/);
  assert.match(terkirim[3].teks, /\*Laporan WA IW Arifin Ahmad\*/);
  await a.locator("#l-riwayat", { hasText: "3 grup terkirim" }).waitFor();
  await foto(a, "h12-laporan-terkirim");
  // Kirim tes ke grup kedua saja.
  await a.selectOption("#p-grup", GRUP.kru);
  await a.click("[data-tes]");
  await a.getByText('dikirim sekarang ke grup "Kru Arifin"').waitFor();
  await a.click("[data-ya]");
  await roti(a, "Terkirim ke Kru Arifin");
  assert.deepEqual([terkirim.length, terkirim[4].jid], [5, GRUP.kru]);
  await a.locator("#l-riwayat", { hasText: "Tes Rekap semua toko ke Kru Arifin: terkirim" }).waitFor();
  // Rekap pagi dengan grafik: pratinjaunya gambar tren dan keterangannya, dan tes mengirim foto dengan keterangan yang sama.
  await a.selectOption("#p-ke", "pagi");
  await a.locator("#p-gambar svg").waitFor();
  await a.locator("#p-teks", { hasText: "Rekap Harian WA Inti Warna" }).waitFor();
  const pagi = await a.textContent("#p-teks");
  assert.match(pagi, /\d+ hari (sejak aplikasi dipasang|di bulan berjalan|terakhir)[\s\S]*Rata-rata respon: [\d<][\s\S]*Kemarin, /);
  assert.match(await a.textContent("#p-gambar"), /Tren respon harian per toko.*Semua toko/);
  assert.doesNotMatch(pagi + (await a.textContent("#p-gambar")), /Rp|Doni|628\d{6}/, "tanpa rupiah, nama, dan nomor customer");
  await foto(a, "h12b-rekap-pagi");
  await a.click("[data-tes]");
  await a.getByText('dikirim sekarang ke grup "Kru Arifin"').waitFor();
  await a.click("[data-ya]");
  await sampai(() => terkirim.length >= 6, "tes rekap pagi terkirim", 30e3);
  assert.deepEqual([terkirim.length, terkirim[5].jid, terkirim[5].foto?.lebar, terkirim[5].foto?.jenis], [6, GRUP.kru, 1080, "image/jpeg"], "yang terkirim foto, bukan teks saja");
  assert.equal(samakan(terkirim[5].teks), samakan(pagi), "keterangan fotonya sama persis dengan pratinjau");
  await a.locator("#l-riwayat", { hasText: "Tes Rekap pagi ke Kru Arifin: terkirim" }).waitFor();
  // Dinyalakan jam 08.00: tersimpan, tidak ada yang terkirim di luar jamnya, dan penghubung melaporkan gambarnya bisa dibuat dan diunggah.
  await a.selectOption("#p-ke", "manajemen");
  await a.locator('#l-form [name="pagi"]').check({ force: true });
  assert.equal(await a.inputValue('#l-form [name="jamPagi"]'), "08:00");
  await a.click("text=Simpan laporan grup");
  await sampai(async () => (await bacaDok("wtLaporan", "config")).jamPagi === "08:00", "jam rekap pagi tersimpan");
  assert.ok((await bacaKoleksi("wtAudit")).some((x) => x.aksi === "Ubah laporan grup" && /rekap pagi jam 08\.00/.test(x.ringkas)), "catatan aktivitas menyebut rekap pagi");
  await sampai(async () => { const g = (await bacaDok("wtPerangkat", "_penghubung"))?.gambar; return g?.buat === true && g?.unggah === true && g?.isi === true && g?.muat === true; }, "penghubung melaporkan gambar bisa dibuat dan diunggah, dan rekap kemarin bisa disusun", 30e3);
  await tunggu(2500);
  assert.equal(terkirim.length, 6, "menyalakan rekap pagi sesudah jamnya lewat tidak mengirim apa pun hari ini");
  // Grup kedua dihapus lagi: kiriman berikutnya kembali ke satu grup.
  await a.click('[data-hapus-grup="0"]');
  await a.click("text=Simpan laporan grup");
  await sampai(async () => (await bacaDok("wtLaporan", "config")).grupTambahan?.length === 0, "grup kedua dihapus");
  assert.equal(await a.locator("#p-grup").isVisible(), false);
  lulus(`Tes sama dengan pratinjau, kiriman terjadwal jalan sendiri satu kali per grup dari nomor pengirim, dan rekap semua toko sampai ke dua grup dengan isi yang sama${lewatTengahMalam ? " (lewat tengah malam)" : ""}`);

  const banyakSesi = (await bacaKoleksi("wtSesi")).length;
  hp._pengirim.terima(waPesan(NO.jalan, "harga cat tembok 1 pail berapa?", Date.now(), { nama: "Hendra" }));
  await tunggu(900);
  assert.equal((await bacaKoleksi("wtSesi")).length, banyakSesi, "chat di nomor pengirim tidak dicatat");
  hp._pengirim.putus(401);
  await siapPengirim.locator("text=Dikeluarkan dari HP").waitFor();
  await buka(a, "beranda");
  await a.locator(".peringatan", { hasText: "Nomor pengirim laporan ke grup terputus" }).locator("a").click();
  await siapPengirim.locator('[data-wa="taut"]').click();
  await a.click('[data-cara="qr"]');
  await a.waitForSelector("#akar-modal .qr svg");
  await hp._pengirim.pindai();
  await a.locator("#akar-modal .kosong", { hasText: "Nomor pengirim tersambung" }).waitFor();
  await a.click("#akar-modal .btn-utama[data-tutup]");
  await a.locator("#l-siap .pil", { hasText: "Menyala" }).waitFor();
  await a.click('[data-tab="target"]');
  await a.waitForSelector('[name="jamBuka"]');
  lulus("Chat di nomor pengirim tidak dicatat. Waktu terputus, Beranda memberi tahu, dan bisa ditautkan lagi tanpa mengatur ulang grup dan jamnya");

  /* ---------- masa simpan ---------- */
  await tulisDok("wtChat", "ARIFIN_LAMA_1", { toko: "ARIFIN", kontak: "ARIFIN_LAMA", akhir: Date.now() - 100 * HARI, pesan: [{ id: "x", arah: "masuk", tipe: "teks", teks: "lama", at: 1 }] });
  await tulisDok("wtSesi", "ARIFIN_LAMA_1", { toko: "ARIFIN", kontak: "ARIFIN_LAMA", nomor: NO.lama, tanggal: "2026-01-01", mulai: 1, akhir: 1, teksAkhir: "lama", hasil: "closing" });
  const hub1 = hub;
  await hub.tutup();
  const isiFolder = readdirSync(folder);
  assert.ok(["sesi-ARIFIN.db", "sesi-TJ.db", "sesi-_pengirim.db", "laporan-terkirim.json"].every((b) => isiFolder.includes(b)) && !isiFolder.includes("sesi-AF.db"), isiFolder.join());
  const jumlahSebelum = (await bacaKoleksi("wtSesi")).length;

  /* ---------- dinyalakan ulang ---------- */
  const qrSebelum = JSON.stringify(await bacaKoleksi("wtTaut"));
  hub = await nyala(folder);
  assert.notEqual(hub, hub1);
  await sampai(() => ["ARIFIN", "TJ", "_pengirim"].every((k) => hub.perangkat.get(k)?.hidup), "menyambung sendiri");
  // WhatsApp mengirim ulang pesan terakhir dan mengirim pesan yang masuk selama penghubung mati.
  hp.ARIFIN.sock.ev.emit("messages.upsert", { type: "append", messages: [waPesan(LID_BARU, "mau pesan 3 pail nippon", Date.now() - 3 * MENIT, { nama: "Pak Doni", id: "LANGSUNG-1" }), waPesan(NO.sari, "jadi pesan 1 pail ya", Date.now(), { nama: "Sari", id: "SAAT-MATI" })] });
  await sampai(async () => (await bacaKoleksi("wtSesi")).some((s) => s.nomor === NO.sari && s.nMasuk >= 1 && s.akhir > kini), "pesan selama mati tercatat");
  await tunggu(600);
  sesi = await bacaKoleksi("wtSesi");
  const sariLanjut = Date.now() - (kemarin + 14 * MENIT) <= 12 * 60 * MENIT; // dijalankan malam hari: masih dalam 12 jam
  assert.equal(sesi.length, jumlahSebelum + (sariLanjut ? 0 : 1), "tidak ada sesi kembar");
  const doniLagi = await bacaDok("wtSesi", doni.id);
  assert.deepEqual([doniLagi.nMasuk, doniLagi.telepon, doniLagi.menunggu], [3, true, false], "pesan lama tidak dihitung dua kali, telepon yang diangkat tetap tercatat");
  assert.equal(JSON.stringify(await bacaKoleksi("wtTaut")), qrSebelum, "tidak minta scan ulang");
  await sampai(async () => !(await bacaDok("wtChat", "ARIFIN_LAMA_1")), "isi chat lama dihapus", 8000);
  const lamaDok = await bacaDok("wtSesi", "ARIFIN_LAMA_1");
  assert.deepEqual([lamaDok.teksAkhir, lamaDok.hasil], ["", "closing"]);
  lulus("Penghubung dinyalakan ulang: toko menyambung sendiri tanpa scan ulang, pesan selama mati masuk, tidak ada yang dobel, chat lewat 90 hari dihapus isinya");

  /* ---------- nomor yang chat hampir setiap hari ---------- */
  // Isinya persis seperti customer dan nomornya tidak disimpan di HP toko. Yang membedakan hanya seringnya.
  const rutin = (n) => Array.from({ length: n }, (_, i) => waPesan(NO.rutin, "cat kayu coklat 1 kg ada berapa?", kemarin - i * HARI, { nama: "Dona" }));
  hp.TJ.riwayat(rutin(11));
  await sampai(async () => (await bacaDok("wtInternal", "otomatis"))?.sering?.[NO.rutin] === 11, "jumlah chat 30 hari tercatat");
  await buka(a, "leads");
  await a.locator('[name="jenis"][value="cek"]').check({ force: true });
  await a.fill('[name="cari"]', "Dona");
  await a.locator("#l-tabel", { hasText: "Chat 11 kali dalam 30 hari" }).waitFor();
  await foto(a, "h13-sering-chat");
  // Tombol di baris Dona sendiri: pencarian baru menyaring tabel 200 milidetik sesudah diketik, dan sebelum itu baris pertama bisa milik nomor lain.
  await a.locator("#l-tabel tbody tr", { hasText: "Dona" }).first().locator('[data-kenali="internal"]').click();
  await a.locator("#akar-modal .dialog", { hasText: "Dona dari bagian mana?" }).waitFor();
  await a.click('#akar-modal [data-bagian="kru"]');
  await roti(a, "Dona masuk Internal (Kru toko)");
  await a.locator('[name="jenis"][value="internal"]').check({ force: true });
  await a.locator("#l-tabel", { hasText: "Ditandai internal oleh Pemilik Uji" }).waitFor();
  await a.fill('[name="cari"]', "");
  lulus("Nomor yang bertanya 11 kali dalam 30 hari masuk Perlu dicek walaupun isinya seperti customer, lalu cukup sekali ditandai internal");

  /* ---------- dikeluarkan dan diputuskan ---------- */
  await buka(a, "whatsapp");
  hp.TJ.putus(401);
  await kartu("Tunas Jaya").locator("text=Dikeluarkan dari HP").waitFor();
  await kartu("IW Arifin Ahmad").locator('[data-aksi="putus"]').click();
  await a.click("[data-ya]");
  await kartu("IW Arifin Ahmad").locator("text=Nomor WhatsApp toko ini belum ditautkan").waitFor();
  assert.equal(hp.ARIFIN.keluar, 1);
  await foto(a, "h14-putus");
  const sisa = readdirSync(folder);
  assert.equal(sisa.some((f) => /^(sesi|kontak)-(ARIFIN|TJ)/.test(f) && f.startsWith("sesi")), false, sisa.join());
  await bukaLaporan();
  await siapPengirim.locator('[data-wa="putus"]').click();
  await a.click("[data-ya]");
  await siapPengirim.locator('[data-wa="taut"]').waitFor();
  assert.equal(hp._pengirim.keluar, 2);
  assert.deepEqual(readdirSync(folder).filter((f) => /_pengirim|laporan-terkirim/.test(f)), []);
  lulus("Tautan yang dilepas dari HP terlihat di aplikasi, dan Putuskan melepas WhatsApp toko dan nomor pengirim dari HP dan dari mesin");

  /* ---------- akun toko: satu akun, setiap toko menautkan dari HP-nya sendiri ---------- */
  await buka(a, "whatsapp");
  await a.click('[data-akun="buat"]');
  const sandiToko = await a.inputValue('#akar-modal [name="sandi"]');
  await a.click("#akar-modal .btn-utama");
  await a.locator("#akar-modal h2", { hasText: "Akun toko siap dipakai" }).waitFor();
  const tautanDi = async () => Object.fromEntries((await a.textContent("#akar-modal .pratinjau")).match(/http\S+/g).map((y) => [y.split("/").pop(), y]));
  const tautan = await tautanDi();
  assert.equal(Object.keys(tautan).length, 10);
  await a.locator("#akar-modal .btn[data-tutup]").first().click();
  const uidToko = await sampai(async () => (await bacaKoleksi("wtPengguna")).find((u) => u.username === "toko.iw")?.id, "akun toko dibuat");
  await sampai(() => hub.pengguna.get(uidToko), "akun toko dikenal penghubung");

  const masukToko = async (nama, kodeToko) => {
    const p = await layar({ nama, lebar: 390, tinggi: 844, sentuh: true });
    await p.goto(tautan[kodeToko]);
    await p.fill('[name="sandi"]', sandiToko);
    await p.click(".btn-utama");
    await p.waitForSelector('#g-isi [name="nomor"]');
    return p;
  };
  const mintaKode = async (p, nomor) => { await p.fill('[name="nomor"]', nomor); await p.click("#g-isi .btn-utama"); await p.waitForSelector(".kode-taut"); };
  // Salah pilih toko: HP toko Harapan Raya dibuka lewat tautan Plaju.
  hp.PLAJU = new HpTiruan({ nomor: NO.hr, nama: "Inti Warna Harapan Raya", kodeTaut: "WXYZ6789" });
  const [t1, t2, t3] = await Promise.all([masukToko("hp-arifin", "ARIFIN"), masukToko("hp-plaju", "PLAJU"), masukToko("hp-lain", "BW")]);
  await Promise.all([mintaKode(t1, "0811 0000 001"), mintaKode(t2, "0811 0000 008")]);
  assert.deepEqual(await Promise.all([t1, t2].map((p) => p.textContent(".kode-taut"))), ["ABCD-2345", "WXYZ-6789"]);
  await foto(t1, "h15-toko-kode");
  // HP sering memuat ulang halamannya waktu orangnya kembali dari WhatsApp: kodenya harus tetap sama.
  await t1.reload();
  await t1.locator(".kode-taut", { hasText: "ABCD-2345" }).waitFor();
  // HP ketiga dengan akun yang sama tidak bisa melihat kode toko lain.
  await t3.evaluate(() => (location.hash = "tautkan"));
  assert.equal(await t3.locator(".pilih-besar button", { hasText: "Sedang ditautkan" }).count(), 2);
  await t3.locator(".pilih-besar button", { hasText: "IW Arifin Ahmad" }).click();
  await t3.locator("#g-isi", { hasText: "sedang ditautkan di HP lain" }).waitFor();
  assert.equal(await t3.locator(".kode-taut").count(), 0);
  lulus("Akun toko dipakai tiga HP sekaligus. Dua toko menautkan bersamaan, setiap HP hanya melihat kodenya sendiri, dan kodenya tetap ada setelah halaman dimuat ulang");

  await Promise.all([hp.ARIFIN.pindai(), hp.PLAJU.pindai()]);
  await Promise.all([t1.waitForSelector("[data-benar]"), t2.waitForSelector("[data-benar]")]);
  hp.ARIFIN.riwayat([waPesan(NO.lina, "cat minyak merah 1 kg ada?", kemarin, { nama: "Lina" })]);
  hp.PLAJU.riwayat([waPesan(NO.beni, "harga cat genteng berapa?", kemarin, { nama: "Beni" })]);
  hp.PLAJU.terima(waPesan(NO.beni, "yang 5 kg kak", Date.now(), { nama: "Beni" }));
  await tunggu(1200);
  const milik = async (nomor) => (await bacaKoleksi("wtSesi")).filter((y) => y.nomor === nomor);
  assert.deepEqual([(await milik(NO.lina)).length, (await milik(NO.beni)).length], [0, 0], "belum dipastikan, jadi belum ada yang tercatat");
  assert.match(await t1.textContent("#g-isi"), /\+62 811-0000-001.*Nama di WhatsApp: Inti Warna Arifin.*Benar ini nomor WhatsApp IW Arifin Ahmad\?/s);
  assert.equal(await t1.locator(".peringatan").count(), 0);
  await t2.locator(".peringatan", { hasText: "Nama di WhatsApp ini menyebut IW Harapan Raya, sedangkan yang ditautkan IW Plaju" }).waitFor();
  await kartu("IW Arifin Ahmad").locator("text=Chatnya mulai dicatat setelah toko memastikan nomornya").waitFor();
  await foto(t1, "h16-toko-pastikan");
  await foto(t2, "h16-toko-salah");
  await t1.click("[data-benar]");
  await t1.locator("#g-isi", { hasText: "IW Arifin Ahmad sudah tersambung" }).waitFor();
  await sampai(async () => (await milik(NO.lina)).length === 1, "chat yang ditahan tercatat setelah dipastikan");
  await kartu("IW Arifin Ahmad").locator("text=Chat terakhir").waitFor();
  await foto(t1, "h17-toko-selesai");
  await t2.click("[data-salah]");
  await t2.waitForSelector(".pilih-besar");
  assert.equal(hp.PLAJU.keluar, 1, "dilepas juga dari HP");
  await t2.locator(".pilih-besar button", { hasText: "IW Plaju" }).locator("text=Belum ditautkan").waitFor();
  await tunggu(800);
  assert.equal((await milik(NO.beni)).length, 0, "chat dari toko yang salah tidak pernah tersimpan");
  assert.equal([...(await bacaKoleksi("wtChat")), ...(await bacaKoleksi("wtKontak"))].some((y) => y.id.startsWith("PLAJU_")), false);
  // Sekarang tokonya benar.
  hp.HR = new HpTiruan({ nomor: NO.hr, nama: "Inti Warna Harapan Raya" });
  await t2.locator(".pilih-besar button", { hasText: "IW Harapan Raya" }).click();
  await mintaKode(t2, "0811 0000 008");
  await hp.HR.pindai();
  await t2.waitForSelector("[data-benar]");
  assert.equal(await t2.locator(".peringatan").count(), 0);
  await t2.click("[data-benar]");
  await t2.locator("#g-isi", { hasText: "IW Harapan Raya sudah tersambung" }).waitFor();
  lulus("Chat baru dicatat setelah toko memastikan nomornya. Salah pilih toko: diingatkan, dilepas dari HP, dan tidak ada chat yang tersimpan, lalu ditautkan ke toko yang benar");

  // Penjagaan di penghubung, untuk perintah yang tidak lewat halamannya.
  let ke = 0;
  const suruh = async (y) => {
    const id = `uji-${++ke}`;
    await tulisDok("wtPerintah", id, { status: "baru", uid: uidToko, nama: "Akun Toko", at: new Date(), ...y });
    return sampai(async () => { const d = await bacaDok("wtPerintah", id); return ["selesai", "gagal"].includes(d?.status) && d; }, `jawaban ${y.jenis}`);
  };
  assert.match((await suruh({ jenis: "taut-qr", toko: "ARIFIN" })).galat, /sudah tersambung, tidak perlu ditautkan lagi/);
  assert.match((await suruh({ jenis: "taut-salah", toko: "ARIFIN" })).galat, /sudah dipastikan/);
  assert.match((await suruh({ jenis: "putus", toko: "ARIFIN" })).galat, /tidak boleh/);
  assert.match((await suruh({ jenis: "taut-qr", toko: "_pengirim" })).galat, /hanya bisa diatur admin/);
  assert.match((await suruh({ jenis: "hitung-ulang", toko: "" })).galat, /hanya untuk admin/);
  hp.ARIFIN.putus(428);
  await t1.locator("#g-isi", { hasText: "WhatsApp IW Arifin Ahmad sedang terputus" }).waitFor();
  assert.match((await suruh({ jenis: "taut-qr", toko: "ARIFIN" })).galat, /sedang menyambung ulang/, "tautan yang masih berlaku tidak boleh terbuang");
  await foto(t1, "h18-toko-terputus");
  hp.ARIFIN.nyambungLagi();
  await t1.locator("#g-isi", { hasText: "IW Arifin Ahmad sudah tersambung" }).waitFor();
  assert.equal(await t1.locator("[data-benar]").count(), 0, "tidak ditanya dua kali");
  assert.equal(hp.ARIFIN.keluar, 1, "tidak pernah dilepas lagi dari HP");
  lulus("Akun toko tidak bisa menimpa, memutus, atau melepas toko yang sudah tersambung, juga waktu toko itu sedang terputus sebentar");

  await a.click('[data-akun="sandi"]');
  await a.click("[data-ya]");
  await a.locator("#akar-modal h2", { hasText: "Akun toko siap dipakai" }).waitFor();
  const sandiToko2 = (await a.textContent("#akar-modal .pratinjau")).match(/Kata sandi: (\S+)/)[1];
  assert.deepEqual(Object.keys(await tautanDi()).sort(), Object.keys(tautan).filter((y) => !["ARIFIN", "HR"].includes(y)).sort(), "yang ditulis hanya toko yang belum ditautkan");
  await a.locator("#akar-modal .btn[data-tutup]").first().click();
  for (const p of [t1, t2, t3]) await p.locator(".salah", { hasText: "sudah diganti admin" }).waitFor();
  await t1.fill('[name="sandi"]', sandiToko2);
  await t1.click(".btn-utama");
  await t1.locator("#g-isi", { hasText: "IW Arifin Ahmad sudah tersambung" }).waitFor();
  assert.deepEqual(["ARIFIN", "HR"].map((y) => hub.perangkat.get(y).hidup), [true, true], "toko yang sudah tersambung tidak ikut terputus");
  assert.equal(JSON.stringify(await bacaKoleksi("wtPerintah")).includes(sandiToko2) || log.join("").includes(sandiToko2), false, "kata sandinya tidak tertinggal di database atau catatan kerja");
  for (const p of [t1, t2, t3]) await p.context().close();
  lulus("Ganti kata sandi akun toko mengeluarkan semua HP, sedangkan WhatsApp yang sudah tersambung tetap tersambung");

  const audit = await bacaKoleksi("wtAudit");
  assert.ok(audit.some((y) => y.aksi === "Pastikan nomor toko" && y.nama === "Akun Toko" && y.toko === "ARIFIN"));
  assert.ok(audit.some((y) => y.aksi === "Lepas tautan WhatsApp" && y.nama === "Akun Toko" && y.toko === "PLAJU"));
  for (const aksi of ["Tautkan WhatsApp", "Putuskan WhatsApp", "Reset kata sandi", "Hapus pengguna", "Hitung ulang", "Tes laporan grup", "Ubah laporan grup", "Ganti token Fonnte"]) assert.ok(audit.some((y) => y.aksi === aksi), `audit: ${aksi}`);
  assert.ok(audit.some((y) => y.aksi === "Tautkan WhatsApp" && y.toko === "" && y.ringkas === "Nomor pengirim laporan. Lewat kode"));
  assert.equal((await bacaKoleksi("wtPerintah")).filter((y) => !["selesai", "gagal"].includes(y.status)).length, 0);
  const semuaLog = log.join("\n");
  const tanpaWaktu = semuaLog.replace(/"time":"[^"]+"/g, "");
  assert.equal(/\d{8,}/.test(tanpaWaktu), false, `nomor telepon di catatan kerja: ${/.{40}\d{8,}.{20}/.exec(tanpaWaktu)?.[0]}`);
  assert.equal(/token-uji|nippon|Doni|Rani|Lina|Beni|Leader Inti|Kru Arifin/.test(semuaLog), false, "isi chat, nama, nama grup, dan token tidak ada di catatan kerja");
  assert.equal(semuaLog.includes("MATI "), false);
  lulus("Catatan aktivitas lengkap. Catatan kerja penghubung tidak memuat nomor, nama, isi chat, atau token");

  await a.context().close();
  assert.deepEqual(galat, [], "tidak boleh ada galat di browser");
  console.log(`\nSemua ${n} alur penghubung lulus, tanpa galat di browser.`);
} catch (e) {
  console.error("\nGAGAL setelah langkah", n, "\n", e.stack || e);
  if (galat.length) console.error("Galat browser:", galat.slice(0, 10));
  console.error("Catatan penghubung:\n", log.slice(-15).join(""));
  for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${FOTO || "/tmp"}/gagal-${i}.png` }).catch(() => {});
  kode = 1;
}
await Promise.race([hub?.tutup(), tunggu(20e3)]).catch((e) => console.error(e));
await browser.close();
server.close();
process.exit(kode);
