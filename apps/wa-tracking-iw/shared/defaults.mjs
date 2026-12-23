// Data awal WA Tracking Inti Warna. Dipakai web dan penghubung.
// Semua yang bertanda ASUMSI bisa diubah admin di menu Pengaturan tanpa mengubah kode.

export const APP = {
  nama: "WA Tracking",
  klien: "Inti Warna",
  slogan: "Memberi Warna untuk Bahagia",
  versi: "1.0.0",
};

export const PERAN = {
  admin: "Admin",
  manager: "Manajemen",
  leader: "Kepala Toko",
  staff: "Tim Toko",
};

export const KET_PERAN = {
  admin: "Semua toko dan semua menu",
  manager: "Melihat toko sesuai cakupan, menandai hasil, dan mereview chat. Tidak bisa menautkan WhatsApp atau mengubah pengaturan. Pakai peran ini untuk SPV Area",
  leader: "Tokonya sendiri. Bisa menautkan WhatsApp, menandai hasil, dan mereview chat",
  staff: "Tokonya sendiri. Bisa menandai hasil. Review chat hanya melihat, tanpa Dashboard",
};

// 10 toko aktif. Warna diambil dari pita warna Brand Guideline Inti Warna. Semuanya bisa diubah admin di menu Toko.
export const TOKO_AWAL = [
  { kode: "ARIFIN", nama: "IW Arifin Ahmad", pendek: "Arifin", area: "Area 2", warna: "#542391" },
  { kode: "TJ", nama: "Tunas Jaya", pendek: "Tunas Jaya", area: "Area 2", warna: "#A3058E" },
  { kode: "AF", nama: "Al Fatih", pendek: "Al Fatih", area: "Area 1", warna: "#C13B63" },
  { kode: "BW", nama: "Butik Warna", pendek: "Butik Warna", area: "Area 2", warna: "#F0A718" },
  { kode: "PSP", nama: "IW Pasir Putih", pendek: "Pasir Putih", area: "Area 1", warna: "#FEDA00" },
  { kode: "UBA", nama: "IW Ujung Batu", pendek: "Ujung Batu", area: "Area 1", warna: "#ADB73C" },
  { kode: "PYK", nama: "IW Payakumbuh", pendek: "Payakumbuh", area: "Area 1", warna: "#007A1E" },
  { kode: "HR", nama: "IW Harapan Raya", pendek: "Harapan Raya", area: "Area 2", warna: "#0071BF" },
  { kode: "KTP", nama: "IW Kertapati", pendek: "Kertapati", area: "Area 2", warna: "#04204C" },
  { kode: "PLAJU", nama: "IW Plaju", pendek: "Plaju", area: "Area 2", warna: "#5A6781" },
].map((t, i) => ({ ...t, urut: i + 1, aktif: true, jamBuka: "", jamTutup: "" }));

export const WARNA_PITA = ["#542391", "#A3058E", "#C13B63", "#F0A718", "#FEDA00", "#ADB73C", "#007A1E", "#0071BF", "#04204C", "#5A6781"];

export const HASIL = {
  "": "Belum ditandai",
  closing: "Closing (beli)",
  tidak: "Tidak closing",
  bukan: "Bukan calon pembeli",
};

export const SUHU = { hot: "Hot", warm: "Warm", cold: "Cold" };

export const STATUS_PERANGKAT = {
  tersambung: "Tersambung",
  "tunggu-qr": "Menunggu scan QR",
  "tunggu-kode": "Menunggu kode tautan",
  menyambung: "Menyambung",
  "menyambung-ulang": "Menyambung ulang",
  belum: "Belum tersambung",
  dikeluarkan: "Dikeluarkan dari HP",
  kendala: "Ada kendala",
};

