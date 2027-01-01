# WA Tracking Inti Warna

Memantau chat WhatsApp setiap toko Inti Warna: siapa yang benar-benar customer, leads, waktu respon, chat yang menunggu balasan, hasil closing, review chat, dan dashboard. Setiap toko punya warna sendiri. Tambah satu toko berarti tambah satu warna.

| Bagian | Isi |
|---|---|
| `shared/` | Pemisah customer dan internal, hitungan sesi, respon, label Hot/Warm/Cold, tanda closing, dan teks laporan. Dipakai web dan penghubung, jadi angkanya selalu sama |
| `web/` | Aplikasi (Vite, tanpa framework). `npm run build` untuk versi asli, `npm run build:contoh` untuk versi dengan data karangan |
| `connector/` | Penghubung WhatsApp: program yang menyala terus, membaca chat semua toko dan menulisnya ke database |
| `firebase/` | Aturan akses, indeks, dan ujinya |
| `scripts/` | Pemasangan ke Firebase dan pemeriksaan sesudahnya |
| `test/` | Uji hitungan, uji alur di browser, dan uji pemasangan penghubung di mesin Linux |

## Tampilan

Gaya dashboard: latar terang, menu samping putih, bilah atas tembus pandang, dan kepala halaman biru tua berisi kartu angka dengan garis 7 hari. Huruf Plus Jakarta Sans. Warna Inti Warna tetap jadi warna utama, dan warna toko tampil di pita atas, kartu toko, dan titik di setiap baris.

- `Ctrl K` (Mac: `⌘ K`) membuka pencarian menu: pindah halaman, pindah toko, ganti terang atau gelap.
- Tombol di kiri logo menyembunyikan menu samping di laptop. Pilihannya diingat di perangkat itu.
- Di HP menu pindah ke bawah layar, tabel berubah jadi kartu.
- Ringkasan Beranda memuat lima kartu angka hari ini: Leads, Respon pertama (median), Rata-rata respon, Dalam 5 menit, dan Closing. Rata-rata respon memakai hitungan laporan grup: chat customer yang belum dibalas ikut dirata-rata sampai saat itu, di jam buka, dan chat yang masuk selagi toko tutup dihitung sejak toko buka (`web/src/rata-respon.js`). Karena itu angkanya biasanya lebih besar daripada median.
- Semua gaya ada di `web/src/styles.css`. Warna diatur lewat variabel di bagian atas file itu, terang dan gelap.
- Versi aplikasi web ada di `web/package.json` dan tampil di halaman Akun Saya. Versi penghubung ada di `connector/package.json`. Rilis yang hanya mengubah `web/` tidak menyalakan ulang penghubung.

## Siapa yang dihitung leads

Leads = customer yang chat lebih dulu **dan** bertanya, atau menyebut barang, harga, pesanan, atau toko. Setiap nomor dinilai dari atas ke bawah, berhenti di aturan pertama yang cocok (`kenaliSesi` di `shared/engine.mjs`):

| Urutan | Tanda | Masuk ke |
|---|---|---|
| 1 | Ditandai orang di menu Leads atau Nomor Internal | Sesuai tandanya |
| 2 | Nomor WhatsApp toko Inti Warna | Internal, Toko IW lain |
| 3 | Anggota grup WhatsApp internal | Internal |
| 4 | Kontak di HP toko memuat kata internal, misalnya SCM, Kru, Kepala Toko | Internal |
| 5 | Kontak memuat kata yang meragukan, misalnya Gudang, Sales, Kurir | Perlu dicek |
| 5a | Toko yang memulai chat, dan nama kontaknya memuat penjual makanan atau keperluan harian, misalnya Donat, Warung, Galon | Perlu dicek |
| 6 | Isi chat berisi urusan dalam, misalnya mutasi stok, setoran, shift, tukar faktur, lamaran kerja | Perlu dicek |
| 7 | Yang menulis menyebut customer sebagai orang lain ("ada customer nanya jotun"), atau memperkenalkan diri dari supplier, kurir, atau gudang ("saya Rudi dari Avian") | Perlu dicek |
| 8 | Nomor yang sama chat ke 3 toko atau lebih dalam 30 hari | Perlu dicek |
| 9 | Nomor yang sama chat 10 kali atau lebih dalam 30 hari | Perlu dicek |
| 10 | Selain itu | Customer |

