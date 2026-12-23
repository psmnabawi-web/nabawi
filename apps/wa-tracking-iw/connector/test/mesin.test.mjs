import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bungkus } from "../deploy/bungkus.mjs";
import { NAMA, harga, pembayaran, siapkanMesin } from "../deploy/mesin-google.mjs";

const P = "wa-tracking-iw";
const AKUN = "billingAccounts/UJI-1";
const atur = { jenis: "e2-micro", wilayah: "us-central1", cakramGb: 10, batasBulanan: { IDR: 250000 } };
const skrip = "#!/bin/bash\n";
const kode = (versi = "aaaaaaaaaaaa") => ({ versi, kode: `isi-${versi}` });

/** Google tiruan: cukup untuk memeriksa apa yang dibuat, urutannya, dan bahwa menjalankannya lagi tidak membuat apa-apa lagi. */
function googleTiruan({ akun = AKUN, penuh = [], tolakIam = 0 } = {}) {
  const g = { tagihan: akun, layanan: new Set(), sa: false, aturan: { etag: "1", bindings: [{ role: "roles/owner", members: ["user:pemilik"] }] }, jaringan: {}, subnet: {}, mesin: null, anggaran: [], ubah: [], tolakIam };
  const jawab = (j, status = 200) => ({ ok: status < 300, status, j, pesan: j?.error?.message || `HTTP ${status}` });
  const tidakAda = () => jawab({ error: { message: "not found" } }, 404);
  const selesai = (x = {}) => jawab({ selfLink: "https://compute.googleapis.com/compute/v1/op/1", status: "RUNNING", ...x });
  g.api = async (metode, url, isi) => {
    const u = url.replace(/^https:\/\/[^/]+\//, "");
    if (metode !== "GET" && !/getIamPolicy|\/wait$|batchEnable/.test(u)) g.ubah.push(`${metode} ${u.replace(/\?.*/, "")}`);
    if (metode === "GET" && u === `v1/projects/${P}/billingInfo`) return jawab({ billingAccountName: g.tagihan, billingEnabled: !!g.tagihan });
    if (u === `v1/${AKUN}`) return jawab({ name: AKUN, currencyCode: "IDR" });
    if (u === `v1/${AKUN}/budgets`) {
      if (metode === "POST") g.anggaran.push(isi);
      return jawab({ budgets: g.anggaran });
    }
    if (u === `v1/projects/${P}`) return jawab({ projectNumber: "123" });
    if (u.endsWith("services:batchEnable")) return isi.serviceIds.forEach((x) => g.layanan.add(x)), jawab({ done: true });
    if (u.startsWith(`v1/projects/${P}/serviceAccounts/`)) return g.sa ? jawab({}) : tidakAda();
    if (u === `v1/projects/${P}/serviceAccounts`) return (g.sa = true), jawab({});
    if (u.endsWith(":getIamPolicy")) return jawab(structuredClone(g.aturan));
    if (u.endsWith(":setIamPolicy")) {
      if (g.tolakIam-- > 0) return jawab({ error: { message: "Service account does not exist." } }, 400);
      assert.equal(isi.policy.etag, g.aturan.etag, "aturan ditulis dari bacaan terbaru");
      return (g.aturan = { ...isi.policy, etag: "2" }), jawab(g.aturan);
    }
    const c = u.replace(`compute/v1/projects/${P}`, "");
    if (u.endsWith("/wait")) return jawab({ status: "DONE", error: g.galatOp });
    if (c === `/global/networks/${NAMA}`) return g.jaringan.name ? jawab({ ...g.jaringan, selfLink: "net" }) : tidakAda();
    if (c === "/global/networks") return (g.jaringan = isi), selesai();
    if (c === `/regions/us-central1/subnetworks/${NAMA}`) return g.subnet.name ? jawab({ ...g.subnet, selfLink: "sub" }) : tidakAda();
    if (c === "/regions/us-central1/subnetworks") return (g.subnet = isi), selesai();
    if (c.startsWith("/aggregated/instances")) return jawab({ items: { "zones/us-central1-a": g.mesin ? { instances: [g.mesin] } : { warning: {} } } });
    const buat = c.match(/^\/zones\/(us-central1-[a-z])\/instances$/);
    if (buat) {
      if (penuh.includes(buat[1])) return (g.galatOp = { errors: [{ code: "ZONE_RESOURCE_POOL_EXHAUSTED", message: "penuh" }] }), selesai();
      g.galatOp = undefined;
      g.mesin = { ...isi, zone: `zones/${buat[1]}`, status: "RUNNING", metadata: { ...isi.metadata, fingerprint: "f1" } };
      return selesai();
    }
    if (c.endsWith("/setMetadata")) {
      assert.equal(isi.fingerprint, g.mesin.metadata.fingerprint);
      return (g.mesin.metadata = { items: isi.items, fingerprint: "f2" }), selesai();
    }
    if (c.endsWith("/start")) return (g.mesin.status = "RUNNING"), selesai();
    throw new Error(`tidak dikenal: ${metode} ${url}`);
  };
  return g;
}
const jalankan = (g, k = kode()) => siapkanMesin({ api: g.api, proyek: P, atur, kode: k, skrip, catat: () => {}, jeda: async () => {} });
const isiKeterangan = (g) => Object.fromEntries(g.mesin.metadata.items.map((x) => [x.key, x.value]));

test("dari nol: mesin dibuat tertutup dari internet, dengan hak secukupnya", async () => {
  const g = googleTiruan();
  const { batas } = await jalankan(g);
  assert.deepEqual(g.aturan.bindings.filter((b) => b.members.some((m) => m.startsWith("serviceAccount:"))).map((b) => b.role).sort(), ["roles/datastore.user", "roles/firebaseauth.admin", "roles/logging.logWriter"]);
  assert.deepEqual(g.aturan.bindings[0], { role: "roles/owner", members: ["user:pemilik"] }, "hak orang lain tidak berubah");
  assert.equal(g.ubah.some((x) => /firewall/i.test(x)), false, "tidak ada aturan masuk");
  const { mesin } = g;
  assert.deepEqual([mesin.machineType, mesin.deletionProtection, mesin.disks[0].initializeParams.diskSizeGb, mesin.networkInterfaces[0].subnetwork], ["zones/us-central1-a/machineTypes/e2-micro", true, "10", "sub"]);
  assert.deepEqual([isiKeterangan(g)["wa-proyek"], isiKeterangan(g)["wa-versi"], isiKeterangan(g)["startup-script"]], [P, "aaaaaaaaaaaa", skrip]);
  assert.equal(batas, "IDR 250.000");
  assert.deepEqual(g.anggaran[0].budgetFilter.projects, ["projects/123"]);
});

test("dijalankan lagi: tidak membuat apa pun, kode baru hanya mengganti keterangan mesin", async () => {
  const g = googleTiruan();
  await jalankan(g);
  g.ubah.length = 0;
  await jalankan(g);
  assert.deepEqual(g.ubah, []);
  g.mesin.metadata.items.push({ key: "milik-orang", value: "tetap" });
  await jalankan(g, kode("bbbbbbbbbbbb"));
  assert.deepEqual(g.ubah.map((x) => x.split("/").pop()), ["setMetadata"]);
  assert.deepEqual([isiKeterangan(g)["wa-versi"], isiKeterangan(g)["milik-orang"]], ["bbbbbbbbbbbb", "tetap"]);
});

test("mesin yang mati dinyalakan lagi", async () => {
  const g = googleTiruan();
  await jalankan(g);
  g.mesin.status = "TERMINATED";
  await jalankan(g);
  assert.equal(g.mesin.status, "RUNNING");
});

test("akun pembayaran belum dipilih pemilik: berhenti sebelum mengubah apa pun, dan tidak memilihkan", async () => {
  const g = googleTiruan({ akun: "" });
  await assert.rejects(jalankan(g), /belum dipilih.*linkedaccount\?project=wa-tracking-iw/);
  assert.deepEqual([g.ubah, g.layanan.size, await pembayaran(g.api, P)], [[], 0, ""]);
});

test("sudah disetujui, akun pembayaran dipilih belakangan: ditunggu, baru mesinnya dibuat", async () => {
  const g = googleTiruan({ akun: "" });
  const kabar = [];
  let tunggu = 0;
  const jeda = async () => {
    assert.deepEqual([g.ubah, g.layanan.size], [[], 0], "selama menunggu tidak ada yang diubah");
    if (++tunggu === 4) g.tagihan = AKUN;
  };
  const opsi = { api: g.api, proyek: P, atur, kode: kode(), skrip, catat: (t) => kabar.push(t), jeda };
  await assert.rejects(siapkanMesin({ ...opsi, tungguMenit: 1 }), /belum dipilih, jadi belum ada yang dibuat/); // 1 menit = 3 kali cek
  assert.equal(tunggu, 3);
  assert.match(kabar[0], /paling lama 1 menit/);
  await siapkanMesin({ ...opsi, tungguMenit: 1 });
  assert.equal(g.mesin.name, NAMA);
});

test("lokasi yang penuh dilewati, dan akun layanan yang belum dikenal ditunggu", async () => {
  const g = googleTiruan({ penuh: ["us-central1-a", "us-central1-b"], tolakIam: 2 });
  await jalankan(g);
  assert.equal(g.mesin.zone, "zones/us-central1-c");
  assert.equal(g.aturan.bindings.length, 4);
});

test("perkiraan biaya memakai harga penuh, jatah gratisnya hanya disebut", async () => {
  const sku = (description, nanos, { serviceRegions = ["us-central1"], usageType = "OnDemand", gratis = 0 } = {}) => ({
    description, serviceRegions, category: { usageType },
    pricingInfo: [{ currencyConversionRate: 1, pricingExpression: { usageUnit: "h", tieredRates: [...(gratis ? [{ startUsageAmount: 0, unitPrice: { units: "0", nanos: 0 } }] : []), { startUsageAmount: gratis, unitPrice: { units: "0", nanos } }] } }],
  });
  const halaman = [
    { skus: [sku("E2 Instance Core running in Americas", 9e8, { usageType: "Preemptible" }), sku("E2 Instance Core running in Americas", 4e8), sku("E2 Instance Core running in Jakarta", 8e8, { serviceRegions: ["asia-southeast2"] })], nextPageToken: "dua" },
    { skus: [sku("E2 Instance Ram running in Americas", 5e7), sku("Storage PD Capacity", 1e8, { gratis: 30 }), sku("External IP Charge on a Standard VM", 1e7, { serviceRegions: ["global"] })] },
  ];
  const h = await harga(async (_, url) => ({ ok: true, j: halaman[url.includes("pageToken=dua") ? 1 : 0] }), atur);
  assert.deepEqual(Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Math.round(v.sebulan * 100) / 100])), { prosesor: 73, memori: 36.5, cakram: 1, alamat: 7.3 });
  assert.equal(h.cakram.gratis, 30);
});

test("bungkusan kode: isi yang sama versinya sama, cukup kecil untuk keterangan mesin, dan tidak membawa berkas lain", () => {
  const a = bungkus();
  assert.deepEqual([a.versi, a.versi.length, /^[0-9a-f]+$/.test(a.versi)], [bungkus().versi, 12, true]);
  assert.ok(a.kode.length + readFileSync(new URL("../deploy/mesin.sh", import.meta.url)).length < 500_000);
});
