// Uji alur lengkap versi live di browser, memakai emulator login dan database di komputer ini.
//   npm --prefix web run build
//   npx firebase emulators:exec --only auth,firestore --project demo-wa-iw "node test/alur-web.mjs"
// Butuh Playwright. Hasil tangkapan layar disimpan bila FOTO=<folder> diisi.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { AUTH, akunAuth, bacaDok, bacaKoleksi, hapusDok, kosongkan, sajikan, tulisBanyak, tulisDok, PROYEK } from "./bantu/emulator.mjs";
import { buatContoh } from "../web/src/data/contoh.js";
import { rataResponHari } from "../web/src/rata-respon.js";
import { SETELAN_AWAL, TOKO_AWAL } from "../shared/defaults.mjs";
import { hariIni, kenaliSemua, menungguBalasan } from "../shared/engine.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const ExcelJS = createRequire(new URL("../web/package.json", import.meta.url))("exceljs");
const PORT = Number(process.env.PORT_UJI || 4320);
const URL_APP = `http://127.0.0.1:${PORT}`;
const FOTO = process.env.FOTO || "";
if (FOTO) mkdirSync(FOTO, { recursive: true });
// Kata sandi uji dibuat acak setiap kali jalan dan hanya hidup di emulator.
const acak = () => `Uji${Math.random().toString(36).slice(2, 10)}7a`;
const KODE = `uji${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}_`; // garis bawah di ujung sering terpotong di aplikasi chat

let n = 0;
const lulus = (t) => console.log(`${String(++n).padStart(2)}. ${t}`);
const galat = [];

await kosongkan();
await tulisDok("wtAwal", "admin", { hash: createHash("sha256").update(KODE).digest("hex"), dipakai: false });
const server = await sajikan(new URL("../web/dist", import.meta.url).pathname, PORT, {
  tambahan: { "/konfigurasi.json": { apiKey: "uji", projectId: PROYEK, authDomain: "uji.localhost", emulator: { auth: AUTH, firestore: ["127.0.0.1", 8080] } } },
});
const browser = await chromium.launch();

/* ---------- alat ---------- */
async function layar({ lebar = 1366, tinggi = 900, nama = "", hp = false } = {}) {
  const c = await browser.newContext({ viewport: { width: lebar, height: tinggi }, acceptDownloads: true, ...(hp ? { isMobile: true, hasTouch: true } : {}) });
  const p = await c.newPage();
  const abaikan = /net::ERR_INTERNET_DISCONNECTED|status of 400|Failed to load resource.*400/;
  p.on("console", (m) => m.type() === "error" && !abaikan.test(m.text()) && !/cleardot/.test(m.location().url) && galat.push(`${nama}: ${m.text()}`));
  p.on("pageerror", (e) => galat.push(`${nama}: PAGEERROR ${e.message}`));
  p.setDefaultTimeout(15000);
  return p;
}
const foto = async (p, nama) => FOTO && (await p.waitForTimeout(400), p.screenshot({ path: `${FOTO}/${nama}.png` }));
const roti = async (p, teks) => p.locator("#akar-toast .toast", { hasText: teks }).first().waitFor();
const menu = (p) => p.$$eval(".sisi .nav a", (a) => a.map((x) => x.dataset.menu));
async function masuk(p, u, s) {
  await p.goto(URL_APP);
  await p.fill('[name="username"]', u);
  await p.fill('[name="sandi"]', s);
  await p.click(".btn-utama");
}
const buka = async (p, h) => { await p.evaluate((x) => (location.hash = x), h); await p.waitForFunction((x) => document.querySelector(`[data-menu="${x}"]`)?.getAttribute("aria-current") === "page" || location.hash === `#${x}`, h); await p.waitForTimeout(150); };
/** Jumlah di pilihan Customer, Perlu dicek, atau Internal pada halaman Leads. */
const jumlah = async (p, jenis) => Number((await p.textContent(`#isi [data-jumlah="${jenis}"]`)).replace(/\./g, ""));
const tutupSapa = async (p) => { const b = p.locator("#akar-modal .btn[data-tutup]").first(); await b.waitFor({ timeout: 4000 }).catch(() => {}); if (await b.count()) await b.click().catch(() => {}); };

/* ---------- penghubung tiruan: hanya menjawab perintah akun ---------- */
let tiruan = true;
const jawab = [];
(async () => {
  while (tiruan) {
    await tulisDok("wtPerangkat", "_penghubung", { at: Date.now(), versi: "uji" }).catch(() => {});
    for (const x of await bacaKoleksi("wtPerintah").catch(() => [])) {
      if (x.status !== "baru") continue;
      jawab.push(x.jenis);
      const { id, sandi, ...sisa } = x;
      if (x.jenis === "sandi") {
        await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROYEK}/accounts:update`, { method: "POST", headers: { authorization: "Bearer owner", "content-type": "application/json" }, body: JSON.stringify({ localId: x.sasaran, password: sandi }) });
        const { id: _i, ...u } = await bacaDok("wtPengguna", x.sasaran);
        await tulisDok("wtPengguna", x.sasaran, { ...u, ...(u.peran === "penaut" ? { sandiAt: Date.now() } : { gantiPassword: true }) });
      }
      if (x.jenis === "hapus-pengguna") {
        await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROYEK}/accounts:delete`, { method: "POST", headers: { authorization: "Bearer owner", "content-type": "application/json" }, body: JSON.stringify({ localId: x.sasaran }) });
        await hapusDok("wtPengguna", x.sasaran);
      }
      await tulisDok("wtPerintah", id, { ...sisa, status: "selesai", hasil: { ok: true, n: 0 } });
    }
    await new Promise((r) => setTimeout(r, 400));
  }
})();