- **Internal** tidak dihitung leads, respon, atau konversi. **Perlu dicek** belum dihitung sampai ada yang memilih customer atau internal, cukup sekali untuk setiap nomor.
- Kru yang memesan makanan atau keperluan toko memakai HP toko (aturan 5a) bukan customer. Penjual makanan yang chat lebih dulu tetap customer, karena bisa saja ia membeli cat. Kalau nama kontaknya tidak memberi petunjuk, tandai nomornya Internal dari rincian chat, cukup sekali.
- Chat **Perlu dicek** yang dimulai toko tidak dihitung menunggu balasan sampai dipastikan customer. Yang orangnya chat lebih dulu tetap dihitung, karena bisa saja customer.
- Customer yang baru menulis salam, atau hanya memberi kabar seperti "saya sudah di parkiran", masuk **Belum bertanya**, belum leads. Waktu balasnya tetap dinilai.
- Pesan suara tidak bisa dibaca aplikasi. Chatnya dihitung leads bila jawaban kru membahas barang atau harga, atau bila kru menandai hasilnya.
- Orang dalam yang bertanya persis seperti customer dari nomor pribadi yang belum dikenal ("stok catylac 5 kg ada berapa?") tidak bisa dibedakan dari isinya. Yang pasti adalah nomornya: daftarkan lewat grup WhatsApp internal, nama kontak di HP toko, atau impor Excel di Nomor Internal.
- Grup dianggap internal bila berisi 2 nomor toko atau lebih, atau namanya memuat kata internal. Admin bisa mematikan atau menyalakannya. Isi chat grup tidak dibaca.
- Jenis tidak disimpan di chat, tetapi dihitung saat dibuka. Jadi satu tanda langsung berlaku untuk semua toko dan semua chat lama.
- Semua kata bisa diubah di Pengaturan, Kata kunci, dan batas 3 toko dan 10 kali di Pengaturan, Target & waktu. Angka dan daftar awalnya ASUMSI.
- Daftar kata yang tidak diubah admin mengikuti daftar awal versi terbaru.

## Kapan satu chat dianggap selesai

- Satu chat (sesi) selesai bila 12 jam tidak ada pesan. Pesan sesudah itu jadi chat baru. Jedanya bisa diubah di Pengaturan.
- Pengecualian: selama customer masih menunggu balasan, chatnya belum selesai sampai 48 jam sejak pesan terakhirnya. Balasan toko yang datang dalam masa itu masuk ke chat yang sama, dan lamanya dihitung sebagai waktu balas di jam buka (`#sesiMenunggu` di `connector/src/alur.mjs`). Lewat 48 jam, chatnya jadi "tidak dibalas" dan tulisan toko berikutnya adalah chat baru.
- Chat customer yang datang sesudah jeda 12 jam tetap jadi chat baru, supaya hitungan seberapa sering sebuah nomor chat tidak berubah.
- Chat yang masih tertulis menunggu padahal percakapannya berlanjut di chat berikutnya (toko sudah menulis lagi, atau customer menulis lagi dan chat barunya yang menunggu) diberi tanda `dilanjutkan` saat dibaca (`punyaLanjutan` di `shared/engine.mjs`). Chat itu tidak ikut Menunggu balasan, Tidak dibalas, dan rata-rata respon berjalan, di aplikasi maupun di laporan grup. Ini menutup chat yang tercatat sebelum versi 1.3.2 dan kasus customer menulis lagi.
- Pemeriksaan data asli tanpa membuka aplikasi: `atur/periksa-chat.mjs`, ikut jalan di workflow "Atur laporan grup WA Tracking IW". Yang dicetak hanya persen dan jarak waktu.

## Customer yang menutup percakapan sendiri

Customer yang pesan terakhirnya tidak perlu dibalas tidak dihitung menunggu balasan, supaya daftar menunggu dan rata-rata respon tidak membesar karena chat yang sebenarnya sudah selesai.

