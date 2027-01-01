// Memeriksa aplikasi yang sudah terpasang dari luar, seperti orang yang membuka alamatnya.
//   node scripts/cek-terpasang.mjs https://alamat.web.app
const alamat = (process.argv[2] || "").replace(/\/$/, "");
if (!/^https:\/\/[a-z0-9.-]+$/.test(alamat)) throw new Error("Isi alamat aplikasi, contoh: https://nama.web.app");
let gagal = 0;
const cek = (nama, ok, ket = "") => {
  if (!ok) gagal++;
  console.log(`${ok ? "LULUS" : "GAGAL"}  ${nama}${ok || !ket ? "" : ` (${ket})`}`);
};
const ambil = async (p, coba = 6) => {
  for (let i = 1; ; i++) {
    const r = await fetch(`${alamat}${p}`, { redirect: "manual" }).catch((e) => ({ status: 0, headers: new Headers(), text: async () => e.message }));
    if (r.status === 200 || i >= coba) return { status: r.status, h: r.headers, isi: await r.text() };
    await new Promise((x) => setTimeout(x, 5000));
  }
};

const utama = await ambil("/");
cek("Halaman utama terbuka", utama.status === 200 && utama.isi.includes("WA Tracking Inti Warna"), `HTTP ${utama.status}`);
cek("Aturan keamanan browser aktif", (utama.h.get("content-security-policy") || "").includes("firestore.googleapis.com"));
cek("Halaman utama tidak disimpan lama di browser", /no-cache/.test(utama.h.get("cache-control") || ""), utama.h.get("cache-control"));
const js = utama.isi.match(/\.\/(assets\/index-[\w-]+\.js)/)?.[1];
const skrip = await ambil(`/${js}`);
cek("Program aplikasi terbuka", skrip.status === 200 && skrip.isi.length > 100e3, `HTTP ${skrip.status}`);
cek("Program disimpan di browser supaya cepat", /max-age=31536000/.test(skrip.h.get("cache-control") || ""), skrip.h.get("cache-control"));
for (const p of ["/favicon.ico", "/brand/logo-inti-warna.png", "/brand/logo-iw.png", "/brand/bagikan.png", "/brand/icon-192.png", "/manifest.webmanifest"]) cek(`File ${p}`, (await ambil(p)).status === 200);
const contoh = await ambil("/contoh/");
cek("Versi data contoh terbuka", contoh.status === 200 && contoh.isi.includes("WA Tracking Inti Warna"), `HTTP ${contoh.status}`);

const cfg = JSON.parse((await ambil("/konfigurasi.json")).isi || "{}");
cek("Aplikasi menunjuk ke project Inti Warna", /iw|inti-warna/.test(cfg.projectId || ""), cfg.projectId);

const kirim = async (jalur, isi) => (await fetch(`https://identitytoolkit.googleapis.com/v1/${jalur}?key=${cfg.apiKey}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(isi) })).json();
// Akun yang pasti tidak ada: jawabannya harus "salah", bukan "login belum dinyalakan".
const masuk = await kirim("accounts:signInWithPassword", { email: `cek-${Date.now()}@wa.intiwarna.local`, password: "bukan-akun-siapa-pun", returnSecureToken: true });
cek("Login kata sandi menyala", /INVALID_LOGIN_CREDENTIALS|EMAIL_NOT_FOUND|INVALID_PASSWORD/.test(masuk.error?.message || ""), masuk.error?.message);

const dok = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents`;
for (const k of ["wtSesi/x", "wtPengguna/x", "wtToko/ARIFIN", "wtInternal/manual", "wtAwal/admin", "wtRahasia/fonnte"]) {
  const r = await fetch(`${dok}/${k}`);
  cek(`Tanpa login, ${k.split("/")[0]} tertutup`, r.status === 403, `HTTP ${r.status}`);
}
const tulis = await fetch(`${dok}/wtPengguna?documentId=penyusup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fields: { peran: { stringValue: "admin" } } }) });
cek("Tanpa login, tidak bisa membuat akun admin", tulis.status === 403, `HTTP ${tulis.status}`);

console.log(gagal ? `\n${gagal} pemeriksaan gagal.` : "\nSemua pemeriksaan lulus.");
process.exit(gagal ? 1 : 0);
