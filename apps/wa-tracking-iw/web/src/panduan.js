// Panduan singkat setiap menu. Dibuka dari tombol "Cara pakai" dan saat pertama kali masuk.
import { dialog, esc } from "./ui.js";
import { bacaLokal, boleh, simpanLokal, st } from "./state.js";

const PANDUAN = {
  beranda: ["Beranda", "Tempat mulai setiap hari. Yang harus dikerjakan sekarang ada di sini.", [
    "Setiap kartu warna adalah satu toko. Angka besar = customer yang menunggu balasan. Klik kartu untuk membuka toko itu, warna aplikasi ikut berganti.",
    "Menunggu balasan: balas dari yang paling lama lewat HP toko. Setelah dibalas, chatnya hilang sendiri dari daftar.",
    "Perlu ditandai: pilih Closing, Tidak closing, atau Bukan calon pembeli. Tanpa tanda ini konversi tidak bisa dihitung.",
    "Customer atau internal? berisi nomor yang belum pasti. Pilih salah satu, cukup sekali untuk setiap nomor.",
    "Bila ada tulisan WA putus, chat baru belum tercatat. Buka menu WhatsApp Toko lalu tautkan lagi.",
  ]],
  leads: ["Leads & Chat", "Semua percakapan di WhatsApp toko. Satu baris = satu percakapan.", [
    "Baris paling atas memisahkan Customer, Perlu dicek, dan Internal. Yang dihitung leads hanya customer yang chat lebih dulu dan bertanya.",
    "Perlu dicek: pilih Customer atau Internal. Cukup sekali, nomor itu langsung dikenali di semua toko.",
    "Pilih periode, lalu klik status di atas tabel, misalnya Tidak dibalas atau Tanpa ajakan beli.",
    "Klik baris untuk membaca isi chat, melihat waktu balasan setiap pesan, dan menandai hasilnya.",
    "Tulis nama di akhir chat, misalnya \"Siap Pak -Nama\". Aplikasi membaca nama kru dari situ.",
    "Kru, supplier, atau kurir masih masuk Customer? Buka chatnya, lalu tekan Nomor ini internal di bagian paling bawah.",
    "Unduh Excel mengikuti saringan yang sedang dipakai.",
  ]],
  review: ["Review Chat", "Menilai cara kru melayani, lalu melatih poin yang paling lemah.", [
    "Mulai dari daftar Perlu direview. Chat yang paling bermasalah ada di atas. Tekan Ambil 5 acak supaya penilaian adil.",
    "Jawab setiap poin dengan Ya atau Tidak. Poin waktu respon terisi sendiri dari data.",
    "Tulis satu catatan yang bisa langsung dikerjakan kru.",
    "Lihat Skor per kru. Kolom Poin terlemah adalah bahan coaching berikutnya.",
  ]],
  dashboard: ["Dashboard", "Membandingkan target dan aktual, lalu mencari sebabnya.", [
    "Baca Temuan utama dulu. Tombol di kanannya langsung membuka chat yang dimaksud.",
    "Siapa yang chat menunjukkan berapa yang benar-benar leads, berapa yang belum bertanya, dan berapa yang internal.",
    "Jam ramai menunjukkan kapan harus ada orang yang siap memegang HP toko.",
    "Tabel Per toko diurutkan dari respon paling sesuai target. Toko paling bawah dibantu lebih dulu.",
    "Unduh Excel berisi rumus yang merujuk ke Data Sesi, jadi setiap angka bisa ditelusuri.",
  ]],
  whatsapp: ["WhatsApp Toko", "Menautkan nomor WhatsApp setiap toko, cukup sekali.", [
    "Cara paling cepat: admin menekan Buat akun toko, lalu mengirim pesannya ke grup toko. Satu akun dipakai semua toko, dan hanya bisa menautkan WhatsApp.",
    "Menautkan dari halaman ini: tekan Tautkan di toko yang belum tersambung, lalu pilih Scan QR atau Pakai kode.",
    "Di HP toko: buka WhatsApp, Perangkat tertaut, Tautkan perangkat, lalu pindai QR atau ketik kodenya.",
    "Simpan kontak kru, SCM, gudang, dan supplier di HP toko dengan nama yang jelas, misalnya SCM Andi. Aplikasi memakainya untuk memisahkan internal dari customer.",
    "Jangan keluarkan perangkat WA Tracking dari daftar Perangkat tertaut di HP toko.",
    "HP toko harus online paling lama setiap 14 hari. Lewat dari itu WhatsApp memutus tautan.",
  ]],
  nomor: ["Nomor Internal", "Nomor yang bukan customer, supaya tidak dihitung leads.", [
    "Tidak semua perlu diisi. Nomor WhatsApp toko, anggota grup WhatsApp internal, dan kontak yang di HP toko diberi nama seperti SCM, Kru, atau Kepala Toko dikenali sendiri.",
    "Kontak seperti Gudang, Admin, Sales, atau nama merek cat masuk Perlu dicek dulu, karena bisa saja customer. Pilih sekali, selesai.",
    "Banyak nomor sekaligus: unduh Format Excel, isi, lalu tekan Impor Excel. Aplikasi memeriksa setiap baris sebelum menyimpan.",
    "Customer yang salah masuk ke internal: buka chatnya di menu Leads, lalu tekan Ini customer.",
    "Grup WhatsApp internal diatur admin. Matikan grup yang isinya customer, misalnya grup promo.",
  ]],
  toko: ["Toko", "Daftar toko, area, jam buka, dan warnanya.", [
    "Tambah toko: isi kode, nama, area, lalu pilih warna. Warna baru langsung muncul di pita atas dan di Beranda.",
    "Pilih warna yang belum dipakai toko lain supaya mudah dibedakan.",
    "Isi jam buka hanya bila berbeda dari jam umum di Pengaturan.",
    "Toko tutup: matikan Toko aktif. Data lamanya tetap ada.",
  ]],
  pengguna: ["Pengguna", "Akun login dan hak akses setiap orang.", [
    "Kepala Toko dan Tim Toko hanya melihat tokonya sendiri. Manajemen bisa semua toko atau satu area, cocok untuk SPV Area.",
    "Akun Toko dipakai bersama oleh semua toko untuk menautkan WhatsApp saja. Chat, leads, dan angka tertutup untuk akun ini.",
    "Banyak orang sekaligus: unduh Format Excel, isi, lalu tekan Impor Excel. Aplikasi memeriksa setiap baris sebelum menambahkan.",
    "Kata sandi awal wajib diganti saat pertama masuk. Bila lupa, tekan Reset sandi.",
    "Orang yang keluar kerja: matikan akunnya atau hapus hari itu juga.",
  ]],
  pengaturan: ["Pengaturan", "Aturan yang dipakai untuk menghitung semua angka.", [
    "Angka bertanda ASUMSI adalah titik awal. Ganti dengan target resmi Inti Warna.",
    "Kata kunci menentukan siapa yang dianggap internal dan label Hot, Warm, Cold. Tulis contoh nama dan chat di Uji dulu sebelum menyimpan.",
    "Aturan baru berlaku untuk chat berikutnya. Tekan Hitung ulang bila chat lama juga perlu ikut.",
    "Laporan grup: tautkan nomor pengirim yang sudah ada di grup tujuan, pilih grupnya, lalu simpan. Rekap semua toko terkirim sendiri setiap hari di jam yang dipilih.",
  ]],
  audit: ["Catatan Aktivitas", "Bukti siapa mengubah apa.", [
    "Tercatat otomatis: tanda hasil, tanda customer atau internal, review, tautan WhatsApp, perubahan toko, pengguna, dan pengaturan.",
    "Catatan tidak bisa diubah atau dihapus dari aplikasi.",
  ]],
  akun: ["Akun Saya", "Profil dan kata sandi Anda.", ["Ganti kata sandi bila pernah diketahui orang lain.", "Selesai memakai HP atau laptop bersama? Tekan Keluar."]],
};

