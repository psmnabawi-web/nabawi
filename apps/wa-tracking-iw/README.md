# WA Tracking Inti Warna

Memantau chat WhatsApp setiap toko Inti Warna: siapa yang benar-benar customer, leads, waktu respon, chat yang menunggu balasan, hasil closing, review chat, dan dashboard. Setiap toko punya warna sendiri. Tambah satu toko berarti tambah satu warna.

| Bagian | Isi |
|---|---|
| `shared/` | Pemisah customer dan internal, hitungan sesi, respon, label Hot/Warm/Cold, tanda closing, dan teks laporan. Dipakai web dan penghubung, jadi angkanya selalu sama |
| `web/` | Aplikasi (Vite, tanpa framework). `npm run build` untuk versi asli, `npm run build:contoh` untuk versi dengan data karangan |
| `firebase/` | Aturan akses, indeks, dan ujinya |
| `scripts/` | Pemasangan ke Firebase dan pemeriksaan sesudahnya |
| `test/` | Uji hitungan dan uji alur di browser |

## Siapa yang dihitung leads

Leads = customer yang chat lebih dulu **dan** bertanya. Setiap nomor dinilai dari atas ke bawah, berhenti di aturan pertama yang cocok (`kenaliSesi` di `shared/engine.mjs`):

| Urutan | Tanda | Masuk ke |
|---|---|---|
| 1 | Ditandai orang di menu Leads atau Nomor Internal | Sesuai tandanya |
| 2 | Nomor WhatsApp toko Inti Warna | Internal, Toko IW lain |
| 3 | Anggota grup WhatsApp internal | Internal |
| 4 | Kontak di HP toko memuat kata internal, misalnya SCM, Kru, Kepala Toko | Internal |
| 5 | Kontak memuat kata yang meragukan, misalnya Gudang, Sales, Kurir | Perlu dicek |
| 6 | Isi chat berisi urusan dalam, misalnya surat jalan, setoran, lamaran kerja | Perlu dicek |
| 7 | Nomor yang sama chat ke 3 toko atau lebih | Perlu dicek |
| 8 | Selain itu | Customer |

- **Internal** tidak dihitung leads, respon, atau konversi. **Perlu dicek** belum dihitung sampai ada yang memilih customer atau internal, cukup sekali untuk setiap nomor.
- Customer yang baru menulis halo atau salam masuk **Baru menyapa**, belum leads. Waktu balasnya tetap dinilai.
- Grup dianggap internal bila berisi 2 nomor toko atau lebih, atau namanya memuat kata internal. Admin bisa mematikan atau menyalakannya. Isi chat grup tidak dibaca.
- Jenis tidak disimpan di chat, tetapi dihitung saat dibuka. Jadi satu tanda langsung berlaku untuk semua toko dan semua chat lama.
- Semua kata bisa diubah di Pengaturan, Kata kunci. Daftar awalnya ASUMSI.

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
| Manajemen, SPV Area | Semua atau pilihan | Melihat, menandai hasil, mereview, menandai customer atau internal |
| Kepala Toko | Satu | Menandai hasil, mereview, menandai customer atau internal, menautkan WhatsApp |
| Tim Toko | Satu | Menandai hasil. Tidak bisa menandai internal, supaya chat yang terlambat dibalas tidak bisa dikeluarkan dari hitungan |

Hak akses dijaga di database (`firebase/firestore.rules`), bukan hanya di tampilan.

## Menguji

```bash
node --test test/*.test.mjs                                   # hitungan
npm --prefix firebase ci
npx firebase-tools@16.0.1 emulators:exec --only firestore --project demo-wa-iw "npm --prefix firebase test"          # aturan akses
npx firebase-tools@16.0.1 emulators:exec --only auth,firestore --project demo-wa-iw "node test/alur-web.mjs"         # alur di browser, butuh Playwright
```
