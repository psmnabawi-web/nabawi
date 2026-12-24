// Membuka aplikasi yang sudah terpasang di Chrome, seperti orang yang memakainya: halaman masuk versi asli, lalu semua menu di versi data contoh.
//   NODE_PATH=<folder playwright-core> node scripts/cek-browser.cjs https://alamat.web.app <folder tangkapan layar>
// Tidak ada akun yang dipakai. Tangkapan layar hanya berisi data karangan dari /contoh/.
const { mkdirSync } = require("node:fs");
const { chromium } = require("playwright-core");

const [alamat = "", folder = "layar"] = process.argv.slice(2);
if (!/^https?:\/\/[a-z0-9.:-]+$/.test(alamat)) throw new Error("Isi alamat aplikasi, contoh: https://nama.web.app");
mkdirSync(folder, { recursive: true });
let gagal = 0;
const cek = (nama, ok, ket = "") => {
  if (!ok) gagal++;
  console.log(`${ok ? "LULUS" : "GAGAL"}  ${nama}${ok || !ket ? "" : ` (${ket})`}`);
};
const UKURAN = { laptop: { width: 1366, height: 820 }, hp: { width: 390, height: 844 } };

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" });
  for (const [alat, viewport] of Object.entries(UKURAN)) {
    const konteks = await browser.newContext({ viewport, timezoneId: "Asia/Jakarta", locale: "id-ID" });
    const p = await konteks.newPage();
    const galat = [];
    p.on("pageerror", (e) => galat.push(e.message));
    p.on("console", (m) => m.type() === "error" && galat.push(m.text()));
    p.setDefaultTimeout(30000);

    await p.goto(alamat);
    await p.waitForSelector('[name="username"]');
    cek(`${alat}: halaman masuk versi asli tampil`, (await p.locator('[name="sandi"]').count()) === 1);
    await p.screenshot({ path: `${folder}/${alat}-masuk.png` });
    // Tautan yang dibagikan ke grup toko: halaman masuknya sudah berisi username akun toko.
    await p.evaluate(() => (location.hash = "tautkan/ARIFIN"));
    await p.locator("h1", { hasText: "Tautkan WhatsApp toko" }).waitFor();
    cek(`${alat}: tautan toko membuka halaman masuk akun toko`, (await p.inputValue('[name="username"]')) === "toko.iw");
    await p.screenshot({ path: `${folder}/${alat}-masuk-toko.png` });

    await p.goto(`${alamat}/contoh/`);
    await p.waitForSelector(".atas");
    const logo = p.locator(alat === "hp" ? ".merek-hp img" : ".merek img");
    cek(`${alat}: logo Inti Warna tampil di aplikasi`, (await logo.isVisible()) && (await logo.evaluate((i) => i.decode().then(() => i.naturalWidth))) > 0);
    const sapa = p.locator("#akar-modal .btn[data-tutup]").first();
    await sapa.waitFor({ timeout: 5000 }).catch(() => {});
    if (await sapa.count()) await sapa.click();
    const menu = await p.$$eval(".sisi .nav a", (a) => a.map((x) => x.dataset.menu));
    cek(`${alat}: menu lengkap`, menu.length === 10 && menu.includes("nomor"), menu.join(", "));
    for (const m of menu) {
      await p.evaluate((x) => (location.hash = x), m);
      await p.waitForFunction((x) => location.hash === `#${x}` && document.querySelector("#isi h1"), m);
      await p.waitForTimeout(500);
      const lebih = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      cek(`${alat}: ${m} tampil dan tidak melebar`, lebih <= 0 && (await p.locator("#isi").innerText()).length > 60, `lebih ${lebih} px`);
      await p.screenshot({ path: `${folder}/${alat}-${m}.png` });
    }

    // Pemisah customer dan internal: jumlah ketiganya sama dengan semua chat, dan satu tanda langsung memindahkan hitungan.
    await p.evaluate(() => (location.hash = "leads"));
    await p.waitForSelector('[data-jumlah="cek"]');
    const jumlah = async (j) => Number((await p.textContent(`#isi [data-jumlah="${j}"]`)).replace(/\D/g, ""));
    const awal = { customer: await jumlah("customer"), cek: await jumlah("cek"), internal: await jumlah("internal") };
    cek(`${alat}: chat terpisah jadi customer ${awal.customer}, perlu dicek ${awal.cek}, internal ${awal.internal}`, awal.customer > 0 && awal.cek > 0 && awal.internal > 0);
    await p.locator('[name="jenis"][value="cek"]').check({ force: true });
    await p.screenshot({ path: `${folder}/${alat}-leads-perlu-dicek.png` });
    await p.locator('#l-tabel [data-kenali="internal"]').first().click();
    await p.locator("#akar-modal [data-bagian]").first().waitFor();
    await p.screenshot({ path: `${folder}/${alat}-pilih-bagian.png` });
    await p.locator('#akar-modal [data-bagian="scm"]').click();
    await p.waitForFunction((n) => Number(document.querySelector('#isi [data-jumlah="cek"]').textContent.replace(/\D/g, "")) < n, awal.cek);
    cek(`${alat}: satu nomor ditandai SCM, langsung pindah ke internal`, (await jumlah("internal")) > awal.internal && (await jumlah("customer")) === awal.customer);

    // Akun toko: hanya satu halaman, tanpa menu, semua toko bisa dipilih.
    await p.selectOption("#k-peran", "u-toko");
    await p.waitForSelector(".pilih-besar button");
    cek(`${alat}: akun toko hanya melihat pilihan ${await p.locator(".pilih-besar button").count()} toko`, (await p.locator(".pilih-besar button").count()) === 10 && (await p.locator(".nav, .bawah, .atas").count()) === 0);
    await p.screenshot({ path: `${folder}/${alat}-akun-toko.png` });
    await p.locator(".pilih-besar button", { hasText: "Belum ditautkan" }).first().click();
    await p.waitForSelector("#g-isi .btn-utama");
    const lebihToko = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    cek(`${alat}: halaman menautkan tampil dan tidak melebar`, lebihToko <= 0, `lebih ${lebihToko} px`);
    await p.screenshot({ path: `${folder}/${alat}-akun-toko-tautkan.png` });

    cek(`${alat}: tidak ada galat di browser`, !galat.length, galat.slice(0, 5).join(" | ").slice(0, 600));
    await konteks.close();
  }
  await browser.close();
  console.log(gagal ? `\n${gagal} pemeriksaan browser gagal.` : "\nSemua pemeriksaan browser lulus.");
  process.exit(gagal ? 1 : 0);
})().catch((e) => {
  console.error("GAGAL ", e.message);
  process.exit(1);
});