- Penutup murni: pesan yang isinya hanya kata penutup, stiker, atau emoji, misalnya "ok makasih kak" (`pesanPenutup` di `shared/engine.mjs`, daftar `kataPenutup` bisa diubah di Pengaturan, Kata kunci). "Ok" atau "iya" yang menjawab pertanyaan kru tetap dihitung menunggu, karena kru harus melanjutkan.
- Pamit (sejak web 1.11.0 dan penghubung 1.6.0): ucapan terima kasih yang membawa kata lain, misalnya "Baik kak, makasih infonya, nanti kalau jadi saya ke sana" (`pesanPamit`). Syaratnya ketat supaya customer yang masih butuh jawaban tidak ikut hilang: ada ucapan terima kasih, paling banyak 14 kata, tidak bertanya, tidak memuat tanda mau beli atau sudah bayar, dan tidak memuat permintaan atau janji menunggu (tolong, minta, kirim, tunggu, kabari, cek, dan sejenisnya, daftar `MASIH_PERLU`). Syarat ini ASUMSI dari pola chat di toko. "Makasih kak, yang 5 kg berapa?" dan "makasih, saya tunggu ya" tetap menunggu.
- Pertanyaan yang belum dijawab tetap menunggu sejak pertanyaannya, walaupun customer lalu pamit.
- Chat lama: penghubung menghitung ulang sekali sesudah versi ini menyala (`VERSI_ANGKA` 3). Chat yang tertulis menunggu padahal sudah ditutup customer berhenti menunggu. Arah sebaliknya tidak pernah ditulis.

## Customer yang sudah dilayani di luar chat

Tidak semua chat selesai di WhatsApp toko: ada customer yang ditelepon, datang ke toko, atau akhirnya dilayani toko lain. Chat seperti itu dulu terus tertulis menunggu balasan.

- Di rincian chat yang menunggu ada tombol **Tidak perlu dibalas lagi** dengan empat alasan: sudah ditelepon, customer datang ke toko, dilayani toko lain, dijawab lewat jalur lain (`LUAR` di `shared/defaults.mjs`, daftarnya ASUMSI dari kejadian di toko).
- Chat yang ditandai keluar dari Menunggu balasan dan Tidak dibalas, di aplikasi dan di laporan grup. Bila belum pernah dibalas, chat itu tidak ikut rata-rata waktu respon, karena kapan customernya dilayani tidak diketahui. Chatnya tetap dihitung leads.
- Tandanya gugur sendiri begitu ada pesan baru sesudahnya (`ditanganiLuar` di `shared/engine.mjs`), jadi pertanyaan baru dari customer yang sama tetap dihitung menunggu.
- Yang bisa menandai dan membatalkan: Admin, Manajemen, dan Kepala Toko untuk tokonya. Tim Toko tidak bisa, supaya chat yang terlambat dibalas tidak bisa dikeluarkan dari hitungan oleh yang membalasnya. Dijaga `firestore.rules`, dan setiap tanda masuk Catatan Aktivitas dengan nama dan alasannya. Di Excel tertulis "Di luar chat" beserta alasannya.
- Pemilik bisa meminta chat tertentu ditandai tanpa membuka aplikasi: `atur/tandai-luar.json` dan `atur/tandai-luar.mjs`, jalan di workflow "Atur laporan grup WA Tracking IW". Chat ditunjuk dengan kode toko dan jam mulai menunggunya (seperti di Beranda), tanpa nama dan nomor, dan hanya ditandai bila tepat satu chat menunggu yang cocok. Selama `terapkan` false, alat ini hanya memeriksa.
- Penipu, spam, atau salah sambung tidak memakai tombol ini: tandai **Bukan calon pembeli** di Hasil chat, dan chatnya keluar dari hitungan leads, respon, dan menunggu.

## Customer yang langsung menelepon

Ada customer yang bertanya lewat chat lalu langsung menelepon WhatsApp toko, dan dilayani lewat telepon itu. Dulu catatan panggilan dilewati penghubung, jadi chatnya terus tertulis menunggu balasan dan waktu responnya terus berjalan.

