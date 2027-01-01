// Satu mesin kecil di Google Cloud yang menyala terus untuk penghubung WhatsApp, di project Firebase milik aplikasi ini.
// Semua langkah aman diulang: yang sudah ada dipakai lagi. Mesinnya tidak bisa dimasuki dari internet, hanya bisa keluar.
import { Henti, jeda as jedaAsli, nyalakanLayanan } from "../../scripts/google.mjs";

export const NAMA = "penghubung-wa";
const COMPUTE = "https://compute.googleapis.com/compute/v1";
const CRM = "https://cloudresourcemanager.googleapis.com/v1";
const IAM = "https://iam.googleapis.com/v1";
const BILLING = "https://cloudbilling.googleapis.com/v1";
const BUDGET = "https://billingbudgets.googleapis.com/v1";
// cloudresourcemanager dipakai kurir titipan untuk mencari project yang memberinya izin.
const LAYANAN = ["compute.googleapis.com", "iam.googleapis.com", "logging.googleapis.com", "cloudbilling.googleapis.com", "billingbudgets.googleapis.com", "cloudresourcemanager.googleapis.com"];
/** Hak penghubung di project ini: baca tulis database, reset sandi dan hapus akun, dan menulis catatan kerja. Tidak lebih. */
const PERAN = ["roles/datastore.user", "roles/firebaseauth.admin", "roles/logging.logWriter"];
const JAM_SEBULAN = 730;

/* ---------- pembayaran ---------- */
/** Akun pembayaran project ini, atau "" bila belum dipilih. Memilihnya hanya dilakukan pemilik di halaman Google, tidak pernah oleh skrip. */
export async function pembayaran(api, proyek) {
  const p = await api("GET", `${BILLING}/projects/${proyek}/billingInfo`);
  if (!p.ok) throw new Henti(`Pembayaran project tidak bisa diperiksa: ${p.pesan}`);
  return p.j.billingEnabled ? p.j.billingAccountName : "";
}
export const halamanPembayaran = (proyek) => `https://console.cloud.google.com/billing/linkedaccount?project=${proyek}`;
/** Menunggu pemilik memilih akun pembayaran di halaman Google, paling lama `menit`. Selama menunggu hanya membaca. */
export async function tungguPembayaran({ api, proyek, menit = 0, catat, jeda = jedaAsli }) {
  let akun = await pembayaran(api, proyek);
  if (akun) return akun;
  if (menit > 0) catat(`Sudah disetujui. Menunggu pemilik memilih akun pembayaran di ${halamanPembayaran(proyek)}, paling lama ${menit} menit`);
  for (let sisa = menit * 60; sisa > 0 && !akun; sisa -= 20) {
    await jeda(20e3);
    akun = await pembayaran(api, proyek).catch(() => ""); // gangguan sesaat tidak menghentikan penantian
  }
  if (!akun) throw new Henti(`Akun pembayaran project ini belum dipilih, jadi belum ada yang dibuat. Pemilik memilihnya di ${halamanPembayaran(proyek)}, lalu jalankan lagi.`);
  return akun;
}
/** Email dari Google bila biaya project ini mendekati atau melewati batas bulanan. Hanya pemberitahuan, tidak mematikan apa pun. */
async function ingatkanBiaya(api, proyek, akun, batas) {
  const mata = (await api("GET", `${BILLING}/${akun}`, undefined, { proyek })).j?.currencyCode;
  if (!batas?.[mata]) return "";
  const { j: p } = await api("GET", `${CRM}/projects/${proyek}`);
  const nama = "WA Tracking Inti Warna";
  const ada = await api("GET", `${BUDGET}/${akun}/budgets`, undefined, { proyek });
  if (!ada.ok) return "";
  if (!(ada.j.budgets || []).some((x) => x.displayName === nama)) {
    const r = await api("POST", `${BUDGET}/${akun}/budgets`, {
      displayName: nama,
      budgetFilter: { projects: [`projects/${p.projectNumber}`], calendarPeriod: "MONTH" },
      amount: { specifiedAmount: { currencyCode: mata, units: String(batas[mata]) } },
      thresholdRules: [0.5, 0.9, 1].map((thresholdPercent) => ({ thresholdPercent })),
    }, { proyek });
    if (!r.ok) return "";
  }
  return `${mata} ${batas[mata].toLocaleString("id-ID")}`;
}

