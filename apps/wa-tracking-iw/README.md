# WA Tracking Inti Warna

Memantau chat WhatsApp setiap toko Inti Warna: leads, waktu respon, chat yang menunggu balasan, hasil closing, review chat, dan dashboard. Setiap toko punya warna sendiri. Tambah satu toko berarti tambah satu warna.

| Bagian | Isi |
|---|---|
| `shared/` | Hitungan sesi, respon, label Hot/Warm/Cold, tanda closing, dan teks laporan. Dipakai web dan penghubung, jadi angkanya selalu sama |
| `web/` | Aplikasi (Vite, tanpa framework). `npm run build` untuk versi asli, `npm run build:contoh` untuk versi dengan data karangan |
| `firebase/` | Aturan akses, indeks, dan ujinya |
| `scripts/` | Pemasangan ke Firebase dan pemeriksaan sesudahnya |
| `test/` | Uji hitungan dan uji alur di browser |

## Memasang

Push ke branch `claude/wa-tracking-iw`, atau jalankan workflow **Deploy WA Tracking IW**. Dari komputer sendiri:

```bash
cd apps/wa-tracking-iw
npm --prefix web ci && npm --prefix web run build && npm --prefix web run build:contoh
npm install --no-save firebase-tools@16.0.1
FIREBASE_TOKEN="$(cat token-firebase.txt)" node scripts/pasang-firebase.mjs
```

Skrip hanya memakai project Firebase bernama "WA Tracking Inti Warna". Yang sudah ada dipakai lagi, data chat dan akun tidak disentuh.

## Peran

| Peran | Toko | Bisa apa |
|---|---|---|
| Admin | Semua | Semua menu, termasuk Toko, Pengguna, dan Pengaturan |
| Manajemen, SPV Area | Semua atau pilihan | Melihat, menandai hasil, mereview |
| Kepala Toko | Satu | Menandai hasil, mereview, menautkan WhatsApp |
| Tim Toko | Satu | Menandai hasil |

Hak akses dijaga di database (`firebase/firestore.rules`), bukan hanya di tampilan.

## Menguji

```bash
node --test test/*.test.mjs                                   # hitungan
npm --prefix firebase ci
npx firebase-tools@16.0.1 emulators:exec --only firestore --project demo-wa-iw "npm --prefix firebase test"          # aturan akses
npx firebase-tools@16.0.1 emulators:exec --only auth,firestore --project demo-wa-iw "node test/alur-web.mjs"         # alur di browser, butuh Playwright
```