- Telepon WhatsApp yang **tersambung** dihitung sebagai balasan toko di chat yang sedang berjalan, pada jam telepon itu diangkat (`tipe: "telepon"` dengan arah keluar, lihat `hitungSesi` di `shared/engine.mjs`). Chatnya keluar dari Menunggu balasan, waktu responnya berhenti di jam itu, dan angka yang sama dipakai Beranda, Leads, Excel, dan laporan grup. Bentuk laporan grup tidak berubah.
- Di rincian chat tertulis "[Panggilan] Dari customer, tersambung 4 mnt" dengan keterangan "Dijawab lewat telepon setelah ...". Di Excel, kolom Catatan hasil menulis "Ada telepon yang tersambung di chat ini".
- Penghubung membacanya dari dua sumber, mana yang datang lebih dulu: kabar panggilan dari WhatsApp (berdering lalu diangkat di HP toko, `#terimaPanggilan` di `connector/src/perangkat.mjs`) dan catatan panggilan di dalam chat yang memuat lama bicaranya (`bacaPanggilan` di `connector/src/pesan.mjs`). Panggilan yang berakhir dengan alasan "diangkat di perangkat lain" juga dihitung diangkat, karena perangkat lain itu HP toko. Dua kabar untuk telepon yang sama dalam 15 menit digabung jadi satu.
- Telepon bukan balasan otomatis, tidak dinilai salam, ajakan beli, atau tanda closing, dan tidak dihitung sebagai pesan kru.
- Yang **tidak** dihitung: telepon yang tidak diangkat, ditolak, atau putus sebelum tersambung, panggilan grup, dan telepon dari nomor yang belum punya chat (telepon saja tidak membuka chat atau leads baru, ASUMSI: leads dihitung dari customer yang bertanya lewat chat).
- Customer yang menulis lagi sesudah telepon dihitung menunggu lagi, sama seperti sesudah balasan biasa.
- Chat sebelum versi ini (web 1.10.0, penghubung 1.5.0) tidak bisa dihitung ulang, karena catatan panggilannya dulu tidak disimpan. Untuk chat lama pakai tombol **Tidak perlu dibalas lagi** dengan alasan sudah ditelepon.
- Telepon lewat pulsa biasa (bukan WhatsApp) tidak terlihat penghubung. Itu juga tetap memakai tombol di atas.
- Workflow "Periksa penghubung WA Tracking IW" menulis baris "Telepon: ..." yang hanya menjawab ya atau tidak: sejak penghubung menyala, apakah sudah ada telepon masuk yang terbaca, yang diangkat, dan catatan panggilan di chat, ditambah alasan panggilan berakhir yang pernah terbaca (kata dari WhatsApp seperti "timeout"). Nomor dan nama tidak dicetak. Bila telepon masuk sudah terbaca tetapi tidak pernah ada yang terbaca diangkat, baris ini yang menunjukkan kabar apa yang sebenarnya dikirim WhatsApp.

## Closing dari nota belanja kasir

Kasir (POS) mengirim nota belanja lewat WhatsApp toko. Nota itu bukti jadi beli, jadi chatnya tidak perlu ditandai orang lagi.

- Pesan toko dibaca sebagai nota bila memuat tanda nota (awalnya "Rincian Belanja", daftar `kataNota` yang bisa diubah di Pengaturan, Kata kunci) dan baris total dengan rupiahnya (`notaBelanja` di `shared/engine.mjs`). Penawaran harga biasa, misalnya "totalnya Rp 500.000 ya Kak", tidak terbaca sebagai nota.
- Chat customer yang memuat nota dan belum ditandai orang dihitung **Closing** dengan nilai dari total nota, di aplikasi, Excel, dan laporan grup. Di rincian chat tertulis "Closing otomatis". Dua nota berbeda di satu chat dijumlahkan, nota yang sama dikirim dua kali dihitung sekali.
- Nota yang dikirim sebelum customer menulis apa pun tidak dihitung: itu nota pembeli yang datang langsung ke toko, bukan hasil chat. Dengan begitu konversi chat tidak ikut naik karena penjualan di toko.
- Tanda dari orang selalu menang. Closing otomatis tidak disimpan sebagai tanda (`hasilNota` dipasang saat dibaca, lihat `kenaliSemua`), jadi begitu ada yang memilih Tidak closing atau Bukan calon pembeli, pilihan itu yang dipakai. Bila tandanya dihapus, chatnya kembali closing otomatis.
- Chat yang masih Perlu dicek tidak dihitung closing sampai dipastikan customer.
- Chat lama: penghubung membaca ulang chat yang isinya masih disimpan satu kali sesudah versi ini menyala (`VERSI_ANGKA` di `shared/engine.mjs`, `lengkapi` di `connector/src/alur.mjs`). Yang ditulis hanya angka nota di chat yang memuat nota. Angka lain dan tanda dari orang tidak disentuh.
- Batasnya: customer yang bertanya hari ini lalu membeli lebih dari 12 jam kemudian mendapat notanya di chat baru yang dimulai toko, jadi chat pertanyaannya belum otomatis closing dan masih perlu ditandai.

## Memasang aplikasinya

Push ke branch `claude/wa-tracking-iw`, atau jalankan workflow **Deploy WA Tracking IW**. Dari komputer sendiri:

```bash
cd apps/wa-tracking-iw
npm --prefix web ci && npm --prefix web run build && npm --prefix web run build:contoh
npm install --no-save firebase-tools@16.0.1
FIREBASE_TOKEN="$(cat token-firebase.txt)" node scripts/pasang-firebase.mjs
```