/* ---------- harga resmi ---------- */
const uang = (x) => Number(x?.units || 0) + (x?.nanos || 0) / 1e9;
/** Harga per bulan tanpa potongan jatah gratis, dari daftar harga resmi Google. */
export async function harga(api, { wilayah, cakramGb, mata = "IDR" }) {
  const tempat = { "us-central1": "Americas", "asia-southeast2": "Jakarta" }[wilayah];
  if (!tempat) throw new Henti(`Harga untuk wilayah ${wilayah} belum dikenal.`);
  const cocok = {
    prosesor: { pola: new RegExp(`^E2 Instance Core running in ${tempat}$`, "i"), kali: 0.25 * JAM_SEBULAN }, // e2-micro dihitung seperempat prosesor
    memori: { pola: new RegExp(`^E2 Instance Ram running in ${tempat}$`, "i"), kali: 1 * JAM_SEBULAN },
    cakram: { pola: tempat === "Americas" ? /^Storage PD Capacity$/i : new RegExp(`^Storage PD Capacity in ${tempat}$`, "i"), kali: cakramGb },
    alamat: { pola: /^External IP Charge on a Standard VM$/i, kali: JAM_SEBULAN },
  };
  const hasil = {};
  for (let halaman = "", ke = 0; ke < 30; ke++) {
    const r = await api("GET", `${BILLING}/services/6F81-5844-456A/skus?currencyCode=${mata}&pageSize=5000${halaman ? `&pageToken=${encodeURIComponent(halaman)}` : ""}`);
    if (!r.ok) throw new Henti(`Daftar harga Google tidak terbaca: ${r.pesan}`);
    for (const s of r.j.skus || [])
      for (const [nama, { pola, kali }] of Object.entries(cocok)) {
        if (hasil[nama] || s.category?.usageType !== "OnDemand" || !pola.test(s.description)) continue;
        if (s.serviceRegions?.length && !s.serviceRegions.some((w) => w === wilayah || w === "global")) continue;
        const { tieredRates = [], usageUnit } = s.pricingInfo?.[0]?.pricingExpression || {};
        const penuh = Math.max(...tieredRates.map((t) => uang(t.unitPrice)));
        hasil[nama] = { sebulan: penuh * kali, satuan: penuh, unit: usageUnit, gratis: tieredRates.length > 1 && !uang(tieredRates[0].unitPrice) ? tieredRates[1].startUsageAmount : 0, kurs: s.pricingInfo[0].currencyConversionRate };
      }
    halaman = r.j.nextPageToken;
    if (!halaman) break;
  }
  return hasil;
}