export const SETELAN_AWAL = {
  // Definisi dan target
  slaMenit: 5,
  targetSla: 0.8, // ASUMSI
  targetKonversi: 0.3, // ASUMSI
  jedaSesiJam: 12,
  autoReplyDetik: 10,
  autoReplyMinKarakter: 25,
  menungguLamaMenit: 15, // tanda "Menunggu lama"
  tandaiSetelahJam: 2, // ASUMSI: sesi yang diam 2 jam sudah boleh ditandai
  targetSkor: 80, // ASUMSI
  targetReview: 5, // chat direview per toko per minggu
  retensiHari: 90,
  riwayatHari: 30,

  // Jam buka: 08.00-17.00 setiap hari. Bisa diatur per toko.
  jamBuka: "08:00",
  jamTutup: "17:00",
  waktu: [
    { kode: "pagi", nama: "Pagi", mulai: "08:00", selesai: "12:00" },
    { kode: "siang", nama: "Siang", mulai: "12:00", selesai: "17:00" },
  ],

  // Kata kunci: ASUMSI untuk percakapan toko cat sehari-hari. Tanda * berarti semua akhiran (harga* = harga, harganya).
  // Jumlah barang seperti "2 pail" atau "3 galon" selalu dibaca Hot, kecuali di pertanyaan harga (aturan tetap di engine.mjs).
  kataHot: [
    "mau pesan", "saya pesan", "sy pesan", "aku pesan", "pesan ya", "pesan dong", "pesan yang", "mau order", "order", "checkout",
    "mau beli", "saya beli", "sy beli", "beli ya", "beli dong", "beli yang", "mau ambil", "saya ambil", "ambil ya", "ambil sekarang", "jadi ambil", "jadi beli", "jadi pesan", "jadi order",
    "tolong siapkan", "siapkan", "siapin", "disiapkan", "booking", "antar ke", "antar ya", "anterin", "diantar", "dianter", "bisa antar", "kirim ke", "kirimkan", "bisa kirim*", "bisa dikirim*",
    "gosend", "gojek", "grab", "maxim", "transfer", "tf", "rekening", "norek", "no rek", "qris", "cod", "nota", "invoice", "bayar*", "totalnya", "total berapa",
    "alamat saya", "alamat kirim", "alamat pengiriman", "share loc", "sharelok", "shareloc",
  ],
  kataWarm: [
    "harga*", "hrg", "berapa*", "brp", "brapa", "ready", "stok*", "stock", "tersedia", "ada ga", "ada gak", "ada nggak", "ada tidak", "ada ya", "jual", "dijual",
    "ada warna", "kode warna", "katalog*", "kartu warna", "tinting*", "oplos*", "campur warna", "promo*", "diskon*", "ongkir*", "galon*", "pail", "kaleng*", "liter",
    "luas*", "rekomendasi*", "cocok*", "bocor*", "rembes*", "mengelupas", "lembab", "jamur*", "cat", "kuas", "roll", "thinner", "plamir", "dempul", "waterproof*",
    "alamat toko*", "lokasi toko*", "alamatnya", "lokasinya",
  ],
  // Jawaban singkat pelanggan setelah kru mengajak beli: dibaca Hot.
  kataSetuju: ["iya", "iyaa", "ya", "yaa", "ok", "oke", "okay", "okey", "boleh", "bisa", "siap", "mau", "jadi", "gas", "lanjut", "deal", "sip", "baik"],
  // Pelanggan memastikan sudah bayar atau barang sudah diterima.
  kataClosing: [
    "sudah transfer", "sudah saya transfer", "udah transfer", "sdh transfer", "sudah tf", "udah tf", "sdh tf", "sudah bayar", "udah bayar", "sudah dibayar",
    "bukti transfer", "bukti tf", "bukti bayar", "barang sudah sampai", "sudah sampai", "sudah diterima", "sudah terima", "sudah saya terima",
  ],
  // Kru memastikan pembayaran masuk atau barang jalan.
  kataClosingKru: [
    "pembayaran diterima", "pembayaran sudah", "sudah kami terima", "pesanan diproses", "pesanan sudah", "barang dikirim", "sudah dikirim", "sudah kami kirim",
    "sudah diantar", "sedang diantar", "dalam perjalanan", "otw", "terima kasih sudah order", "terima kasih sudah belanja", "terima kasih sudah berbelanja", "terima kasih telah berbelanja",
  ],
  // Kru mengajak beli.
  kataAjakan: [
    "total", "totalnya", "rekening*", "norek", "transfer ke", "bisa transfer", "silakan transfer", "silahkan transfer", "silakan datang", "silahkan datang",
    "silakan mampir", "silahkan mampir", "silakan diambil", "silahkan diambil", "mau diantar", "mau dikirim", "mau diambil", "bisa diantar", "bisa dikirim", "kami antar",
    "kami kirim", "kami siapkan", "saya siapkan", "disiapkan", "mau saya siapkan", "saya buatkan nota*", "ongkir*", "mau order", "mau pesan", "mau berapa", "berapa pail",
    "berapa galon", "berapa kaleng", "order sekarang", "pesan sekarang", "qris", "kirim nota*", "jadi ambil",
  ],
  // Salam pembuka kru.
  kataSalam: [
    "halo", "hallo", "hai", "selamat datang", "selamat pagi", "selamat siang", "selamat sore", "selamat malam", "pagi", "siang", "sore", "malam",
    "assalamualaikum", "assalamu alaikum", "waalaikumsalam", "waalaikum salam", "wa alaikumsalam", "inti warna",
  ],
  // Penutup pelanggan: tidak perlu dibalas lagi.
  kataPenutup: [
    "ok", "oke", "okay", "okee", "baik", "siap", "sip", "noted", "terima kasih", "terimakasih", "makasih", "makasi", "mksh", "trims", "thanks", "thx", "tq", "thank you",
    "iya", "ya", "mantap", "sama sama", "amin", "aamiin",
  ],

  // Alasan tidak closing. "Warna tidak bisa dibuat" khusus toko cat (ASUMSI).
  alasan: [
    { kode: "tanya", nama: "Hanya tanya info/harga", aktif: true },
    { kode: "stok", nama: "Stok kosong/tidak dijual", aktif: true },
    { kode: "harga", nama: "Harga tidak cocok", aktif: true },
    { kode: "diam", nama: "Pelanggan tidak membalas lagi", aktif: true },
    { kode: "ongkir", nama: "Ongkir/jarak", aktif: true },
    { kode: "warna", nama: "Warna tidak bisa dibuat (tinting)", aktif: true },
    { kode: "lambat", nama: "Respon kami lambat", aktif: true },
    { kode: "lain", nama: "Lainnya", aktif: true },
  ],

  // Review chat: 8 pertanyaan. "Hitung kebutuhan cat" khusus toko cat.
  // na = boleh dijawab "Tidak perlu" dan tidak ikut dihitung di skor.
  review: [
    { kode: "salam", nama: "Salam pembuka", ket: "Menyapa dan menyebut Inti Warna", na: false },
    { kode: "sla", nama: "Respon sesuai target waktu", ket: "Balasan pertama tidak lewat batas menit", na: false },
    { kode: "gali", nama: "Gali kebutuhan", ket: "Bidang apa, dalam atau luar, kondisi permukaan", na: false },
    { kode: "info", nama: "Info produk jelas", ket: "Merek, kode warna, ukuran, dan harga", na: false },
    { kode: "hitung", nama: "Hitung kebutuhan cat", ket: "Luas bidang dan jumlah lapis jadi liter atau kaleng", na: true },
    { kode: "alternatif", nama: "Alternatif bila stok kosong", ket: "Menawarkan merek atau warna pengganti", na: true },
    { kode: "ajak", nama: "Ajakan beli", ket: "Mengajak pesan, kirim, atau datang ke toko", na: false },
    { kode: "tutup", nama: "Penutup", ket: "Terima kasih Pak/Bu, murah rezeki", na: false },
  ],
};