Skrip hanya memakai project Firebase bernama "WA Tracking Inti Warna". Yang sudah ada dipakai lagi, data chat dan akun tidak disentuh.

## Penghubung WhatsApp

Satu program untuk semua toko. Setiap toko ditautkan satu kali, seperti WhatsApp Web: scan QR, atau ketik kode 8 huruf. Ada dua cara:

- **Toko menautkan sendiri.** Admin menekan **Buat akun toko** di menu WhatsApp Toko, lalu meneruskan pesannya ke grup toko. Lihat Akun toko di bawah.
- **Admin atau kepala toko** menekan Tautkan di menu WhatsApp Toko.

- **Hanya membaca.** Tidak pernah mengirim pesan dari nomor toko, tidak menandai dibaca, dan tidak tampil online, jadi notifikasi di HP toko tetap muncul.
- Isi chat grup tidak dibaca. Dari grup hanya diambil nama dan anggotanya, untuk mengenali nomor internal.
- Foto dan pesan suara tidak diunduh. Yang dicatat hanya bahwa ada foto atau pesan suara.
- Isi chat dihapus sendiri setelah 90 hari (Pengaturan). Angka dan hasilnya tetap ada.
- HP toko perlu online paling lama setiap 14 hari, kalau tidak WhatsApp memutus tautannya.
- Reset sandi, hapus pengguna, hitung ulang, dan laporan ke grup dijalankan oleh penghubung. Tanpa penghubung, tombolnya memberi tahu bahwa penghubung belum menyala.
- WhatsApp tidak menyediakan jalur resmi untuk cara ini. Tautan bisa diputus sewaktu-waktu, dan nomor yang dipakai mengirim pesan massal tetap berisiko diblokir WhatsApp.

### Akun toko

Satu akun untuk semua toko, bisa dipakai di banyak HP sekaligus. Gunanya hanya menautkan WhatsApp, sesudah itu toko tidak perlu membuka aplikasi lagi.

- Yang terbuka hanya nama toko dan status tautannya. Chat, leads, angka, nomor internal, dan pengaturan tertutup di database.
- Toko yang sudah tersambung, atau sedang terputus sebentar, tidak bisa ditimpa atau diputus dari akun ini.
- Setiap toko punya tautan sendiri, misalnya `#tautkan/ARIFIN`, jadi tidak perlu memilih dari daftar.
- Sesudah tersambung, halamannya menampilkan nomornya dan bertanya "Benar ini nomor WhatsApp IW Arifin Ahmad?". Chatnya baru disimpan setelah dijawab benar, atau setelah 10 menit tanpa jawaban. Kalau dijawab salah toko, tautannya dilepas dan tidak ada chat yang tersimpan.
- Kata sandinya dipakai bersama, jadi tidak diminta diganti saat pertama masuk. **Ganti kata sandi** mengeluarkan semua HP yang memakainya. WhatsApp yang sudah tersambung tetap tersambung.

### Laporan ke grup WhatsApp

Satu pesan berisi rekap semua toko, terkirim sendiri setiap hari jam 12.00 dan 17.00 WIB. Admin mengaturnya di Pengaturan, Laporan grup: tautkan nomor pengirim, pilih grup, Simpan.

- Isinya hanya hari itu. Setiap kiriman melaporkan jamnya sendiri: jam 12.00 berisi chat yang masuk 08.00 sampai 12.00, jam 17.00 berisi chat 12.00 sampai 17.00. Jamnya tertulis di baris kedua pesan, dan mengikuti jam kirim yang dipilih.
- Chat yang masuk selagi toko tutup ikut kiriman pertama hari berikutnya, karena waktu responnya memang baru dihitung sejak toko buka.
- Yang ditulis: leads, rata-rata waktu respon, chat yang masih menunggu, closing, lalu angka yang sama per toko. Kiriman kedua dan seterusnya menutup dengan satu baris angka seluruh hari itu.
- Rata-rata waktu respon ikut menghitung chat yang belum dibalas: lamanya dihitung sampai laporan dikirim. Sepuluh chat, sembilan dibalas dengan jumlah 55 menit dan satu belum dibalas sejak 4 jam, rata-ratanya (55 + 240) / 10 = 29,5 menit. Persen "dibalas dalam 5 menit" tidak ditulis di laporan grup, tetapi tetap ada di Beranda dan Dashboard.
- Rekap yang sama bisa dikirim ke beberapa grup, paling banyak lima: tombol **Tambah grup** di bawah grup pertama. Semua grup menerima isi yang sama, dan grup yang gagal dicoba lagi sendiri tanpa mengulang grup yang sudah terkirim.