/* ---------- mesin ---------- */
export async function siapkanMesin({ api, proyek, atur, kode, skrip, catat, tungguMenit = 0, jeda = jedaAsli }) {
  const C = (metode, jalur, isi) => api(metode, jalur.startsWith("http") ? jalur : `${COMPUTE}/projects/${proyek}${jalur}`, isi, { proyek });
  async function selesaikan(r, label) {
    if (!r.ok) throw new Henti(`${label}: ${r.pesan}`);
    let op = r.j;
    for (let i = 0; i < 20 && op.status !== "DONE"; i++) {
      const w = await C("POST", `${op.selfLink}/wait`);
      if (w.ok) op = w.j;
      else await jeda(5000);
    }
    const galat = op.error?.errors?.[0];
    if (galat) throw Object.assign(new Henti(`${label}: ${galat.message || galat.code}`), { kode: galat.code });
    if (op.status !== "DONE") throw new Henti(`${label}: belum selesai. Jalankan lagi.`);
  }
  /** Memakai yang sudah ada, atau membuatnya. Layanan yang baru menyala kadang butuh satu dua menit, jadi penolakan sesaat ditunggu. */
  async function pastikan(jalur, daftar, isi, label) {
    for (let ke = 0; ; ke++) {
      const ada = await C("GET", `${jalur}`);
      if (ada.ok) return ada.j;
      if (ada.status === 404) break;
      if (ada.status !== 403 || ke >= 12) throw new Henti(`${label}: ${ada.pesan}`);
      await jeda(10e3);
    }
    await selesaikan(await C("POST", daftar, isi), label);
    catat(`${label} dibuat`);
    return (await C("GET", jalur)).j;
  }

  const akun = await tungguPembayaran({ api, proyek, menit: tungguMenit, catat, jeda });
  catat("Pembayaran project aktif");
  await nyalakanLayanan(api, proyek, LAYANAN);
  catat("Layanan mesin Google menyala");

  // Akun layanan khusus penghubung, tanpa kunci yang bisa dibawa keluar.
  const email = `${NAMA}@${proyek}.iam.gserviceaccount.com`;
  const sa = await api("GET", `${IAM}/projects/${proyek}/serviceAccounts/${email}`);
  if (sa.status === 404) {
    const r = await api("POST", `${IAM}/projects/${proyek}/serviceAccounts`, { accountId: NAMA, serviceAccount: { displayName: "Penghubung WhatsApp" } });
    if (!r.ok) throw new Henti(`Akun layanan tidak bisa dibuat: ${r.pesan}`);
  } else if (!sa.ok) throw new Henti(`Akun layanan tidak bisa diperiksa: ${sa.pesan}`);
  const anggota = `serviceAccount:${email}`;
  for (let ke = 0; ; ke++) {
    const { ok, j: aturan, pesan } = await api("POST", `${CRM}/projects/${proyek}:getIamPolicy`, { options: { requestedPolicyVersion: 3 } });
    if (!ok) throw new Henti(`Hak akses tidak terbaca: ${pesan}`);
    const kurang = PERAN.filter((role) => !(aturan.bindings || []).some((b) => b.role === role && !b.condition && b.members?.includes(anggota)));
    if (!kurang.length) break;
    aturan.bindings ||= [];
    for (const role of kurang) {
      const b = aturan.bindings.find((x) => x.role === role && !x.condition);
      if (b) (b.members ||= []).push(anggota);
      else aturan.bindings.push({ role, members: [anggota] });
    }
    const r = await api("POST", `${CRM}/projects/${proyek}:setIamPolicy`, { policy: aturan });
    if (r.ok) break;
    // Akun layanan yang baru dibuat belum langsung dikenal, dan aturan bisa berubah di antara baca dan tulis.
    if (![400, 409].includes(r.status) || ke >= 8) throw new Henti(`Hak akses tidak bisa diberikan: ${r.pesan}`);
    await jeda(8000);
  }
  catat("Hak penghubung: database, akun pengguna, dan catatan kerja di project ini saja");

  // Jaringan sendiri tanpa satu pun aturan masuk. Yang tidak disebut di Google Cloud berarti ditolak.
  const { wilayah } = atur;
  const jaringan = await pastikan(`/global/networks/${NAMA}`, "/global/networks", { name: NAMA, autoCreateSubnetworks: false, routingConfig: { routingMode: "REGIONAL" }, description: "Penghubung WhatsApp. Tidak ada aturan masuk." }, "Jaringan tertutup");
  const subnet = await pastikan(`/regions/${wilayah}/subnetworks/${NAMA}`, `/regions/${wilayah}/subnetworks`, { name: NAMA, network: jaringan.selfLink, ipCidrRange: "10.77.0.0/28", privateIpGoogleAccess: true }, "Jalur jaringan");

  const keterangan = { "wa-proyek": proyek, "wa-versi": kode.versi, "wa-kode": kode.kode, "startup-script": skrip, "enable-oslogin": "TRUE", "block-project-ssh-keys": "TRUE", "serial-port-logging-enable": "TRUE" };
  const items = Object.entries(keterangan).map(([key, value]) => ({ key, value }));
  const semua = await C("GET", `/aggregated/instances?filter=${encodeURIComponent(`name=${NAMA}`)}`);
  if (!semua.ok) throw new Henti(`Daftar mesin tidak terbaca: ${semua.pesan}`);
  const ada = Object.values(semua.j.items || {}).flatMap((x) => x.instances || []).find((x) => x.name === NAMA);
  if (ada) {
    const mesin = `/zones/${ada.zone.split("/").pop()}/instances/${NAMA}`;
    const punya = Object.fromEntries((ada.metadata?.items || []).map((x) => [x.key, x.value]));
    if (Object.entries(keterangan).some(([k, v]) => punya[k] !== v)) {
      const lain = (ada.metadata?.items || []).filter((x) => !(x.key in keterangan));
      await selesaikan(await C("POST", `${mesin}/setMetadata`, { fingerprint: ada.metadata?.fingerprint, items: [...lain, ...items] }), "Memperbarui kode mesin");
      catat(`Mesin sudah ada, kode versi ${kode.versi} dikirim. Dipasang mesinnya sendiri dalam 2 menit`);
    } else catat(`Mesin sudah memakai kode versi ${kode.versi}`);
    if (["TERMINATED", "STOPPED"].includes(ada.status)) {
      await selesaikan(await C("POST", `${mesin}/start`), "Menyalakan mesin");
      catat("Mesin yang mati dinyalakan lagi");
    }
  } else {
    let terakhir;
    for (const z of atur.zona || ["a", "b", "c", "f"]) {
      const zona = `${wilayah}-${z}`;
      try {
        await selesaikan(
          await C("POST", `/zones/${zona}/instances`, {
            name: NAMA,
            description: "Penghubung WhatsApp untuk WA Tracking Inti Warna",
            machineType: `zones/${zona}/machineTypes/${atur.jenis}`,
            labels: { aplikasi: "wa-tracking-iw" },
            disks: [{ boot: true, autoDelete: true, initializeParams: { sourceImage: "projects/debian-cloud/global/images/family/debian-12", diskSizeGb: String(atur.cakramGb), diskType: `zones/${zona}/diskTypes/pd-standard` } }],
            networkInterfaces: [{ subnetwork: subnet.selfLink, accessConfigs: [{ type: "ONE_TO_ONE_NAT", name: "keluar" }] }],
            serviceAccounts: [{ email, scopes: ["https://www.googleapis.com/auth/cloud-platform"] }],
            shieldedInstanceConfig: { enableSecureBoot: true, enableVtpm: true, enableIntegrityMonitoring: true },
            scheduling: { automaticRestart: true, onHostMaintenance: "MIGRATE" },
            deletionProtection: true,
            metadata: { items },
          }),
          "Membuat mesin",
        );
        catat(`Mesin ${atur.jenis} dibuat di ${zona}`);
        terakhir = null;
        break;
      } catch (e) {
        terakhir = e;
        if (!/EXHAUSTED|STOCKOUT|does not have enough resources/i.test(`${e.kode} ${e.message}`)) throw e;
        catat(`${zona} sedang penuh, coba lokasi berikutnya`);
      }
    }
    if (terakhir) throw terakhir;
  }
  return { batas: await ingatkanBiaya(api, proyek, akun, atur.batasBulanan).catch(() => "") };
}
/** Baris catatan pemasangan di mesin, untuk mencari penyebab bila penghubung tidak melapor. Tidak memuat catatan kerja penghubungnya. */
export async function catatanMesin(api, proyek) {
  const semua = await api("GET", `${COMPUTE}/projects/${proyek}/aggregated/instances?filter=${encodeURIComponent(`name=${NAMA}`)}`, undefined, { proyek });
  const ada = Object.values(semua.j?.items || {}).flatMap((x) => x.instances || []).find((x) => x.name === NAMA);
  if (!ada) return [];
  const { j } = await api("GET", `${COMPUTE}/projects/${proyek}/zones/${ada.zone.split("/").pop()}/instances/${NAMA}/serialPort?port=1`, undefined, { proyek });
  return String(j?.contents || "").split("\n").filter((x) => x.includes("[mesin]")).map((x) => x.slice(x.indexOf("[mesin]"))).slice(-25);
}