// Daftar kata yang bisa diubah admin di Pengaturan, urutan dan keterangannya.
export const DAFTAR_KATA = [
  { kunci: "kataHot", nama: "Hot: niat beli", ket: "Ditulis pelanggan. Bicara pesan, bayar, atau minta dikirim." },
  { kunci: "kataWarm", nama: "Warm: bertanya produk", ket: "Ditulis pelanggan. Tanya harga, stok, warna, atau kebutuhan cat." },
  { kunci: "kataSetuju", nama: "Setuju setelah diajak beli", ket: "Jawaban singkat pelanggan setelah kru mengajak beli. Dibaca Hot." },
  { kunci: "kataClosing", nama: "Tanda closing dari pelanggan", ket: "Pelanggan bilang sudah bayar atau barang sudah diterima." },
  { kunci: "kataClosingKru", nama: "Tanda closing dari kru", ket: "Kru bilang pembayaran masuk atau barang dikirim." },
  { kunci: "kataAjakan", nama: "Ajakan beli dari kru", ket: "Kru menyebut total, rekening, nota, kirim, atau mengajak datang." },
  { kunci: "kataSalam", nama: "Salam pembuka dari kru", ket: "Dicari di balasan pertama kru." },
  { kunci: "kataPenutup", nama: "Penutup dari pelanggan", ket: "Chat seperti ini tidak dianggap menunggu balasan." },
];

export const LAPORAN_AWAL = {
  aktif: false,
  jadwal: "harian", // "harian" | "waktu" (tiap akhir blok waktu: pagi, siang)
  jam: "17:15", // ASUMSI: 15 menit setelah toko tutup
  grupManajemen: "", // id grup WA untuk rekap semua toko
  grupToko: {}, // { KODE: idGrup }
  ringkasManajemen: true,
};

export const DOMAIN_LOGIN = "wa.intiwarna.local";

export const POLA = {
  kodeToko: /^[A-Z0-9]{2,10}$/,
  username: /^[a-z0-9][a-z0-9._-]{2,29}$/,
  warna: /^#[0-9A-Fa-f]{6}$/,
  jam: /^([01]\d|2[0-3]):[0-5]\d$/,
  grup: /^[0-9-]{8,40}@g\.us$/,
};