- Pengirimnya nomor WhatsApp lain yang khusus, bukan nomor toko, dan harus sudah menjadi anggota grup tujuan. Hanya admin yang bisa menautkannya.
- Chat yang masuk ke nomor pengirim tidak disimpan dan tidak dihitung. Nomornya dianggap internal di semua toko.
- Rekap semua toko tidak memuat nama atau nomor customer. Rupiah closing hanya ditulis bila dicentang.
- Toko yang sudah tersambung semua belum cukup. Selama nomor pengirimnya belum ditautkan atau grupnya belum dipilih, Beranda dan WhatsApp Toko memberi tahu admin.
- Selama belum ada WhatsApp toko yang ditautkan, laporannya dilewati dan dicatat di Riwayat kirim.
- Nomor pengirim sedang terputus: laporannya ditahan, lalu dikirim begitu tersambung, paling lambat 90 menit setelah jamnya.
- Laporan yang sama selalu memakai tanda pengenal yang sama, jadi percobaan ulang tidak membuat pesan kembar di grup.
- Cara lain tetap ada: nomor yang disambungkan di Fonnte.
- Halaman Laporan grup menulis kapan dan oleh siapa pengaturannya terakhir diubah.
- **Kunci.** Jam kirim dan grup tujuan bisa dikunci untuk satu akun admin. Selama dikunci, admin lain hanya bisa melihatnya, dan itu dijaga aturan database, bukan hanya tampilan. Kunci tidak bisa dipasang atau dilepas dari aplikasi: isi `"kunci": "admin-pertama"` (akun admin yang dibuat paling dulu), `"kunci": "tutup"` (tidak ada akun yang bisa mengubah dari aplikasi, perubahan hanya lewat berkas ini), atau `"kunci": "lepas"` di `atur/laporan-grup.json`, lalu `"terapkan": true`. Tanpa baris `kunci`, alat itu hanya melaporkan keadaannya.
- Alat `atur/` juga mencetak perubahan laporan grup hari itu: jam berapa, lewat alat atau akun admin ke berapa, dan jam kirim yang disimpan, lalu rekap pagi hari itu: jam terkirimnya, jumlah grupnya, dan dengan atau tanpa gambar. Nama orang dan nama grup tidak ikut tercetak.

### Rekap pagi dengan grafik

Sejak web 1.12.0 dan penghubung 1.7.0 ada satu kiriman tambahan setiap pagi, jam 08.00 WIB, ke grup rekap semua toko yang sama. Kiriman jam 12.00 dan 17.00 tidak berubah.

