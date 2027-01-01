// Data awal WA Tracking Inti Warna. Dipakai web dan penghubung.
// Semua yang bertanda ASUMSI bisa diubah admin di menu Pengaturan tanpa mengubah kode.

export const APP = {
  nama: "WA Tracking",
  klien: "Inti Warna",
  slogan: "Memberi Warna untuk Bahagia",
};

export const PERAN = {
  admin: "Admin",
  manager: "Manajemen",
  leader: "Kepala Toko",
  staff: "Tim Toko",
  penaut: "Akun Toko",
};

export const KET_PERAN = {
  admin: "Semua toko dan semua menu",
  manager: "Melihat toko sesuai cakupan, menandai hasil, dan mereview chat. Tidak bisa menautkan WhatsApp atau mengubah pengaturan. Pakai peran ini untuk SPV Area",
  leader: "Tokonya sendiri. Bisa menautkan WhatsApp, menandai hasil, dan mereview chat",
  staff: "Tokonya sendiri. Bisa menandai hasil. Review chat hanya melihat, tanpa Dashboard",
  penaut: "Satu akun untuk semua toko, bisa dipakai di banyak HP. Hanya menautkan WhatsApp toko, tidak bisa membuka chat, leads, dan angka",
};
/** Username akun toko. Sudah terisi waktu tautan toko dibuka, jadi tinggal mengetik kata sandinya. */
export const USERNAME_TOKO = "toko.iw";