export function bukaPanduan(menu) {
  const [judul, pembuka, langkah] = PANDUAN[menu] || PANDUAN.beranda;
  dialog({ judul: `Cara pakai ${judul}`, isi: `<div class="panduan"><p>${esc(pembuka)}</p><ol class="langkah">${langkah.map((x) => `<li><span>${esc(x)}</span></li>`).join("")}</ol><div class="aksi" style="margin:0"><button class="btn btn-utama" data-tutup>Mengerti</button></div></div>` });
}

/** Sapaan pertama kali masuk, sekali untuk setiap peran di perangkat ini. */
export function sapaanPertama() {
  const kunci = `sapa-${st.user.uid}`;
  if (bacaLokal(kunci)) return;
  simpanLokal(kunci, 1);
  const isi = [
    ["1", "Balas dulu", "Beranda menunjukkan chat yang menunggu, yang paling lama di atas."],
    ["2", "Tandai hasil", "Setiap chat selesai, pilih jadi beli atau tidak, dan alasannya."],
    boleh("review") ? ["3", "Review dan perbaiki", "Nilai beberapa chat per minggu, lalu latih poin terlemah."] : ["3", "Tulis nama", "Akhiri chat dengan -Nama supaya hasilnya tercatat untuk Anda."],
  ];
  dialog({ judul: `Selamat datang, ${st.user.nama.split(" ")[0]}`, isi: `<div class="panduan"><p>Tiga hal yang dikerjakan setiap hari:</p><ol class="langkah">${isi.map(([, j, k]) => `<li><span><b>${esc(j)}.</b> ${esc(k)}</span></li>`).join("")}</ol><p class="kecil redup-teks">Tombol Cara pakai ada di setiap menu.</p><div class="aksi" style="margin:0"><button class="btn btn-utama" data-tutup>Mulai</button></div></div>` });

}