let kode = 0;
try {
  /* ---------- admin pertama ---------- */
  const a = await layar({ nama: "admin" });
  await a.goto(`${URL_APP}/#mulai-kodeyangsalah1234567`);
  const sandiAdmin = acak();
  const isiAwal = async () => {
    await a.fill('[name="nama"]', "Pemilik Uji");
    await a.fill('[name="username"]', "pemilik.uji");
    await a.fill('[name="baru"]', sandiAdmin);
    await a.fill('[name="ulang"]', sandiAdmin);
    await a.click(".btn-utama");
  };
  await isiAwal();
  await a.locator(".salah", { hasText: "sudah pernah dipakai atau tidak berlaku" }).waitFor();
  assert.equal((await akunAuth()).length, 0, "akun percobaan yang gagal tidak boleh tertinggal");
  lulus("Tautan admin dengan kode salah ditolak, tidak ada akun yang tertinggal");

  // Percobaan yang terputus di tengah jalan: akun login sudah ada, profilnya belum.
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=uji`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "pemilik.uji@wa.intiwarna.local", password: sandiAdmin }) });
  const hp = await layar({ lebar: 390, tinggi: 844, nama: "tautan-hp" });
  await hp.goto(`${URL_APP}/#mulai-${KODE}`);
  await hp.waitForSelector('[name="ulang"]');
  await foto(hp, "01-admin-pertama-hp");
  await hp.context().close();
  // Tautannya ditempel di tab yang sudah menampilkan halaman login, dan garis bawah di ujungnya hilang.
  await a.goto("about:blank");
  await a.goto(URL_APP);
  await a.waitForSelector('[name="sandi"]');
  await foto(a, "01-login");
  await a.evaluate((h) => (location.hash = h), `mulai-${KODE.slice(0, -1)}`);
  await a.waitForSelector('[name="ulang"]');
  await foto(a, "01-admin-pertama");
  await isiAwal();
  await a.waitForSelector(".atas");
  await tutupSapa(a);
  assert.equal(await a.$$eval(".pita i", (x) => x.length), 10);
  assert.equal((await bacaKoleksi("wtToko")).length, 10);
  assert.equal((await bacaDok("wtSetelan", "app")).slaMenit, 5);
  const awal = await bacaDok("wtAwal", "admin");
  assert.equal(awal.dipakai, true);
  assert.deepEqual(await menu(a), ["beranda", "leads", "review", "dashboard", "whatsapp", "nomor", "toko", "pengguna", "pengaturan", "audit"]);
  await foto(a, "02-beranda-kosong");
  lulus("Admin pertama dibuat lewat tautan, juga dari tab yang sudah menampilkan login dan dengan ujung tautan terpotong. 10 toko dan 10 warna terisi, semua menu admin tampil");

  // Penghubung belum pernah menyala dan belum ada nomor yang ditandai, jadi daftar nomor internal memang belum ada di database.
  assert.equal((await bacaKoleksi("wtInternal")).length, 0);
  for (let i = 0; i < 3; i++) {
    await a.reload();
    await a.waitForSelector(".atas", { timeout: 8000 });
  }
  lulus("Halaman dimuat ulang berkali-kali sebelum ada nomor internal: tetap terbuka, tidak berhenti di layar memuat");

  const a2 = await layar({ nama: "tautan-bekas" });
  await a2.goto(`${URL_APP}/#mulai-${KODE}`);
  for (const [k, v] of [["nama", "Orang Lain"], ["username", "orang.lain"], ["baru", "OrangLain123"], ["ulang", "OrangLain123"]]) await a2.fill(`[name="${k}"]`, v);
  await a2.click(".btn-utama");
  await a2.locator(".salah", { hasText: "sudah pernah dipakai" }).waitFor();
  assert.equal((await akunAuth()).length, 1);
  await a2.context().close();
  lulus("Tautan admin tidak bisa dipakai dua kali");

  /* ---------- isi data chat contoh ke emulator ---------- */
  const c = buatContoh();
  const { isi, customer, ...otomatis } = c.internal;
  await tulisDok("wtInternal", "manual", { isi, customer, terakhir: "" });
  await tulisDok("wtInternal", "otomatis", otomatis);
  await tulisDok("wtInternal", "grup", { daftar: c.grupInternal.map(({ nomor, ...g }) => ({ ...g, anggota: nomor.length })) });
  const sesi = kenaliSemua([...c.sesi.values()], c.internal, SETELAN_AWAL);
  await tulisBanyak("wtSesi", [...c.sesi.values()].map(({ id, ...s }) => [id, s]));
  // Isi chat hanya untuk sekitar seminggu terakhir di semua toko, supaya ujinya cepat.
  await tulisBanyak("wtChat", [...sesi].sort((x, y) => x.mulai - y.mulai).slice(-900).map((s) => [s.id, { toko: s.toko, kontak: s.kontak, pesan: c.chat.get(s.id) }]));
  for (const [k, v] of Object.entries(c.perangkat)) await tulisDok("wtPerangkat", k, v);
  await a.waitForFunction(() => /menunggu/.test(document.querySelector("#isi")?.textContent || "") && document.querySelectorAll("#isi [data-id]").length > 0);
  await a.locator("#isi .peringatan", { hasText: "Grup tujuannya belum dipilih" }).waitFor(); // nomor pengirimnya sudah, grupnya belum
  await foto(a, "03-beranda-isi");
  const kini = await a.evaluate(() => Date.now());
  const batas7 = new Date(kini + 7 * 3600e3 - 6 * 864e5).toISOString().slice(0, 10);
  // Kartu kelima di ringkasan Beranda: rata-rata respon hari ini, dengan hitungan yang sama dengan laporan grup.
  const rataHariIni = rataResponHari(sesi, hariIni(kini), (k) => TOKO_AWAL.find((t) => t.kode === k), SETELAN_AWAL, kini);
  assert.ok(rataHariIni.n > 0 && rataHariIni.belum > 0, "data uji punya chat customer hari ini, sebagian belum dibalas");
  const kartuRata = a.locator(".kepala-angka .ubin", { hasText: "Rata-rata respon" });
  await kartuRata.locator(".ubin-ket", { hasText: `Dari ${rataHariIni.n} chat, ${rataHariIni.belum} belum dibalas ikut dihitung` }).waitFor().catch(async (e) => {
    throw new Error(`Kartu rata-rata respon menulis "${await kartuRata.locator(".ubin-ket").textContent().catch(() => "?")}", seharusnya ${rataHariIni.n} chat dan ${rataHariIni.belum} belum dibalas. ${e.message.split("\n")[0]}`);
  });
  assert.equal(await a.locator(".kepala-angka .ubin").count(), 5);
  assert.match(await kartuRata.locator(".ubin-nilai").textContent(), /\d/);
  lulus(`Chat yang masuk ke database langsung tampil di Beranda tanpa muat ulang (${sesi.length} sesi)`);

  /* ---------- pengguna ---------- */
  await buka(a, "pengguna");
  const akun = {
    mnj: { nama: "Manajemen Uji", username: "manajemen.uji", peran: "manager", toko: "semua" },
    spv: { nama: "SPV Area Satu", username: "spv.satu", peran: "manager", toko: "Area 1" },
    kep: { nama: "Kepala Arifin", username: "kepala.arifin", peran: "leader", toko: "ARIFIN" },
    tim: { nama: "Tim Arifin", username: "tim.arifin", peran: "staff", toko: "ARIFIN" },
  };
  for (const x of Object.values(akun)) {
    await a.click("[data-tambah]");
    await a.fill('#akar-modal [name="nama"]', x.nama);
    await a.fill('#akar-modal [name="username"]', x.username);
    await a.locator(`#akar-modal [name="peran"][value="${x.peran}"]`).check({ force: true });
    if (x.toko === "semua") await a.click("#akar-modal [data-semua]");
    else if (x.toko.startsWith("Area")) await a.click(`#akar-modal [data-area="${x.toko}"]`);
    else await a.locator(`#akar-modal [name="toko"][value="${x.toko}"]`).check({ force: true });
    x.sandi = await a.inputValue('#akar-modal [name="sandi"]');
    await a.click("#akar-modal .btn-utama");
    await a.locator("#akar-modal h2", { hasText: "Akun siap dipakai" }).waitFor();
    assert.match(await a.textContent("#akar-modal .pratinjau"), new RegExp(`Alamat: ${URL_APP.replace(/[/.]/g, "\\$&")}/`));
    await a.click("#akar-modal .btn-utama[data-tutup]");
  }
  await a.locator("#p-isi tr", { hasText: "spv.satu" }).locator("text=Area 1 (4 toko)").waitFor();
  assert.equal((await bacaKoleksi("wtPengguna")).length, 5);
  await foto(a, "04-pengguna");
  // Admin tetap masuk setelah membuat akun orang lain.
  assert.equal(await a.locator("#k-akun").textContent(), "PU");
  await a.click("[data-tambah]");
  await a.fill('#akar-modal [name="nama"]', "Kembar");
  await a.fill('#akar-modal [name="username"]', "tim.arifin");
  await a.locator('#akar-modal [name="toko"][value="TJ"]').check({ force: true });
  await a.click("#akar-modal .btn-utama");
  await a.locator("#akar-modal .salah", { hasText: "sudah dipakai" }).waitFor();
  await a.click("#akar-modal [data-tutup].btn");
  lulus("Admin menambah 4 akun dengan cakupan berbeda, username kembar ditolak, admin tetap masuk");

  /* ---------- tiap peran ---------- */
  const lihat = {
    mnj: { toko: 10, menu: ["beranda", "leads", "review", "dashboard", "whatsapp", "nomor", "audit"] },
    spv: { toko: 4, kode: ["PSP", "PYK", "UBA", "AF"], menu: ["beranda", "leads", "review", "dashboard", "whatsapp", "nomor", "audit"] },
    kep: { toko: 1, kode: ["ARIFIN"], menu: ["beranda", "leads", "review", "dashboard", "whatsapp", "nomor", "audit"] },
    tim: { toko: 1, kode: ["ARIFIN"], menu: ["beranda", "leads", "review", "whatsapp"] },
  };
  const hal = {};
  for (const [k, x] of Object.entries(akun)) {
    const p = (hal[k] = await layar({ nama: k, ...(k === "tim" ? { lebar: 390, tinggi: 844 } : {}) }));
    await masuk(p, x.username, "SalahSekali1");
    await p.locator(".salah", { hasText: "Username atau kata sandi salah" }).waitFor();
    await masuk(p, x.username.toUpperCase(), x.sandi);
    await p.locator("h1", { hasText: "Buat kata sandi baru" }).waitFor();
    if (k === "tim") await foto(p, "05-sandi-awal");
    x.sandi = acak();
    await p.fill('[name="baru"]', x.sandi);
    await p.fill('[name="ulang"]', x.sandi);
    await p.click(".btn-utama");
    await p.waitForSelector(".atas");
    await tutupSapa(p);
    assert.equal(await p.$$eval(".pita i", (y) => y.length), lihat[k].toko, `${k}: jumlah warna`);
    assert.deepEqual(await menu(p), lihat[k].menu, `${k}: menu`);
    await buka(p, "leads");
    await p.waitForSelector("#l-ringkas b");
    const milik = sesi.filter((s) => s.tanggal >= batas7 && (!lihat[k].kode || lihat[k].kode.includes(s.toko)));
    for (const j of ["customer", "cek", "internal"]) assert.equal(await jumlah(p, j), milik.filter((s) => s.jenis === j).length, `${k}: jumlah ${j} 7 hari`);
    assert.equal(Number((await p.textContent("#l-ringkas b")).replace(/\./g, "")), milik.filter((s) => s.jenis === "customer").length, `${k}: yang tampil pertama kali hanya customer`);
    assert.equal((await bacaKoleksi("wtPengguna")).find((u) => u.username === x.username).gantiPassword, false);
    await foto(p, `06-leads-${k}`);
  }
  lulus("Manajemen, SPV area, Kepala Toko, dan Tim Toko: wajib ganti sandi awal, menu sesuai peran, jumlah customer, perlu dicek, dan internal persis toko miliknya");

  // Halaman terlarang lewat alamat langsung kembali ke Beranda.
  for (const h of ["pengguna", "pengaturan", "toko", "nomor", "dashboard", "audit"]) {
    await hal.tim.evaluate((x) => (location.hash = x), h);
    await hal.tim.waitForTimeout(200);
    assert.match(await hal.tim.title(), /^Beranda/, `tim membuka ${h}`);
  }
  lulus("Tim Toko tidak bisa membuka Dashboard, Nomor Internal, Toko, Pengguna, Pengaturan, atau Catatan Aktivitas lewat alamat langsung");

  /* ---------- menandai hasil dan review ---------- */
  const t = hal.tim;
  await buka(t, "leads");
  await t.locator('[data-status="tandai"]').click();
  await t.waitForSelector("#l-tabel [data-buka]");
  const target = await t.getAttribute("#l-tabel [data-buka]", "data-buka");
  await t.click("#l-tabel [data-buka] .tautan-baris");
  await t.waitForSelector("#r-hasil form");
  await t.waitForSelector("#r-chat .gelembung");
  assert.equal(await t.locator("#akar-modal [data-kenali]").count(), 0, "Tim Toko tidak bisa menandai internal");
  await t.locator('#r-hasil [name="hasil"][value="tidak"]').check({ force: true });
  await t.click("#r-hasil .btn-utama");
  await t.locator("#r-hasil .salah", { hasText: "Pilih alasan" }).waitFor();
  await t.locator('#r-hasil [name="alasan"][value="harga"]').check({ force: true });
  await t.click("#r-hasil .btn-utama");
  await roti(t, "ditandai tidak closing");
  let s = await bacaDok("wtSesi", target);
  assert.deepEqual([s.hasil, s.alasan, s.nilai, s.ditandaiOleh], ["tidak", "harga", 0, "Tim Arifin"]);
  await t.locator('#r-hasil [name="hasil"][value="closing"]').check({ force: true });
  await t.fill('#r-hasil [name="nilai"]', "1500000");
  assert.equal(await t.inputValue('#r-hasil [name="nilai"]'), "1.500.000");
  await t.click("#r-hasil .btn-utama");
  await roti(t, "ditandai closing");
  s = await bacaDok("wtSesi", target);
  assert.deepEqual([s.hasil, s.alasan, s.nilai], ["closing", "", 1500000]);
  await foto(t, "07-tim-tandai-hp");
  await t.locator("#akar-modal [data-tutup]").first().click();
  lulus("Tim Toko menandai hasil dari HP: alasan wajib diisi, nilai transaksi tersimpan atas namanya");

  const l = hal.kep;
  await buka(l, "leads");
  await l.fill('[name="cari"]', "");
  await l.locator('[data-status=""]').click();
  const barisReview = sesi.filter((x) => x.toko === "ARIFIN" && x.tanggal >= batas7 && x.nKeluar > 0 && x.jenis === "customer" && x.awalMasuk && x.hasil !== "bukan" && !x.review && x.id !== target).sort((p, q) => q.mulai - p.mulai)[0];
  await l.click(`#l-tabel [data-buka="${barisReview.id}"] .tautan-baris`);
  await l.click("#r-review [data-mulai]");
  for (const y of await l.$$('#r-review .nilai-review input[value="ya"]:not([disabled])')) {
    await y.scrollIntoViewIfNeeded();
    await y.click();
    assert.equal(await y.isChecked(), true, "pilihan Ya di review");
  }
  await l.fill('#r-review [name="kru"]', "Budi");
  await l.fill('#r-review [name="catatan"]', "Sudah rapi");
  await l.click("#r-review .btn-utama");
  await roti(l, "Review disimpan");
  s = await bacaDok("wtSesi", barisReview.id);
  assert.equal(s.review.oleh, "Kepala Arifin");
  assert.ok(s.review.skor >= 80 && s.review.skor <= 100);
  assert.equal(s.kru, "Budi");
  await foto(l, "08-review");
  lulus("Kepala Toko mereview chat, skor dan nama kru tersimpan");

  /* ---------- customer atau internal ---------- */
  const di = (nomor) => sesi.filter((x) => x.toko === "ARIFIN" && x.tanggal >= batas7 && x.nomor === nomor).length;
  const semula = { customer: await jumlah(l, "customer"), internal: await jumlah(l, "internal"), cek: await jumlah(l, "cek") };
  const punya = di(barisReview.nomor);
  await l.click('#r-nomor [data-kenali="internal"]');
  await l.click('#akar-modal [data-bagian="supplier"]');
  await roti(l, "masuk Internal (Supplier/Sales)");
  let daftar = await bacaDok("wtInternal", "manual");
  assert.deepEqual([daftar.isi[barisReview.nomor].bagian, daftar.isi[barisReview.nomor].oleh], ["supplier", "Kepala Arifin"]);
  await l.locator("#r-siapa h3", { hasText: "Internal, Supplier/Sales" }).waitFor();
  assert.equal(await jumlah(l, "customer"), semula.customer - punya);
  assert.equal(await jumlah(l, "internal"), semula.internal + punya);
  assert.equal(await l.locator("#r-hasil").isVisible(), false, "chat internal tidak punya hasil closing");
  await foto(l, "08b-internal");
  await l.click('#r-siapa [data-kenali="customer"]');
  await roti(l, "dihitung sebagai customer");
  await l.waitForSelector("#r-nomor [data-hapus-tanda]");
  daftar = await bacaDok("wtInternal", "manual");
  assert.ok(!daftar.isi[barisReview.nomor] && daftar.customer[barisReview.nomor]);
  await l.click("#r-nomor [data-hapus-tanda]");
  await roti(l, "Tanda untuk");
  assert.equal((await bacaDok("wtInternal", "manual")).customer[barisReview.nomor], undefined);
  assert.equal(await jumlah(l, "customer"), semula.customer);
  s = await bacaDok("wtSesi", barisReview.id);
  assert.equal(s.review.oleh, "Kepala Arifin", "menandai nomor tidak menghapus review");
  await l.locator("#akar-modal [data-tutup]").first().click();
  lulus("Kepala Toko memindah satu nomor ke Internal, lalu ke Customer, lalu menghapus tandanya: hitungan ikut berubah tanpa muat ulang");

  await l.locator('[name="jenis"][value="cek"]').check({ force: true });
  await l.locator("#l-tabel tr", { hasText: "Rio Sales Cat" }).locator('[data-kenali="internal"]').click();
  assert.match(await l.getAttribute('#akar-modal [data-bagian="supplier"]', "class"), /btn-utama/, "tebakan bagian diberi warna");
  await l.click('#akar-modal [data-bagian="supplier"]');
  await l.locator("#l-tabel tr", { hasText: "Rio Sales Cat" }).waitFor({ state: "detached" });
  assert.equal(await jumlah(l, "cek"), semula.cek - 1);
  await buka(a, "nomor");
  await a.locator("#n-isi tr", { hasText: "Rio Sales Cat" }).locator("text=Kepala Arifin").waitFor();
  assert.equal(await l.evaluate(() => !!document.querySelector("#n-grup")), false);
  await l.locator('[name="jenis"][value="customer"]').check({ force: true });
  lulus("Chat Perlu dicek dipastikan dari daftar Leads, langsung terlihat di Nomor Internal milik admin");

  /* ---------- Nomor Internal: tambah, impor Excel, grup ---------- */
  await a.click("[data-tambah]");
  await a.fill('#akar-modal [name="nama"]', "SCM Uji");
  assert.equal(await a.locator('#akar-modal [name="bagian"]:checked').getAttribute("value"), "scm", "bagian ditebak dari nama");
  await a.fill('#akar-modal [name="nomor"]', "0800-0009-101");
  await a.click("#akar-modal .btn-utama");
  await a.locator("#akar-modal .salah", { hasText: "sudah ada: Rio Sales Cat" }).waitFor();
  await a.fill('#akar-modal [name="nomor"]', "0800 5555 001");
  await a.click("#akar-modal .btn-utama");
  await roti(a, "SCM Uji masuk Internal (SCM)");
  const [format] = await Promise.all([a.waitForEvent("download"), a.click("[data-format]")]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(await format.path());
  const ws = wb.getWorksheet("Nomor Internal");
  const isian = [
    ["Kepala Gudang Uji", "0800 5555 002", "Gudang", ""],
    ["Kru Arifin Uji", 8005555003, "Kru toko", "ARIFIN"], // nomor yang berubah jadi angka di Excel
    ["Kembar Uji", "+62 800-5555-002", "Gudang", ""],
    ["Nomor Salah", "123", "SCM", ""],
    ["Bagian Salah", "0800 5555 004", "Satpam", ""],
    ["Toko Salah", "0800 5555 005", "", "Bukan Toko"],
    ["SCM Uji Baru", "08005555001", "scm", ""],
  ];
  isian.forEach((b, i) => b.forEach((v, j) => (ws.getCell(i + 2, j + 1).value = v)));
  const berkas = Buffer.from(await wb.xlsx.writeBuffer());
  const [pilih] = await Promise.all([a.waitForEvent("filechooser"), a.click("[data-impor]")]);
  await pilih.setFiles({ name: "nomor.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: berkas });
  await a.locator("#akar-modal h2", { hasText: "Periksa sebelum menyimpan" }).waitFor();
  const keterangan = await a.$$eval("#akar-modal tbody tr", (r) => r.map((x) => x.lastElementChild.textContent));
  assert.deepEqual(keterangan, ["Baru", "Baru", "Nomor sama dengan baris 2.", 'Nomor "123" belum benar.', 'Bagian "Satpam" tidak dikenal.', 'Toko "Bukan Toko" tidak ada di daftar.', "Diperbarui"]);
  await foto(a, "08c-impor");
  await a.click("#akar-modal .btn-utama");
  await roti(a, "3 nomor disimpan");
  daftar = await bacaDok("wtInternal", "manual");
  assert.deepEqual([daftar.isi["628005555001"].nama, daftar.isi["628005555002"].bagian, daftar.isi["628005555003"].toko, daftar.isi["628000009101"].nama], ["SCM Uji Baru", "gudang", "ARIFIN", "Rio Sales Cat"]);
  assert.equal(daftar.isi["628005555004"], undefined);
  await a.locator("#n-grup .grup-baris", { hasText: "Promo Tukang" }).locator("input").check();
  await roti(a, "dianggap internal");
  assert.equal(Object.values((await bacaDok("wtInternal", "pilihanGrup")).isi).filter(Boolean).length, 1);
  await a.locator("#n-isi tr", { hasText: "Kepala Gudang Uji" }).locator("[data-hapus]").click();
  await a.click("[data-ya]");
  await roti(a, "Tanda untuk Kepala Gudang Uji dihapus");
  assert.equal((await bacaDok("wtInternal", "manual")).isi["628005555002"], undefined);
  await foto(a, "08d-nomor-internal");
  lulus("Nomor Internal: tambah satu, impor 7 baris Excel (3 disimpan, 4 ditolak dengan alasannya), pilih grup, hapus tanda");

  // Perubahan Tim Toko langsung terlihat admin.
  await buka(a, "leads");
  await a.fill('[name="cari"]', (await bacaDok("wtSesi", target)).nama);
  await a.locator(`#l-tabel [data-buka="${target}"]`, { hasText: "Closing" }).waitFor();
  await a.fill('[name="cari"]', "");
  lulus("Hasil yang ditandai Tim Toko langsung terlihat di layar admin");

  /* ---------- nota belanja dari kasir: closing tanpa ditandai orang ---------- */
  const nota = sesi.find((x) => x.nota);
  assert.deepEqual([nota.hasil, nota.hasilNota, nota.nilai, (await bacaDok("wtSesi", nota.id)).hasil], ["closing", true, 395000, ""], "closing dihitung saat dibaca, di database tetap belum ditandai");
  await a.fill('[name="cari"]', nota.nama);
  const barisNota = a.locator(`#l-tabel [data-buka="${nota.id}"]`);
  await barisNota.locator(".pil", { hasText: "Closing" }).waitFor();
  await barisNota.locator(".tautan-baris").click();
  await a.locator("#r-nota", { hasText: "Closing otomatis, Rp 395.000" }).waitFor();
  await a.locator("#r-fakta", { hasText: "Tanda closing dari kru: nota belanja" }).waitFor();
  assert.equal(await a.locator("#r-hasil [data-hapus]").count(), 0, "tidak ada tanda dari orang yang bisa dihapus");
  assert.equal(await a.inputValue('#r-hasil [name="nilai"]'), "395.000", "nilai nota sudah terisi");
  await foto(a, "08a-closing-dari-nota");
  // Orang boleh mengoreksi: tandanya yang dipakai. Begitu tandanya dihapus, kembali closing otomatis.
  await a.waitForFunction(() => !document.querySelector("#akar-toast .toast")); // pemberitahuan langkah sebelumnya menutupi pilihan hasil
  await a.locator('#r-hasil [name="hasil"][value="tidak"]').check({ force: true });
  await a.locator('#r-hasil [name="alasan"][value="harga"]').check({ force: true });
  await a.click("#r-hasil .btn-utama");
  await roti(a, "ditandai tidak closing");
  await barisNota.locator(".pil", { hasText: "Tidak closing" }).waitFor();
  assert.equal(await a.locator("#r-nota").count(), 0);
  s = await bacaDok("wtSesi", nota.id);
  assert.deepEqual([s.hasil, s.alasan, s.nilai], ["tidak", "harga", 0]);
  await a.click("#r-hasil [data-hapus]");
  await a.click("#akar-modal [data-ya]");
  await roti(a, "Tanda hasil dihapus");
  await a.locator("#r-nota", { hasText: "Closing otomatis, Rp 395.000" }).waitFor();
  await barisNota.locator(".pil", { hasText: "Closing" }).waitFor();
  assert.equal((await bacaDok("wtSesi", nota.id)).hasil, "");
  await a.locator("#akar-modal [data-tutup]").first().click();
  await a.fill('[name="cari"]', "");
  lulus("Chat yang memuat nota belanja dari kasir langsung Closing dengan nilai notanya. Tanda dari orang tetap menang, dan kembali otomatis begitu tandanya dihapus");

  /* ---------- customer bertanya lalu menelepon, toko mengangkat: terhitung dibalas ---------- */
  const tlp = sesi.find((x) => x.telepon);
  assert.deepEqual([tlp.jenis, tlp.menunggu, tlp.respon, tlp.nMasuk, tlp.teksAkhir], ["customer", false, 300, 2, "[Telepon] Dari customer, tersambung 4 mnt"], "telepon yang tersambung dihitung sebagai balasan toko, salam otomatis tidak");
  await a.fill('[name="cari"]', tlp.nama);
  const barisTlp = a.locator(`#l-tabel [data-buka="${tlp.id}"]`);
  await barisTlp.locator(".lama", { hasText: "5 mnt" }).waitFor();
  await barisTlp.locator(".tautan-baris").click();
  assert.equal(await a.locator("#akar-modal .peringatan", { hasText: "menunggu balasan" }).count(), 0, "tidak tertulis menunggu balasan");
  await a.locator("#r-chat .gelembung.keluar", { hasText: "Dari customer, tersambung 4 mnt" }).locator("time", { hasText: "Dijawab lewat telepon setelah 5 mnt" }).waitFor();
  await a.locator("#r-chat .gelembung.keluar", { hasText: "Terima kasih telah menghubungi" }).locator("time", { hasText: "Balasan otomatis, tidak dihitung" }).waitFor();
  await a.waitForFunction(() => !document.querySelector("#akar-toast .toast"));
  await foto(a, "08b-dijawab-lewat-telepon");
  await a.locator("#akar-modal [data-tutup]").first().click();
  await a.fill('[name="cari"]', "");
  lulus("Customer bertanya lewat chat lalu menelepon dan toko mengangkat: chatnya terhitung dibalas lewat telepon, bukan menunggu balasan");

  /* ---------- customer sudah dijawab lalu pamit dengan ucapan terima kasih: tidak menunggu ---------- */
  const pamit = sesi.find((x) => /makasih infonya/.test(x.teksAkhir));
  assert.deepEqual([pamit.jenis, pamit.menunggu, pamit.menungguSejak, pamit.respon, pamit.nMasuk], ["customer", false, null, 180, 2], "ucapan pamit customer tidak dihitung menunggu balasan");
  await a.fill('[name="cari"]', pamit.nama);
  await a.locator(`#l-tabel [data-buka="${pamit.id}"] .tautan-baris`).click();
  await a.locator("#r-chat .gelembung", { hasText: "makasih infonya" }).waitFor();
  assert.equal(await a.locator("#akar-modal .peringatan", { hasText: "menunggu balasan" }).count(), 0, "tidak tertulis menunggu balasan");
  await a.locator("#akar-modal [data-tutup]").first().click();
  await a.fill('[name="cari"]', "");
  lulus("Customer yang sudah dijawab lalu pamit dengan ucapan terima kasih tidak dihitung menunggu balasan");

  /* ---------- customer sudah dilayani di luar chat ---------- */
  // Jam data contoh selalu 14.35, jadi sebelum jam itu sebagian chat contoh bertanggal lebih dari "sekarang". Tanda pada chat seperti itu langsung gugur, jadi tidak dipilih.
  const tunggu = sesi.filter((x) => menungguBalasan(x, Date.now()) && x.akhir < Date.now() - 60e3 && x.jenis === "customer" && x.nama && x.id !== target && x.id !== barisReview.id).sort((p, q) => q.akhir - p.akhir)[0];
  assert.ok(tunggu, "data uji punya chat customer yang menunggu balasan");
  await a.fill('[name="cari"]', tunggu.nama);
  const barisTunggu = a.locator(`#l-tabel [data-buka="${tunggu.id}"]`);
  await barisTunggu.locator(".pil", { hasText: "Menunggu" }).first().waitFor();
  await barisTunggu.locator(".tautan-baris").click();
  await a.click("#r-fakta [data-luar]");
  await a.locator("#akar-modal .dialog", { hasText: "Kenapa tidak perlu dibalas lagi?" }).waitFor();
  await a.click('#akar-modal [data-pilih-luar="telepon"]');
  await roti(a, "ditandai tidak perlu dibalas lagi");
  await a.locator("#r-luar", { hasText: "Sudah ditelepon" }).waitFor();
  assert.equal(await a.locator("#r-fakta [data-luar]").count(), 0, "tombolnya hilang sesudah ditandai");
  await barisTunggu.locator(".pil", { hasText: "Menunggu" }).first().waitFor({ state: "detached" });
  s = await bacaDok("wtSesi", tunggu.id);
  assert.equal(s.luar, "telepon");
  assert.ok(s.luarOleh && s.luarUid && s.luarAt, "tercatat siapa dan kapan");
  await a.click("#r-luar [data-luar-batal]");
  await roti(a, "Tanda dibatalkan");
  await a.locator("#r-fakta [data-luar]").waitFor();
  assert.equal((await bacaDok("wtSesi", tunggu.id)).luar, "");
  await barisTunggu.locator(".pil", { hasText: "Menunggu" }).first().waitFor();
  await a.click("#r-fakta [data-luar]");
  await a.click('#akar-modal [data-pilih-luar="datang"]');
  await a.locator("#r-luar", { hasText: "Customer datang ke toko" }).waitFor();
  assert.equal((await bacaKoleksi("wtAudit")).filter((x) => /tidak perlu dibalas/i.test(x.aksi)).length, 3, "tiga catatan aktivitas: tandai, batalkan, tandai");
  await foto(a, "08b-tidak-perlu-dibalas");
  await a.locator("#akar-modal [data-tutup]").first().click();
  await a.fill('[name="cari"]', "");
  lulus("Admin menandai chat yang menunggu sebagai tidak perlu dibalas lagi, membatalkannya, lalu menandai lagi: keluar dari daftar menunggu dan tercatat atas namanya");

  /* ---------- dashboard dan Excel di bawah aturan keamanan browser yang sama dengan Hosting ---------- */
  await buka(a, "dashboard");
  await a.waitForSelector("#isi svg");
  await foto(a, "09-dashboard");
  for (const h of ["dashboard", "leads", "review", "nomor", "pengguna", "audit"]) {
    await buka(a, h);
    await a.waitForTimeout(400);
    const [d] = await Promise.all([a.waitForEvent("download", { timeout: 25000 }), a.click("#isi [data-excel], #isi [data-ekspor]")]);
    assert.match(d.suggestedFilename(), /\.xlsx$/);
  }
  // Excel yang diminta sebelum angkanya selesai dimuat tetap berisi periode yang dipilih, bukan kosong atau periode sebelumnya.
  await buka(a, "dashboard");
  const [d30] = await Promise.all([
    a.waitForEvent("download", { timeout: 25000 }),
    a.evaluate(() => {
      const f = document.querySelector("#f-periode");
      f.value = "bulanlalu";
      f.dispatchEvent(new Event("change"));
      document.querySelector("#isi [data-excel]").click();
    }),
  ]);
  const buku = new ExcelJS.Workbook();
  await buku.xlsx.readFile(await d30.path());
  const bulanLalu = new Date(Date.parse(`${new Date(kini + 7 * 3600e3).toISOString().slice(0, 7)}-01`) - 864e5).toISOString().slice(0, 7);
  const isiSheet = buku.getWorksheet("Data Sesi");
  assert.equal(isiSheet.rowCount - 1, sesi.filter((x) => x.tanggal.startsWith(bulanLalu)).length, "jumlah baris Excel bulan lalu");
  assert.ok(isiSheet.rowCount > 100, "data contoh bulan lalu memang ada");
  lulus("Dashboard terbuka, 6 file Excel terunduh di bawah aturan keamanan browser yang dipakai Hosting. Excel yang diminta sebelum angkanya tampil tetap berisi periode yang dipilih");

  /* ---------- toko baru = warna baru ---------- */
  await buka(a, "toko");
  await a.click("[data-tambah]");
  await a.fill('#akar-modal [name="kode"]', "mo1");
  await a.fill('#akar-modal [name="nama"]', "IW Mini Outlet 1");
  await a.fill('#akar-modal [name="area"]', "Area 1");
  await a.locator('#akar-modal .warna-pilih input[type="color"]').evaluate((i) => { i.value = "#2f7f86"; i.dispatchEvent(new Event("change", { bubbles: true })); });
  await a.click("#akar-modal .btn-utama");
  await a.waitForFunction(() => document.querySelectorAll(".pita i").length === 11);
  await hal.mnj.waitForFunction(() => document.querySelectorAll(".pita i").length === 11);
  assert.equal(await hal.spv.$$eval(".pita i", (x) => x.length), 4);
  await foto(a, "10-toko-11-warna");
  await a.click('[data-hapus="MO1"]');
  await a.click("[data-ya]");
  await a.waitForFunction(() => document.querySelectorAll(".pita i").length === 10);
  await a.click('[data-hapus="TJ"]');
  await a.click("[data-ya]");
  await roti(a, "sudah punya data chat");
  lulus("Tambah toko = tambah warna di pita semua orang yang berhak, toko yang punya chat tidak bisa dihapus");

  /* ---------- pengaturan ---------- */
  await buka(a, "pengaturan");
  await a.fill('[name="slaMenit"]', "7");
  await a.click("text=Simpan target dan waktu");
  await roti(a, "Pengaturan disimpan");
  assert.equal((await bacaDok("wtSetelan", "app")).slaMenit, 7);
  await a.fill('[name="slaMenit"]', "5");
  await a.click("text=Simpan target dan waktu");
  await a.waitForTimeout(500);
  for (const k of ["kata", "alasan", "review", "laporan"]) { await a.click(`[data-tab="${k}"]`); await a.waitForSelector("#s-isi .kartu"); }
  // Laporan grup: sebelum diatur, jam 12.00 dan 17.00 sudah terisi. Tanpa grup tujuan tidak bisa disimpan menyala.
  await a.waitForSelector("#l-form .kartu");
  assert.deepEqual(await a.$$eval('#l-form [name="jam"]', (x) => x.map((i) => i.value)), ["12:00", "17:00"]);
  await a.locator("#l-siap li", { hasText: "Nomor pengirim" }).locator(".pil", { hasText: "Tersambung" }).waitFor();
  await a.click("#l-form .btn-utama");
  await a.locator("#l-form .salah", { hasText: "Pilih grup tujuannya dulu" }).waitFor();
  assert.equal(await bacaDok("wtLaporan", "config"), null, "belum ada yang tersimpan");
  await a.click('[data-lipat="cara"] summary');
  await a.locator('#l-form [name="lewat"][value="fonnte"]').check({ force: true });
  await a.fill("#l-token", "token-uji-emulator");
  await a.click("[data-token]");
  await roti(a, "Token disimpan");
  assert.equal((await bacaDok("wtRahasia", "fonnte")).token, "token-uji-emulator");
  await a.locator("#l-form [data-fonnte] .pil", { hasText: "Sudah diisi" }).waitFor();
  assert.equal(await a.locator('#l-form [name="lewat"][value="fonnte"]').isChecked(), true, "isian yang belum disimpan tidak hilang karena token disimpan");
  await foto(a, "10b-laporan-grup");
  // Rekap pagi dengan grafik: pratinjaunya gambar tren dan keterangannya, dan centangnya mengisi jam 08.00.
  await a.selectOption("#p-ke", "pagi");
  await a.locator("#p-gambar svg").waitFor();
  await a.locator("#p-teks", { hasText: "Rekap Harian WA Inti Warna" }).waitFor();
  assert.match(await a.textContent("#p-gambar"), /Tren respon harian per toko.*Semua toko/);
  assert.match(await a.textContent("#p-teks"), /\d+ hari (sejak aplikasi dipasang|di bulan berjalan|terakhir)[\s\S]*Rata-rata respon: \d[\s\S]*Kemarin, [\s\S]*Per toko kemarin/);
  await foto(a, "10b2-rekap-pagi");
  await a.selectOption("#p-ke", "manajemen");
  assert.equal(await a.locator("#p-gambar").isVisible(), false, "gambar hanya tampil di pratinjau rekap pagi");
  assert.equal(await a.locator("#l-form [data-pagi]").isVisible(), false);
  await a.locator('#l-form [name="pagi"]').check({ force: true });
  assert.equal(await a.inputValue('#l-form [name="jamPagi"]'), "08:00");
  await a.locator('#l-form [name="pagi"]').uncheck({ force: true });
  assert.equal(await a.locator("#l-form [data-pagi]").isVisible(), false);
  // Isian belum disimpan: pindah halaman ditanya dulu.
  await a.evaluate(() => (location.hash = "beranda"));
  await a.locator("#akar-modal .dialog", { hasText: "belum disimpan" }).waitFor();
  await a.locator("#akar-modal [data-tutup]").first().click();
  await a.waitForFunction(() => location.hash.startsWith("#pengaturan"));
  await a.locator('#l-form [name="aktif"]').uncheck({ force: true });
  await a.click("#l-form .btn-utama");
  await roti(a, "Laporan grup dimatikan");
  const atur = await bacaDok("wtLaporan", "config");
  assert.deepEqual([atur.aktif, atur.lewat, atur.jadwal, atur.jam, atur.nilai, atur.tokenAda], [false, "fonnte", "harian", ["12:00", "17:00"], false, true]);
  await buka(a, "beranda");
  assert.equal(await a.locator("#isi .peringatan", { hasText: "Laporan otomatis" }).count(), 0, "laporan yang sengaja dimatikan tidak diingatkan");
  lulus("Pengaturan tersimpan. Laporan grup terisi jam 12.00 dan 17.00, wajib punya grup tujuan, dan token Fonnte masuk ke tempat yang tidak bisa dibaca aplikasi");

  /* ---------- kunci laporan grup ---------- */
  // Kunci dipasang pemilik dari luar aplikasi. Untuk akun lain isiannya hanya bisa dilihat, untuk pemegangnya tetap bisa disimpan.
  await buka(a, "pengaturan");
  await a.click('[data-tab="laporan"]');
  await a.locator("#l-form .btn-utama").waitFor();
  await a.locator("#l-diubah", { hasText: "Terakhir diubah" }).waitFor();
  await a.locator('#l-form [name="nilai"]').check(); // isian yang belum disimpan
  await tulisDok("wtLaporan", "kunci", { uid: "akun-pemilik-lain", nama: "Pemilik Uji", at: Date.now() });
  await a.locator("#l-kunci", { hasText: "Dikunci oleh Pemilik Uji" }).waitFor();
  assert.equal(await a.locator("#l-form .btn-utama").count(), 0, "tombol simpan hilang selama dikunci");
  assert.equal(await a.locator('#l-form [name="aktif"]').isDisabled(), true);
  assert.equal(await a.locator('#l-form [name="jam"]').first().isDisabled(), true);
  assert.equal(await a.locator('#l-form [name="nilai"]').isChecked(), false, "isian yang belum disimpan dibuang, yang tampil yang tersimpan");
  await foto(a, "10c-laporan-dikunci");
  // Ditutup untuk semua akun: tidak ada pemegang kunci, jadi admin mana pun hanya bisa melihat.
  await tulisDok("wtLaporan", "kunci", { uid: "tertutup", nama: "pemilik aplikasi, untuk semua akun", at: Date.now() });
  await a.locator("#l-kunci", { hasText: "Dikunci untuk semua akun" }).waitFor();
  assert.equal(await a.locator("#l-form .btn-utama").count(), 0, "tombol simpan hilang selama ditutup");
  assert.equal(await a.locator('#l-form [name="jam"]').first().isDisabled(), true);
  await foto(a, "10d-laporan-ditutup");
  await buka(a, "beranda"); // tidak ditanya soal isian yang belum disimpan
  await buka(a, "pengaturan");
  await a.click('[data-tab="laporan"]');
  const adminUid = (await bacaKoleksi("wtPengguna")).find((u) => u.peran === "admin").id;
  await tulisDok("wtLaporan", "kunci", { uid: adminUid, nama: "Pemilik", at: Date.now() });
  await a.locator("#l-kunci", { hasText: "Dikunci untuk akun Anda" }).waitFor();
  // Pesan "tersimpan" dari langkah sebelumnya bisa masih tampil, jadi yang ditunggu isi databasenya.
  const tersimpan = async (nilai) => { for (let i = 0; i < 80 && (await bacaDok("wtLaporan", "config")).nilai !== nilai; i++) await a.waitForTimeout(100); assert.equal((await bacaDok("wtLaporan", "config")).nilai, nilai, "pemegang kunci tetap bisa menyimpan"); };
  await a.locator('#l-form [name="nilai"]').check();
  await a.click("#l-form .btn-utama");
  await tersimpan(true);
  await a.locator('#l-form [name="nilai"]').uncheck();
  await a.click("#l-form .btn-utama");
  await tersimpan(false);
  await hapusDok("wtLaporan", "kunci");
  await a.locator("#l-kunci").waitFor({ state: "detached" });
  await buka(a, "beranda");
  lulus("Laporan grup dikunci: akun lain hanya bisa melihat, pemegang kunci tetap bisa menyimpan, dan kunci yang dilepas langsung terbuka");

  /* ---------- reset sandi, nonaktif, hapus ---------- */
  await buka(a, "pengguna");
  const barisUser = (u) => a.locator("#p-isi tr", { hasText: u });
  await barisUser("tim.arifin").locator("[data-reset]").click();
  await a.click("[data-ya]");
  await a.locator("#akar-modal h2", { hasText: "Akun siap dipakai" }).waitFor();
  const sandiBaru = (await a.textContent("#akar-modal .pratinjau")).match(/Kata sandi awal: (\S+)/)[1];
  await a.click("#akar-modal .btn-utama[data-tutup]");
  await t.locator(".salah", { hasText: "direset admin" }).waitFor();
  await masuk(t, "tim.arifin", sandiBaru);
  await t.locator("h1", { hasText: "Buat kata sandi baru" }).waitFor();
  lulus("Reset sandi: orangnya langsung keluar, masuk lagi dengan sandi awal baru, dan wajib menggantinya");

  await barisUser("kepala.arifin").locator("[data-ubah]").click();
  await a.uncheck('#akar-modal [name="aktif"]', { force: true });
  await a.click("#akar-modal .btn-utama");
  await l.locator(".salah", { hasText: "tidak aktif" }).waitFor();
  await barisUser("tim.arifin").locator("[data-hapus]").click();
  await a.click("[data-ya]");
  await roti(a, "dihapus");
  await t.waitForSelector('[name="username"]');
  assert.equal((await bacaKoleksi("wtPengguna")).length, 4);
  assert.equal((await akunAuth()).length, 4);
  lulus("Akun yang dinonaktifkan atau dihapus langsung keluar dari aplikasi");

  /* ---------- cakupan berubah saat sedang dibuka ---------- */
  await barisUser("spv.satu").locator("[data-ubah]").click();
  await a.click('#akar-modal [data-area="Area 2"]');
  await a.click("#akar-modal .btn-utama");
  await hal.spv.waitForFunction(() => document.querySelectorAll(".pita i").length === 6);
  await hal.spv.waitForSelector(".atas");
  lulus("Cakupan SPV diganti dari Area 1 ke Area 2: layarnya langsung mengikuti");

  /* ---------- akun toko ---------- */
  await a.click("[data-akun-toko]");
  await a.locator("#akar-modal .dialog", { hasText: "Username: toko.iw" }).waitFor();
  const sandiToko = await a.inputValue('#akar-modal [name="sandi"]');
  assert.match(sandiToko, /^[a-z]+-[a-z]+-\d{6}$/);
  await foto(a, "12-buat-akun-toko");
  await a.click("#akar-modal .btn-utama");
  await a.locator("#akar-modal h2", { hasText: "Akun toko siap dipakai" }).waitFor();
  const pesan = await a.textContent("#akar-modal .pratinjau");
  assert.ok(pesan.includes(`Kata sandi: ${sandiToko}`) && pesan.includes("Username: toko.iw"));
  // Yang ditulis hanya toko yang belum ditautkan, masing-masing dengan tautannya sendiri. Kata sandinya tidak ikut di alamat.
  const belum = Object.entries(c.perangkat).filter(([, v]) => ["belum", "dikeluarkan"].includes(v.status)).map(([k]) => k);
  const tautan = pesan.match(/http\S+/g);
  assert.deepEqual(tautan, belum.map((k) => `${URL_APP}/#tautkan/${k}`));
  assert.ok(belum.length);
  await foto(a, "12-pesan-toko");
  await a.locator("#akar-modal .btn[data-tutup]").first().click();
  await a.locator("#p-isi tr", { hasText: "toko.iw" }).locator("text=Semua toko, hanya menautkan").waitFor();
  assert.equal(await a.locator("[data-akun-toko]").isVisible(), false, "akun toko cukup satu");
  const isiToko = (await bacaKoleksi("wtPengguna")).find((u) => u.username === "toko.iw");
  assert.deepEqual([isiToko.peran, isiToko.toko, isiToko.gantiPassword], ["penaut", [], false]);
  await barisUser("toko.iw").locator("[data-ubah]").click();
  assert.deepEqual(await a.$$eval('#akar-modal [name="peran"]', (x) => x.map((i) => i.value)), ["penaut"], "tidak bisa dijadikan peran lain");
  await a.keyboard.press("Escape");
  await buka(a, "whatsapp");
  await a.locator("#w-akun", { hasText: "Belum pernah dipakai" }).waitFor();
  await foto(a, "12-whatsapp-akun-toko");
  await buka(a, "pengguna");
  lulus(`Admin membuat akun toko dengan satu tombol. Pesannya memuat tautan ${belum.length} toko yang belum ditautkan`);

  const tk = await layar({ nama: "toko", lebar: 390, tinggi: 844, hp: true });
  await tk.goto(tautan[0]);
  await tk.locator("h1", { hasText: "Tautkan WhatsApp toko" }).waitFor();
  assert.equal(await tk.inputValue('[name="username"]'), "toko.iw", "tinggal mengetik kata sandinya");
  await foto(tk, "13-toko-masuk");
  await tk.fill('[name="sandi"]', sandiToko);
  await tk.click(".btn-utama");
  // Langsung ke tokonya: tanpa ganti kata sandi, tanpa perkenalan aplikasi, tanpa menu.
  await tk.locator(".toko-besar h1", { hasText: c.toko.find((x) => x.kode === belum[0]).nama }).waitFor();
  await tk.waitForSelector('[name="nomor"]');
  assert.equal(await tk.locator(".nav, .bawah, #k-toko, #k-akun, #k-lonceng, #akar-modal .dialog").count(), 0);
  assert.equal(await tk.$$eval(".pita i", (x) => x.length), 10);
  await foto(tk, "13-toko-mulai");
  for (const h of ["beranda", "leads", "dashboard", "nomor", "pengguna", "pengaturan", "audit", "whatsapp"]) {
    await tk.evaluate((x) => (location.hash = x), h);
    await tk.waitForSelector(".pilih-besar");
    assert.match(await tk.title(), /^Tautkan WhatsApp/, `akun toko membuka ${h}`);
  }
  assert.equal(await tk.locator(".pilih-besar button").count(), 10);
  assert.equal(await tk.locator(".pilih-besar button", { hasText: "Belum ditautkan" }).count(), belum.length);
  await foto(tk, "13-toko-pilih");
  await tk.locator(".pilih-besar button", { hasText: "Sudah tersambung" }).first().click();
  await tk.locator("#g-isi", { hasText: "sudah tersambung" }).waitFor();
  assert.equal(await tk.locator('#g-isi [name="nomor"], #g-isi [data-cara], #g-isi [data-salah]').count(), 0, "toko yang sudah tersambung tidak bisa ditautkan ulang atau dilepas");
  const simpanan = await tk.evaluate(async () => {
    const isi = [];
    for (const { name } of await indexedDB.databases()) if (/firestore/.test(name)) isi.push(await new Promise((ya) => { const q = indexedDB.open(name); q.onsuccess = () => { const db = q.result; if (!db.objectStoreNames.contains("remoteDocumentsV14")) return ya([]); const g = db.transaction("remoteDocumentsV14").objectStore("remoteDocumentsV14").getAllKeys(); g.onsuccess = () => ya(g.result.map((k) => k.flat().join("/"))); }; q.onerror = () => ya([]); }));
    return isi.flat();
  });
  // wtAudit di sini hanya catatan masuk yang ditulis HP itu sendiri.
  assert.ok(simpanan.some((x) => x.startsWith("wtPerangkat/")), "isi simpanannya memang terbaca");
  assert.equal(simpanan.some((x) => /wtSesi|wtChat|wtInternal|wtSetelan|wtLaporan|wtKontak/.test(x)), false, `yang tersimpan di HP toko: ${simpanan.join()}`);
  await buka(a, "whatsapp");
  await a.locator("#w-akun", { hasText: "Terakhir dipakai" }).waitFor();
  await buka(a, "pengguna");
  lulus("HP toko masuk dari tautannya sendiri dan langsung di halaman tokonya. Menu lain tertutup, dan toko yang sudah tersambung tidak bisa diutak-atik");

  // Dua HP memakai akun yang sama. Kata sandi diganti admin: keduanya keluar, dan yang lama tidak berlaku lagi.
  const tk2 = await layar({ nama: "toko-dua", lebar: 360, tinggi: 740, hp: true });
  await tk2.goto(`${URL_APP}/#tautkan`);
  await tk2.fill('[name="sandi"]', sandiToko);
  await tk2.click(".btn-utama");
  await tk2.waitForSelector(".pilih-besar");
  assert.equal(await tk.locator(".toko-besar").count(), 1, "HP pertama tetap masuk");
  await tk.waitForTimeout(1200); // cap waktu masuk dari server dibulatkan ke detik
  await barisUser("toko.iw").locator("[data-reset]").click();
  await a.click("[data-ya]");
  await a.locator("#akar-modal h2", { hasText: "Akun toko siap dipakai" }).waitFor();
  const sandiToko2 = (await a.textContent("#akar-modal .pratinjau")).match(/Kata sandi: (\S+)/)[1];
  assert.notEqual(sandiToko2, sandiToko);
  await a.locator("#akar-modal .btn[data-tutup]").first().click();
  for (const p of [tk, tk2]) await p.locator(".salah", { hasText: "sudah diganti admin" }).waitFor();
  await tk.fill('[name="sandi"]', sandiToko);
  await tk.click(".btn-utama");
  await tk.locator(".salah", { hasText: "Username atau kata sandi salah" }).waitFor();
  await tk.fill('[name="sandi"]', sandiToko2);
  await tk.click(".btn-utama");
  await tk.waitForSelector(".halaman-toko .toko-besar, .halaman-toko .pilih-besar");
  await tk.waitForTimeout(600);
  assert.equal(await tk.locator('[name="sandi"]').count(), 0, "tetap masuk dengan kata sandi yang baru");
  await tk.click("#k-keluar");
  await tk.waitForSelector('[name="sandi"]');
  await tk.context().close();
  await tk2.context().close();
  lulus("Satu akun toko dipakai dua HP sekaligus. Ganti kata sandi mengeluarkan keduanya, tanpa diminta membuat kata sandi sendiri");

  /* ---------- catatan aktivitas ---------- */
  const audit = await bacaKoleksi("wtAudit");
  const aksi = new Set(audit.map((x) => x.aksi));
  for (const x of ["Buat admin pertama", "Masuk", "Tambah pengguna", "Tandai hasil", "Review chat", "Tandai internal", "Tandai customer", "Hapus tanda nomor", "Impor nomor internal", "Ubah grup internal", "Tambah toko", "Hapus toko", "Ubah pengaturan", "Ganti token Fonnte", "Reset kata sandi", "Ubah pengguna", "Hapus pengguna", "Ganti kata sandi"]) assert.ok(aksi.has(x), `audit: ${x}`);
  assert.ok(audit.every((x) => !JSON.stringify(x).includes("token-uji") && !JSON.stringify(x).includes(sandiBaru) && !JSON.stringify(x).includes(sandiToko2)));
  await buka(a, "audit");
  await a.waitForSelector("#isi table tbody tr");
  await foto(a, "11-audit");
  lulus(`Catatan aktivitas lengkap (${audit.length} baris, ${aksi.size} jenis), tanpa kata sandi atau token`);

  /* ---------- tanpa internet, lalu keluar ---------- */
  await a.context().setOffline(true);
  await a.locator("#k-luring").waitFor();
  await a.context().setOffline(false);
  await buka(a, "akun");
  await a.click("[data-keluar]");
  await a.waitForSelector('[name="username"]');
  const sisa = await a.evaluate(async () => (await indexedDB.databases()).map((x) => x.name).filter((x) => /firestore/.test(x)));
  assert.deepEqual(sisa, []);
  await masuk(a, "pemilik.uji", sandiAdmin);
  await a.waitForSelector(".atas");
  lulus("Internet putus diberi tahu, keluar menghapus salinan chat di perangkat, masuk lagi berhasil");

  assert.ok(jawab.includes("sandi") && jawab.includes("hapus-pengguna"));
  assert.deepEqual(galat, [], "tidak boleh ada galat di browser");
  console.log(`\nSemua ${n} alur lulus, tanpa galat di browser.`);
} catch (e) {
  console.error("\nGAGAL setelah langkah", n, "\n", e.stack || e);
  if (galat.length) console.error("Galat browser:", galat.slice(0, 10));
  for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${FOTO || "/tmp"}/gagal-${i}.png` }).catch(() => {});
  kode = 1;
}
tiruan = false;
await browser.close();
server.close();
process.exit(kode);