// 10 toko aktif. Warna diambil dari pita warna Brand Guideline Inti Warna. Semuanya bisa diubah admin di menu Toko.
export const TOKO_AWAL = [
  { kode: "ARIFIN", nama: "IW Arifin Ahmad", pendek: "Arifin", area: "Area 2", warna: "#542391" },
  { kode: "TJ", nama: "Tunas Jaya", pendek: "Tunas Jaya", area: "Area 2", warna: "#A3058E" },
  { kode: "AF", nama: "Al Fatih", pendek: "Al Fatih", area: "Area 1", warna: "#C13B63" },
  { kode: "BW", nama: "Butik Warna", pendek: "Butik Warna", area: "Area 2", warna: "#F0A718" },
  { kode: "PSP", nama: "IW Pasir Pengaraian", pendek: "Pasir Pengaraian", area: "Area 1", warna: "#FEDA00" },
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

// Chat yang tidak perlu dibalas lagi karena customer sudah dilayani di luar chat WhatsApp toko (ASUMSI, pilihannya dari kejadian di toko).
export const LUAR = {
  telepon: "Sudah ditelepon",
  datang: "Customer datang ke toko",
  tokoLain: "Dilayani toko lain",
  lain: "Dijawab lewat jalur lain",
};

export const SUHU = { hot: "Hot", warm: "Warm", cold: "Cold" };

// Siapa yang chat. Hanya customer yang bisa menjadi Leads.
export const JENIS = { customer: "Customer", cek: "Perlu dicek", internal: "Internal" };
export const BAGIAN = {
  kru: "Kru toko",
  toko: "Toko IW lain",
  scm: "SCM",
  gudang: "Gudang",
  pusat: "Kantor pusat",
  supplier: "Supplier/Sales",
  ekspedisi: "Ekspedisi",
  lain: "Lainnya",
};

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
  batasBanyakToko: 3, // ASUMSI: nomor yang chat ke 3 toko atau lebih dalam 30 hari masuk "Perlu dicek"
  batasSering: 10, // ASUMSI: nomor yang chat 10 kali atau lebih dalam 30 hari masuk "Perlu dicek", biasanya kru, SCM, atau supplier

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
    "gosend", "gojek", "grab", "maxim", "transfer", "tf", "rekening", "norek", "no rek", "qris", "cod", "nota", "notanya", "invoice", "po nya", "kirim po", "bayar*", "totalnya", "total berapa",
    "alamat saya", "alamat kirim", "alamat pengiriman", "share loc", "sharelok", "shareloc",
  ],
  kataWarm: [
    "harga*", "hrg", "berapa*", "brp", "brapa", "ready", "stok*", "stock", "tersedia", "ada ga", "ada gak", "ada nggak", "ada tidak", "ada ya", "jual", "dijual",
    "warna*", "katalog*", "tinting*", "oplos*", "promo*", "diskon*", "ongkir*", "galon*", "pail", "kaleng*", "liter", "ukuran*", "kemasan*", "sampel", "sample",
    "luas*", "rekomendasi*", "cocok*", "bocor*", "rembes*", "mengelupas", "menggumpal", "lembab", "jamur*", "waterproof*", "cat", "catnya", "kuas*", "roll", "thinner", "tiner", "tinner",
    "plamir", "dempul*", "amplas*", "semen", "sealant", "pernis", "politur", "epoxy", "epoksi", "lem", "tembok*", "dinding*", "plafon*", "genteng*", "atap*", "lantai*", "pagar*", "kayu*", "besi",
    "putih", "hitam", "krem", "cream", "merah", "biru", "hijau", "kuning", "coklat", "abu abu", "tosca",
    "jotun*", "nippon*", "dulux*", "catylac*", "avian*", "avitex*", "mowilex*", "propan*", "vinilex*", "no drop*", "nodrop*", "aquaproof*", "sika*",
    "beli*", "belanja*", "pesanan*", "orderan*", "barang saya", "barangnya", "kurirnya", "sopirnya", "supirnya", "drivernya", "grosir*", "reseller*", "member*",
    "alamat toko*", "lokasi toko*", "alamatnya", "lokasinya", "cabang*", "wa toko", "jam buka", "buka jam", "masih buka", "buka sampai", "libur ga", "libur gak", "libur nggak", "libur tidak",
    // logat Minang, Melayu, dan Palembang
    "berapo*", "barapo*", "brapo", "bara", "harago*", "hargo*", "ado dak", "ado ndak", "lai ado", "biso dak", "nganter",
  ],
  // Jawaban singkat customer setelah kru mengajak beli: dibaca Hot.
  kataSetuju: ["iya", "iyaa", "ya", "yaa", "ok", "oke", "okay", "okey", "boleh", "bisa", "siap", "mau", "jadi", "gas", "lanjut", "deal", "sip", "baik"],
  // Customer memastikan sudah bayar atau barang sudah diterima.
  kataClosing: [
    "sudah transfer", "sudah saya transfer", "udah transfer", "sdh transfer", "sudah tf", "udah tf", "sdh tf", "sudah bayar", "udah bayar", "sudah dibayar",
    "bukti transfer", "bukti tf", "bukti bayar", "barang sudah sampai", "sudah sampai", "sudah diterima", "sudah terima", "sudah saya terima",
  ],
  // Kru memastikan pembayaran masuk atau barang jalan.
  kataClosingKru: [
    "pembayaran diterima", "pembayaran sudah", "sudah kami terima", "pesanan diproses", "pesanan sudah", "barang dikirim", "sudah dikirim", "sudah kami kirim",
    "sudah diantar", "sedang diantar", "dalam perjalanan", "otw", "terima kasih sudah order", "terima kasih sudah belanja", "terima kasih sudah berbelanja", "terima kasih telah berbelanja",
  ],
  // Tanda nota belanja dari kasir (POS) yang dikirim toko. Pesan yang memuat kata ini dan baris total dengan rupiahnya dihitung closing, lihat notaBelanja.
  kataNota: ["rincian belanja"],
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
  // Penutup customer: tidak perlu dibalas lagi.
  kataPenutup: [
    "ok", "oke", "okay", "okee", "baik", "siap", "sip", "noted", "terima kasih", "terimakasih", "makasih", "makasi", "mksh", "trims", "thanks", "thx", "tq", "thank you",
    "iya", "ya", "mantap", "sama sama", "amin", "aamiin",
  ],

  // Sapaan customer. Chat yang isinya hanya sapaan belum dihitung sebagai Leads, karena belum ada yang ditanyakan.
  kataSapa: [
    "p", "ping", "tes", "test", "halo", "hello", "hai", "hay", "hi", "hy", "hei", "hey", "permisi", "misi", "punten", "maaf", "maaf ganggu", "maaf mengganggu",
    "selamat pagi", "selamat siang", "selamat sore", "selamat malam", "met pagi", "met siang", "met sore", "met malam", "pagi", "siang", "sore", "malam",
    "assalamualaikum", "assalamu alaikum", "assalamualaikum wr wb", "assalamualaikum warahmatullahi wabarakatuh", "warahmatullahi wabarakatuh", "wr wb", "waalaikumsalam", "waalaikum salam",
    "salam", "salam kenal", "ass", "aslm", "apa kabar", "admin", "toko", "inti warna", "uda", "uni", "da", "ni", "yuk", "mang", "tante", "bro", "sis", "koko", "cece",
  ],

  // Memisahkan customer dan internal. Semuanya ASUMSI dan bisa diubah admin.
  // Nama kontak yang pasti orang dalam. Berlaku bila kru menyimpannya di HP toko, atau bila nama WhatsApp-nya menyebut Inti Warna.
  kataNamaInternal: ["iw", "inti warna", "intiwarna", "scm", "supply chain", "kepala toko", "kepala gudang", "kru", "crew", "hcga", "head office", "kantor pusat"],
  // Nama kontak yang mungkin bukan customer. Hanya masuk "Perlu dicek", tidak langsung dianggap internal.
  kataNamaRagu: [
    "gudang", "warehouse", "spv", "supervisor", "hrd", "finance", "accounting", "purchasing", "logistik", "kasir", "admin", "sales", "supplier", "distributor", "principal",
    "staff", "staf", "karyawan", "ekspedisi", "expedisi", "expedition", "cargo", "kurir", "driver", "supir", "sopir", "jne", "jnt", "sicepat", "anteraja", "lalamove", "gojek", "grab", "maxim", "shopee", "tokopedia", "lazada", "indihome", "telkom", "pln", "bank", "leasing", "asuransi", "nippon", "dulux", "avian", "jotun", "mowilex", "propan", "indaco", "danapaint",
  ],
  // Nama kontak yang menandakan customer, walaupun ada kata di dua daftar di atas.
  kataNamaCustomer: ["cust", "customer", "costumer", "pelanggan", "plg", "konsumen", "langganan", "pembeli", "tukang", "kontraktor", "pemborong", "proyek", "project", "developer", "arsitek", "interior"],
  // Nama kontak penjual makanan, minuman, dan keperluan harian (ASUMSI). Hanya dipakai bila toko yang memulai chat:
  // biasanya kru yang berbelanja memakai HP toko. Masuk "Perlu dicek" dan tidak dihitung menunggu balasan.
  // Penjual makanan yang chat lebih dulu tetap customer, karena bisa saja ia membeli cat.
  kataNamaPenjual: [
    "donat", "donut", "kue", "roti", "bakery", "bakso", "mie ayam", "mi ayam", "nasi", "warung", "warteg", "rumah makan", "kantin", "catering", "katering", "kopi", "coffee", "es teh", "jus", "juice", "boba",
    "ayam", "geprek", "sate", "soto", "gorengan", "martabak", "pecel", "bubur", "lontong", "seblak", "cilok", "siomay", "batagor", "dimsum", "pentol", "rujak", "snack", "jajan", "jajanan", "makanan", "minuman",
    "galon", "depot air", "laundry", "pulsa", "fotocopy", "fotokopi", "gofood", "grabfood", "shopeefood",
  ],
  // Ditulis orang yang chat ke toko, dan biasanya bukan customer. Masuk "Perlu dicek".
  // Yang menyebut customer sebagai orang lain ("ada customer nanya") dan yang memperkenalkan diri dari supplier atau kurir ("saya Rudi dari Avian")
  // terbaca sendiri, lihat bukanPembeli di engine.mjs.
  kataInternal: [
    // stok dan barang antar toko, gudang, dan SCM
    "surat jalan*", "sj", "delivery order", "transfer order", "stok opname", "stock opname", "stokopname", "opname", "mutasi stok", "mutasi stock", "mutasi barang", "mutasi ke", "mutasi dari",
    "tolong mutasi", "minta mutasi", "bisa mutasi", "mutasikan", "dimutasi*", "transfer stok", "transfer stock", "retur gudang", "retur ke gudang", "ditarik ke gudang", "permintaan barang",
    "permintaan stok", "permintaan toko", "penerimaan barang", "barang untuk toko", "po untuk toko", "po toko", "update stok", "update stock", "data stok", "selisih stok", "selisih stock", "stok fisik",
    "stok minimum", "so ulang", "pengajuan barang", "bukti terima", "order toko", "dari gudang", "kami kehabisan", "slow moving", "fast moving", "dead stock", "deadstock", "disini kosong", "di sini kosong", "disini habis", "di sini habis", "toko sini", "toko sana", "toko kita", "pinjam*", "dipinjam*", "harga modal",
    // uang, laporan, dan sistem toko
    "setoran", "disetor*", "uang laci", "selisih kas", "kas kecil", "petty cash", "tutup kasir", "buka kasir", "omset*", "omzet*", "closing*", "target toko", "target bulan*", "target harian", "rekap*", "reimburse*",
    "laporan harian", "laporan mingguan", "laporan bulanan", "laporan penjualan", "laporan stok", "laporan toko", "data penjualan", "forecast", "odoo", "di sistem", "masuk sistem", "ke sistem", "input nota", "input data",
    "diinput", "password", "wifi", "printer", "cctv", "token listrik", "tagihan listrik", "tolong posting", "di grup", "ke grup", "approval", "display*", "planogram", "follow up*",
    // kepegawaian
    "absen*", "lembur*", "briefing", "shift*", "cuti*", "gaji*", "kasbon*", "kas bon", "bpjs", "seragam*", "saya libur", "aku libur", "aku off", "saya off", "izin telat", "ijin telat", "izin sakit",
    "ijin sakit", "surat izin", "surat dokter", "izin tidak masuk", "ijin tidak masuk", "masuk siang", "resign", "kunci toko", "kunci gudang", "jaga toko", "scm", "spv", "supervisor", "hcga", "hrga", "hrd", "kepala toko", "kepala gudang", "evaluasi", "kantor pusat", "ke pusat", "dari pusat",
    // sales dan supplier
    "sales", "menawarkan*", "penawaran kerjasama", "penawaran kerja sama", "tukar faktur", "titip faktur", "jatuh tempo", "penagihan", "kunjungan ke toko", "kami distributor", "konsinyasi",
    "antar barang dari", "bongkar barang",
    // driver dan kurir
    "saya driver", "saya kurir", "saya supir", "saya sopir", "titik jemput", "titik penjemputan", "titik pickup", "lokasi jemput", "lokasi penjemputan", "jemput paket", "ambil paket", "antar paket",
    "paket atas nama", "paket dari", "paket gosend", "koli",
    // lamaran kerja, penawaran jasa, dan spam
    "lowongan*", "loker", "lowker", "lamaran kerja", "surat lamaran", "melamar", "kirim cv", "cv saya", "lulusan*", "karyawan baru", "magang", "interview", "wawancara", "proposal", "sponsor*", "pasang iklan", "slot iklan", "beriklan",
    "pembuatan website", "asuransi", "pinjol", "dana cepat", "dana tunai", "modal usaha", "bunga ringan", "kode otp", "kode verifikasi", "klik link", "klik tautan", "undian", "anda terpilih", "selamat anda",
  ],
  // Ditulis kru toko. Daftarnya lebih pendek, karena kata seperti "surat jalan" atau "di sini kosong" juga biasa ditulis kru ke customer.
  kataInternalKru: [
    "stok opname", "stock opname", "stokopname", "opname", "mutasi stok", "mutasi stock", "mutasi barang", "transfer stok", "transfer stock", "retur gudang", "retur ke gudang", "selisih stok", "selisih stock",
    "setoran", "selisih kas", "kas kecil", "petty cash", "tutup kasir", "buka kasir", "omset*", "omzet*", "laporan harian", "laporan mingguan", "laporan penjualan", "laporan stok", "laporan closing",
    "absen*", "lembur*", "briefing", "shift*", "gaji*", "kasbon*", "reimburse*", "lowongan*", "bagian hrga", "bagian hrd", "bagian pembelian", "bagian purchasing",
    // kru berbelanja makanan memakai HP toko
    "jajan", "nasi bungkus", "nasi kotak", "gofood", "grabfood", "shopeefood",
  ],

  // Alasan tidak closing. "Warna tidak bisa dibuat" khusus toko cat (ASUMSI).
  alasan: [
    { kode: "tanya", nama: "Hanya tanya info/harga", aktif: true },
    { kode: "stok", nama: "Stok kosong/tidak dijual", aktif: true },
    { kode: "harga", nama: "Harga tidak cocok", aktif: true },
    { kode: "diam", nama: "Customer tidak membalas lagi", aktif: true },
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
// kelompok "siapa" = memisahkan customer dan internal, "chat" = membaca isi chat customer.
export const DAFTAR_KATA = [
  { kunci: "kataNamaInternal", kelompok: "siapa", nama: "Nama kontak internal", ket: "Dicari di nama kontak yang disimpan di HP toko. Nomornya langsung masuk Internal, tidak dihitung Leads." },
  { kunci: "kataNamaRagu", kelompok: "siapa", nama: "Nama kontak yang meragukan", ket: "Bisa supplier, sales, atau kurir. Masuk Perlu dicek sampai ada yang memastikan." },
  { kunci: "kataNamaCustomer", kelompok: "siapa", nama: "Nama kontak customer", ket: "Nama dengan kata ini tetap customer, walaupun ada kata di dua daftar di atas." },
  { kunci: "kataNamaPenjual", kelompok: "siapa", nama: "Nama kontak penjual makanan dan keperluan toko", ket: "Hanya dipakai bila toko yang memulai chat, misalnya kru memesan makanan. Chatnya masuk Perlu dicek dan tidak dihitung menunggu balasan." },
  { kunci: "kataInternal", kelompok: "siapa", nama: "Isi chat yang bukan dari customer", ket: "Ditulis orang yang chat ke toko: mutasi stok, setoran, shift, sales, kurir, lamaran kerja. Chatnya masuk Perlu dicek." },
  { kunci: "kataInternalKru", kelompok: "siapa", nama: "Isi balasan kru ke orang dalam", ket: "Ditulis kru toko, misalnya membahas opname atau setoran. Chatnya masuk Perlu dicek." },
  { kunci: "kataSapa", kelompok: "siapa", nama: "Sapaan", ket: "Chat yang isinya hanya kata-kata ini pasti belum dihitung Leads." },
  { kunci: "kataHot", kelompok: "chat", nama: "Hot: niat beli", ket: "Ditulis customer. Bicara pesan, bayar, atau minta dikirim." },
  { kunci: "kataWarm", kelompok: "chat", nama: "Warm: bertanya produk", ket: "Ditulis customer. Tanya harga, stok, warna, merek, kebutuhan cat, pesanan, atau toko." },
  { kunci: "kataSetuju", kelompok: "chat", nama: "Setuju setelah diajak beli", ket: "Jawaban singkat customer setelah kru mengajak beli. Dibaca Hot." },
  { kunci: "kataClosing", kelompok: "chat", nama: "Tanda closing dari customer", ket: "Customer bilang sudah bayar atau barang sudah diterima." },
  { kunci: "kataClosingKru", kelompok: "chat", nama: "Tanda closing dari kru", ket: "Kru bilang pembayaran masuk atau barang dikirim." },
  { kunci: "kataNota", kelompok: "chat", nama: "Tanda nota belanja dari kasir", ket: "Pesan toko yang memuat kata ini dan baris total rupiah dianggap nota belanja. Chatnya langsung dihitung closing bila customer sudah menulis lebih dulu." },
  { kunci: "kataAjakan", kelompok: "chat", nama: "Ajakan beli dari kru", ket: "Kru menyebut total, rekening, nota, kirim, atau mengajak datang." },
  { kunci: "kataSalam", kelompok: "chat", nama: "Salam pembuka dari kru", ket: "Dicari di balasan pertama kru." },
  { kunci: "kataPenutup", kelompok: "chat", nama: "Penutup dari customer", ket: "Chat seperti ini tidak dianggap menunggu balasan." },
];

/**
 * Pengaturan yang ditulis ke database. Daftar kata yang masih sama dengan daftar awal tidak ikut ditulis,
 * jadi perbaikan daftar awal di versi berikutnya langsung berlaku tanpa menimpa daftar yang sudah diubah admin.
 */
export function setelanDisimpan(setelan) {
  const isi = { ...setelan };
  for (const { kunci } of DAFTAR_KATA) if ((isi[kunci] || []).join("\n") === SETELAN_AWAL[kunci].join("\n")) delete isi[kunci];
  return isi;
}

/** Nomor WhatsApp khusus yang mengirim laporan ke grup. Bukan toko: chatnya tidak disimpan dan tidak dihitung. */
export const KODE_PENGIRIM = "_pengirim";

export const LAPORAN_AWAL = {
  aktif: true, // tidak ada yang terkirim sebelum grup tujuannya dipilih dan nomor pengirimnya ditautkan
  lewat: "nomor", // "nomor" = nomor pengirim yang ditautkan di aplikasi, "fonnte" = nomor di Fonnte
  jadwal: "harian", // "harian" = jam tertentu setiap hari, "waktu" = tiap akhir blok waktu: pagi, siang
  jam: ["12:00", "17:00"], // laporan jam 12.00 berisi chat sejak toko buka, laporan jam 17.00 berisi chat sejak jam 12.00
  grupManajemen: "", // id grup WA untuk ringkasan semua toko
  grupTambahan: [], // grup lain yang menerima ringkasan yang sama
  grupToko: {}, // { KODE: idGrup }, laporan satu toko ke grupnya sendiri
  nilai: false, // nilai rupiah closing ikut ditulis
  jamPagi: "", // "08:00" = rekap pagi: sehari penuh kemarin dan gambar tren respon harian per toko, ke grup rekap. "" = tidak dikirim
};
/** Hari aplikasi mulai dipakai. Grafik tren di rekap pagi tidak pernah dimulai sebelum hari ini. */
export const MULAI_PAKAI = "2026-12-24";
export const MAKS_JAM_LAPORAN = 4;
export const MAKS_GRUP_REKAP = 5; // grup pertama ditambah empat grup lain

export const DOMAIN_LOGIN = "wa.intiwarna.local";

export const POLA = {
  kodeToko: /^[A-Z0-9]{2,10}$/,
  username: /^[a-z0-9][a-z0-9._-]{2,29}$/,
  warna: /^#[0-9A-Fa-f]{6}$/,
  jam: /^([01]\d|2[0-3]):[0-5]\d$/,
  grup: /^[0-9-]{8,40}@g\.us$/,
};