- Isinya satu foto dengan keterangan. Keterangannya tiga bagian: angka seluruh rentang (leads, rata-rata respon, closing), lalu sehari penuh kemarin, lalu kemarin per toko.
- Fotonya grafik batang rata-rata respon harian (sejak web 1.12.2 dan penghubung 1.7.2, sebelumnya garis): satu baris untuk semua toko, lalu satu baris per toko. Satu batang satu tanggal, angkanya dalam menit di atas batang dan tanggalnya di bawah. Batang kemarin berwarna biru tua. Di sebelah nama toko ada rata-rata, leads, dan closing seluruh rentang.
- Rentang: sejak aplikasi dipasang (`MULAI_PAKAI` di `shared/defaults.mjs`, 24 Des 2026) sampai kemarin. Mulai Februari 2027 rentangnya bulan berjalan, dari tanggal 1 sampai kemarin. Di awal bulan, sebelum genap 7 hari, yang dipakai 7 hari terakhir, jadi grafiknya tidak pernah tinggal satu hari (`rentangTren` di `shared/harian.mjs`).
- Sampai 14 hari, angka semua tanggal tertulis. Lebih dari itu semua hari digambar sebagai batang kecil, dan 7 hari terakhir digambar besar dengan angkanya supaya masih terbaca di HP.
- Angka satu hari: rata-rata waktu respon semua chat customer yang mulai dihitung hari itu. Chat yang belum dibalas ikut dihitung sampai toko tutup hari itu, walaupun besoknya dibalas. Jadi angka sebuah tanggal sama dengan keadaan sore hari itu dan tidak berubah lagi sesudahnya. Hitungannya sama dengan kartu "Rata-rata respon" di Beranda (`rataResponHari` di `shared/harian.mjs`).
- Semua toko memakai skala yang sama supaya bisa dibandingkan. Angka yang sesuai target diberi kotak hijau. Hari tanpa chat customer ditulis "-" dan tidak punya batang. Nilai yang jauh di atas skala batangnya digambar setinggi skala dan terbelah, dan angkanya tetap tertulis utuh.
- Gambarnya dibuat di mesin penghubung (`connector/src/gambar.mjs`: SVG dari `shared/grafik-tren.mjs` menjadi JPEG, huruf Plus Jakarta Sans), lalu dikirim dari nomor pengirim. Tidak ada layanan luar yang dipakai, dan gambarnya tidak memuat nama atau nomor customer.
- Bila gambarnya tidak bisa dibuat atau diunggah, yang terkirim teksnya saja dan itu dicatat di Riwayat kirim. Lewat Fonnte juga teks saja.
- Menyalakan dan mematikan: centang **Rekap pagi dengan grafik** di Pengaturan, Laporan grup, atau `"jamPagi": "08:00"` (kosong untuk mematikan) di `atur/laporan-grup.json` selama pengaturannya dikunci. Rekap pagi yang dinyalakan sesudah jamnya lewat mulai terkirim hari berikutnya.
- Mengirim sekali di luar jam tetapnya: isi `"pagiSekali": { "tanggal": "2027-01-01", "jam": "10:30" }` dan `"terapkan": true` di `atur/laporan-grup.json`. Jamnya harus beberapa menit ke depan. Sesudah terkirim, jalankan lagi workflow yang sama: jam tetapnya dipasang kembali. Penghubung hanya mengirim satu rekap pagi per hari, jadi tidak bisa terkirim dua kali.
- Pratinjau dan **Kirim tes** ada di halaman yang sama: pilih "Rekap pagi dengan grafik (kemarin)".
- Keterangan foto di WhatsApp paling banyak 1024 huruf. Sepuluh toko yang ramai masih muat. Bila lebih, fotonya dikirim dengan dua baris judul lalu rinciannya menyusul sebagai pesan teks.
- Begitu dinyalakan, penghubung menguji sekali bahwa gambar bisa dibuat, bisa diunggah dari nomor pengirim, dan rekap kemarin bisa disusun dari angka sungguhan, tanpa mengirim pesan apa pun. Hasilnya, hanya ya atau tidak, terbaca di workflow "Periksa penghubung WA Tracking IW".

### Di Google Cloud (disarankan)

Satu mesin `e2-micro` di project Firebase yang sama, dibuat oleh workflow **Penghubung WA Tracking IW**. Mesinnya berbayar, jadi ada dua syarat:

1. `connector/deploy/mesin.json` berisi `"setuju": true`. Kalau `false`, workflow hanya memeriksa syarat dan menampilkan harga resmi Google.
2. Pemilik memilih akun pembayaran di [halaman Google](https://console.cloud.google.com/billing/linkedaccount?project=wa-tracking-iw). Workflow menunggu paling lama 50 menit. Kalau lewat, jalankan ulang job `pasang`.

- Tidak ada pintu masuk dari internet: jaringannya sendiri, tanpa aturan masuk dan tanpa kunci SSH.
- Hak mesinnya hanya database, akun pengguna, dan catatan kerja di project ini.
- Setiap push memasang versi baru sendiri dalam 2 menit. Versi yang tidak bisa menyala dikembalikan ke versi sebelumnya.
- Tautan WhatsApp disimpan di cakram mesin, `/var/lib/wa-tracking-iw`. Bila mesinnya hilang, toko cukup menautkan lagi. Chat yang sudah tersimpan tidak ikut hilang.

### Kurir titipan

Sejak penghubung 1.8.0 mesin itu juga menjalankan program kedua, `wa-kurir`. Tugasnya mengirim foto grafik titipan satu aplikasi lain milik pemilik yang sama ke WhatsApp, dari nomor milik aplikasi itu. Kodenya di `connector/src/kurir`.

- Terpisah dari penghubung toko: layanan, pengguna sistem, folder data (`/var/lib/wa-kurir`), nomor WhatsApp, dan databasenya sendiri. Penghubung toko selalu didahulukan, dan kurir yang dihentikan lebih dulu bila memori mesin habis. Kurir yang rusak tidak menggagalkan pemasangan versi baru penghubung toko.
- Menyala hanya bila pemilik aplikasi itu memberi peran **Cloud Datastore User** di projectnya ke akun layanan mesin ini, `penghubung-wa@wa-tracking-iw.iam.gserviceaccount.com`. Kurir memeriksanya setiap 2 menit. Mencabut peran itu menghentikan kurir. Nama projectnya tidak ditulis di repo, hanya sidik sha256-nya di `penitip.mjs`.
- Aplikasi penitip menulis titipannya di database miliknya sendiri, koleksi `st_kurir_kirim`, lalu membaca jawabannya di dokumen yang sama. Semua isi koleksinya dijelaskan di awal `kurir.mjs`. Aturan akses aplikasi itu tidak boleh membuka koleksi `st_kurir*` untuk penggunanya.
- Kurir hanya mengirim. Chat yang masuk ke nomornya tidak dibuka dan tidak disimpan.
- Paling banyak 60 kiriman dalam 24 jam, satu per satu dengan jeda 3 sampai 6 detik. Titipan yang lewat waktunya tidak dikirim. Kalau fotonya gagal, pesan teks cadangannya yang dikirim.
- Titipan dan perintah dihapus setelah 7 hari, dan gambarnya langsung dihapus begitu terkirim.
- Catatan pemasangan mesin menulis keadaannya dengan awalan "kurir titipan:", tanpa nama aplikasi, nomor, atau grup.

### Di komputer sendiri

Komputernya harus menyala dan online terus. Perlu Node.js 22.13 atau lebih baru, dan berkas kunci dari Firebase Console, Project settings, Service accounts. Berkas itu rahasia dan tidak boleh masuk repo.

```bash
cd apps/wa-tracking-iw/connector
npm ci --omit=dev --ignore-scripts
FIREBASE_PROJECT=wa-tracking-iw KUNCI_FIREBASE=/lokasi/kunci.json DATA_DIR=/lokasi/data npm start
```

Hanya satu penghubung yang boleh menyala. Yang kedua menolak jalan selama yang pertama masih melapor.

## Peran

| Peran | Toko | Bisa apa |
|---|---|---|
| Admin | Semua | Semua menu, termasuk Toko, Pengguna, dan Pengaturan |
| Manajemen, SPV Area | Semua atau pilihan | Melihat, menandai hasil, mereview, menandai customer atau internal |
| Kepala Toko | Satu | Menandai hasil, mereview, menandai customer atau internal, menautkan WhatsApp |
| Tim Toko | Satu | Menandai hasil. Tidak bisa menandai internal, supaya chat yang terlambat dibalas tidak bisa dikeluarkan dari hitungan |
| Akun Toko | Semua, dipakai bersama | Hanya menautkan WhatsApp toko. Tidak bisa membuka chat, leads, atau angka |

Hak akses dijaga di database (`firebase/firestore.rules`), bukan hanya di tampilan.

## Menguji

```bash
node --test test/*.test.mjs                                   # hitungan
npm --prefix connector ci && npm --prefix connector test      # penghubung, WhatsApp dan Google tiruan
npm --prefix firebase ci
npx firebase-tools@16.0.1 emulators:exec --only firestore --project demo-wa-iw "npm --prefix firebase test"          # aturan akses
npx firebase-tools@16.0.1 emulators:exec --only auth,firestore --project demo-wa-iw "node test/alur-web.mjs"         # alur di browser, butuh Playwright
npx firebase-tools@16.0.1 emulators:exec --only auth,firestore --project demo-wa-iw "node test/alur-penghubung.mjs"  # penghubung bersama aplikasinya, butuh Playwright
npx firebase-tools@16.0.1 emulators:exec --only auth,firestore --project demo-wa-iw "node test/alur-lengkapi.mjs"    # penghubung melengkapi chat lama sekali, tanpa browser
```

`test/alur-penghubung.mjs` memakai jam yang sebenarnya dan membuat satu chat 3 menit sebelum "sekarang". Bila dijalankan dalam 5 menit sesudah jam 12.00 WIB, atau sesudah jam 17.00 WIB sampai tengah malam, chat itu jatuh di luar rentang laporan yang sedang berjalan dan langkah pratinjau dan kiriman terjadwal gagal. Jalankan di jam buka toko.

`test/uji-mesin.mjs` memasang penghubung di mesin Linux sungguhan lalu meminta QR ke server WhatsApp yang asli. Uji ini mengubah sistem, jadi hanya dijalankan di GitHub Actions.
