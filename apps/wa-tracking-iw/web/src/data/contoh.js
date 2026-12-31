// DATA CONTOH. Semua nama, nomor, dan isi chat di file ini karangan untuk mencoba aplikasi, bukan data customer atau kru Inti Warna.
// Chat dibuat dari naskah, lalu angkanya dihitung oleh mesin yang sama dengan aplikasi asli (shared/engine.mjs).
import { KODE_PENGIRIM, SETELAN_AWAL, TOKO_AWAL, LAPORAN_AWAL } from "../../../shared/defaults.mjs";
import { dariWib, hariIni, hitungSesi, skorReview, tambahHari, urutkanPesan } from "../../../shared/engine.mjs";
import { tanggalPanjang } from "../../../shared/laporan.mjs";

const MENIT = 60e3;
const HARI_CONTOH = 45;

// Jam contoh: selalu mulai pukul 14.35 hari ini, supaya tampilan tidak kosong kalau dibuka malam atau pagi.
const mulaiAsli = Date.now();
const mulaiContoh = dariWib(hariIni(mulaiAsli), "14:35");
export const sekarang = () => mulaiContoh + (Date.now() - mulaiAsli);

function acak(benih) {
  let a = 0;
  for (const c of benih) a = (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMA = ["Andi", "Rina", "Budi", "Yanti", "Hendra", "Sari", "Dedi", "Maya", "Rudi", "Lina", "Agus", "Wati", "Joko", "Fitri", "Eko", "Nurul", "Bayu", "Tika", "Iwan", "Desi", "Rahmat", "Putri", "Zul", "Mega", "Anton", "Ika", "Rizal", "Novi", "Tono", "Vera"];
const KET = ["", "", "", "", " Tukang", " Kontraktor", " Perumahan", " Ruko"];
const KRU = {
  ARIFIN: ["Dewi", "Fajar", "Yoga"], TJ: ["Sinta", "Reza"], AF: ["Lukman", "Ayu"], BW: ["Nadia", "Ilham"], PSP: ["Tari", "Dimas"],
  UBA: ["Wulan", "Feri"], PYK: ["Rani", "Hafiz"], HR: ["Mira", "Aldi"], KTP: ["Okta", "Bagas"], PLAJU: ["Salsa", "Toni"],
};
// Karakter toko: jumlah leads per hari, kecepatan balas (menit), dan peluang closing. Angka karangan.
const SIFAT = {
  ARIFIN: [13, 3.2, 0.34], TJ: [10, 2.4, 0.38], AF: [6, 4.6, 0.27], BW: [8, 3.0, 0.31], PSP: [6, 5.8, 0.22],
  UBA: [5, 3.8, 0.29], PYK: [7, 2.9, 0.33], HR: [9, 4.1, 0.3], KTP: [5, 7.5, 0.18], PLAJU: [6, 9.2, 0.16],
};
// Pola jam masuk chat customer (0-23).
const JAM_RAMAI = [0, 0, 0, 0, 0, 1, 2, 4, 9, 12, 13, 11, 8, 9, 10, 9, 7, 4, 3, 4, 4, 2, 1, 0];

// Naskah: [siapa, teks, jeda menit]. P = customer, T = toko (jeda pertama T dipakai sebagai waktu respon toko).
const NASKAH = [
  { hasil: "closing", isi: [["P", "Siang kak, ada cat tembok putih untuk dalam rumah?"], ["T", "Selamat siang, dengan Inti Warna. Ada Pak, untuk ruangan apa dan kira-kira luasnya berapa?"], ["P", "Kamar 2 ruangan, dindingnya sekitar 60 meter", 3], ["T", "Untuk 60 meter dua lapis kira-kira 12 liter Pak. Bisa pakai kemasan pail, lebih hemat. Mau saya siapkan?", 2], ["P", "Boleh, saya ambil sekarang ya. Alamat tokonya di mana?", 4], ["T", "Siap Pak, saya kirim lokasinya. Terima kasih Pak, murah rezeki", 1]] },
  { hasil: "closing", isi: [["P", "Kak bisa tinting warna sesuai kartu warna?"], ["T", "Bisa Bu, silakan kirim kode warnanya. Untuk interior atau eksterior?"], ["P", "Ini kodenya", 5, "foto"], ["T", "Warna ini bisa dibuat Bu, prosesnya sekitar 10 menit. Mau kemasan galon atau pail?", 3], ["P", "Galon 2. Minta no rekening, saya transfer", 6], ["T", "Baik Bu, saya kirim nota dan rekeningnya", 2], ["P", "Sudah transfer ya kak", 12, "foto"], ["T", "Pembayaran diterima Bu, barang dikirim sore ini. Terima kasih, murah rezeki", 4]] },
  { hasil: "closing", isi: [["P", "Dak beton saya bocor, cocoknya pakai apa ya"], ["T", "Selamat pagi Pak, dari Inti Warna. Boleh kirim foto daknya? Luasnya kira-kira berapa meter?"], ["P", "", 4, "foto"], ["P", "Sekitar 20 meter", 1], ["T", "Untuk 20 meter perlu pelapis anti bocor 2 lapis Pak, plus kuas dan kain serat di bagian retak", 5], ["P", "Oke pesan ya, antar ke Panam bisa?", 8], ["T", "Bisa Pak, diantar hari ini. Saya buatkan notanya", 2]] },
  { hasil: "tidak", alasan: "stok", bobot: 4, isi: [["P", "Ready cat kayu warna walnut yang 1 kg?"], ["T", "Mohon maaf Kak, walnut 1 kg sedang kosong. Ada warna jati yang mirip, mau saya kirim fotonya?"], ["P", "Yah, saya perlu yang walnut kak", 6], ["T", "Baik Kak, kalau sudah masuk saya kabari ya", 3], ["P", "Ok makasih", 2]] },
  { hasil: "tidak", alasan: "harga", bobot: 6, isi: [["P", "Harga cat eksterior yang pail berapa kak"], ["T", "Selamat siang Kak, untuk eksterior ada beberapa pilihan merek. Saya kirim daftar harganya ya"], ["T", "", 1, "foto"], ["P", "Lumayan ya, di toko sebelah ada yang lebih murah", 9], ["T", "Kami bisa bantu hitung per meternya Kak, sering jadi lebih hemat karena daya sebarnya lebih luas", 4], ["P", "Saya pikir dulu ya kak, terima kasih", 7]] },
  { hasil: "tidak", alasan: "tanya", bobot: 8, isi: [["P", "Halo, thinner untuk cat besi pakai yang mana ya"], ["T", "Halo Kak, ikuti merek catnya ya. Cat besinya merek apa?"], ["P", "Belum beli, tanya dulu saja", 5], ["T", "Siap Kak, kalau sudah siap mengecat kabari kami, nanti kami bantu hitung kebutuhannya", 3]] },
  { hasil: "tidak", alasan: "ongkir", bobot: 2, isi: [["P", "Bisa kirim ke luar kota? Ongkirnya berapa"], ["T", "Bisa Kak, kirim lewat ekspedisi. Boleh info kota dan jumlah barangnya?"], ["P", "1 pail saja, ke Siak", 6], ["T", "Untuk 1 pail ongkirnya lumayan Kak. Kalau minimal 5 pail bisa ikut armada kami", 5], ["P", "Oh kalau begitu cari yang dekat dulu kak", 11]] },
  { hasil: "tidak", alasan: "warna", isi: [["P", "Kak bisa buat warna metalik gold untuk tembok?"], ["T", "Mohon maaf Kak, untuk gold metalik tidak bisa lewat mesin tinting. Adanya yang siap pakai kemasan kecil"], ["P", "Yang kecil kurang kak, perlu untuk satu dinding", 5], ["T", "Baik Kak, nanti saya cek ke supplier dulu ya", 6]] },
  { hasil: "tidak", alasan: "diam", bobot: 5, isi: [["P", "Promo cat bulan ini apa saja kak?"], ["T", "Ada promo untuk pembelian pail Kak. Rencana mengecat bagian apa?"], ["T", "Kalau berkenan, kirim ukuran dindingnya Kak, saya bantu hitung", 35]] },
  { hasil: "bukan", isi: [["P", "Selamat pagi, kami dari distributor kuas ingin menawarkan kerja sama"], ["T", "Selamat pagi, silakan hubungi bagian pembelian di kantor pusat ya Pak"], ["P", "Baik, terima kasih", 3]] },
  { hasil: "bukan", isi: [["P", "Permisi, apakah ada lowongan kerja di toko?"], ["T", "Halo Kak, untuk lowongan silakan ke bagian HRGA ya"], ["P", "Terima kasih infonya", 2]] },
  { hasil: "closing", isi: [["P", "Kak, cat plafon putih ready? Ukurannya apa saja"], ["T", "Ready Kak, ada kemasan 5 kg dan pail. Plafonnya gipsum atau beton?"], ["P", "Gipsum. Nanti sore saya ke toko", 7], ["T", "Baik Kak, kami tunggu. Murah rezeki", 2]] },
  { hasil: "closing", isi: [["P", "Sore kak, tokonya sebelah mana ya?"], ["T", "Kami di pinggir jalan besar Kak, saya kirim lokasinya"], ["T", "", 1, "lokasi"], ["P", "Oh dekat, saya meluncur ke sana", 5], ["T", "Siap Kak, hati-hati di jalan", 2]] },
  { hasil: "closing", isi: [["P", "Pagi pak, saya borongan ruko 4 lantai. Mau order cat dasar dan cat tembok"], ["T", "Selamat pagi Pak, dengan Inti Warna. Siap, boleh kirim luas bidangnya? Saya hitungkan kebutuhan per lantai"], ["P", "Total 850 meter, eksterior 300", 6], ["T", "Baik Pak, saya buatkan penawaran untuk interior dan eksterior. Sebentar ya", 4], ["T", "", 18, "dokumen"], ["P", "Oke, invoice dikirim ke email ya. Saya bayar DP hari ini", 25], ["T", "Siap Pak, terima kasih. Murah rezeki", 3]] },
];
// Hanya menyapa atau memberi kabar, tidak pernah bertanya. Dibalas toko, tetapi tidak dihitung leads.
const HANYA_SAPA = ["Halo kak", "Assalamualaikum", "P", "Selamat siang admin", "Permisi kak", "Saya sudah di parkiran kak"];
const BALAS_SAPA = ["Halo Kak, ada yang bisa kami bantu?", "Silakan Kak, sedang cari cat untuk apa?", "Siap Kak, ada yang bisa dibantu?"];
// Chat internal: [bagian, naskah]. P = orang internal, T = toko. Sebagian isinya persis seperti customer, yang membedakan nomornya.
const NASKAH_INTERNAL = [
  ["toko", [["P", "Cat genteng merah yang pail di sana masih ada berapa?"], ["T", "Ada 4, mau diambil?", 6], ["P", "Kirim 2 ya, ada customer yang nunggu", 3]]],
  ["toko", [["P", "Stok cat minyak hitam 1 kg ready?"], ["T", "Kosong juga di sini, coba toko sebelah", 9]]],
  ["toko", [["T", "Kak, galon putih tulang ada berapa di sana?"], ["P", "Ada 7, perlu berapa?", 11], ["T", "Minta 3 ya, sore diambil", 4]]],
  ["scm", [["P", "Mohon kirim hasil stok opname cat tembok sore ini ya"], ["T", "Siap Pak, sore saya kirim", 14]]],
  ["scm", [["T", "Pak, permintaan transfer stok cat kayu sudah saya kirim"], ["P", "Oke, besok jalan ikut armada", 22]]],
  ["gudang", [["P", "Surat jalan yang tadi pagi sudah diterima?"], ["T", "Sudah Pak, barang lengkap", 17]]],
  ["kru", [["P", "Besok saya tukar shift ya, sudah izin kepala toko"], ["T", "Oke siap", 12]]],
  ["kru", [["P", "Kunci gudang ditaruh di mana?"], ["T", "Di laci kasir", 5], ["P", "Oke makasih", 2]]],
  ["pusat", [["P", "Laporan harian kemarin belum masuk, tolong dikirim ya"], ["T", "Baik Bu, segera", 19]]],
  ["supplier", [["P", "Siang Pak, pesanan kuas minggu ini jadi berapa lusin?"], ["T", "Nanti dikabari dari kantor pusat ya", 25]]],
];
const TANPA_BALAS = ["Halo kak", "Kak stok roll ada?", "Berapa harga cat genteng yang galon?", "Masih buka?", "Toko buka sampai jam berapa ya?"];
// Kalimat ajakan yang ditambahkan ke sebagian balasan toko.
const AJAKAN = ["Mau saya siapkan sekalian?", "Bisa diantar hari ini, mau pesan berapa?", "Kalau cocok saya buatkan notanya ya.", "Silakan datang ke toko, kami tunggu ya."];
// Catatan coaching contoh, dipilih dari poin yang belum terpenuhi.
const COACHING = {
  ajak: "Setelah menyebut harga, langsung tawarkan: mau diantar atau diambil?", salam: "Sapa dulu dan sebut Inti Warna, baru jawab pertanyaannya.", sla: "Balas singkat dulu supaya customer tahu kita ada, detail menyusul.",
  gali: "Tanya luas bidang dan dalam atau luar ruangan sebelum menyebut produk.", info: "Sebut merek, ukuran, dan harga dalam satu pesan.", hitung: "Bantu hitung liternya, jangan suruh customer kira-kira.",
  alternatif: "Stok kosong harus langsung diikuti pilihan pengganti.", tutup: "Tutup dengan terima kasih dan murah rezeki.",
};
const FOLLOW_UP = [
  ["Selamat siang Pak, dengan Inti Warna. Cat yang kemarin sudah dipakai? Kalau ada yang kurang kami siapkan ya", "Sudah, bagus hasilnya. Nanti saya tambah 1 galon"],
  ["Pagi Bu, stok warna yang Ibu tanyakan sudah masuk", "Oke nanti saya mampir"],
  ["Selamat pagi Pak, minggu ini ada promo cat eksterior di Inti Warna", null],
];

// Nota belanja dari kasir yang dikirim toko lewat WhatsApp. Barang dan harganya karangan.
const NOTA_CONTOH = "Terima kasih telah berbelanja di Inti Warna.\n\n*Rincian Belanja:*\n- CAT TEMBOK PUTIH 5 KG x2.0: Rp 370,000.00\n- KUAS 3 INCI x1.0: Rp 25,000.00\n\n*Total Belanja:* Rp 395,000.00\n\nSemoga hari Anda menyenangkan!";

const TUTUP = ["Baik Kak, terima kasih sudah menghubungi Inti Warna", "Siap Pak, ditunggu kabarnya. Murah rezeki", "Baik Bu, kalau perlu bantuan hitung cat kabari kami ya"];

function pilih(r, a) { return a[Math.floor(r() * a.length)]; }
function pilihBobot(r, a) {
  let x = r() * a.reduce((n, y) => n + (y.bobot || 1), 0);
  return a.find((y) => (x -= y.bobot || 1) <= 0) || a[a.length - 1];
}
function jamAcak(r) {
  const total = JAM_RAMAI.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let j = 0; j < 24; j++) { x -= JAM_RAMAI[j]; if (x <= 0) return j; }
  return 10;
}

export function buatContoh() {
  const now = sekarang();
  const hari = hariIni(now);
  const toko = TOKO_AWAL.map((t) => ({ ...t }));
  const setelan = structuredClone(SETELAN_AWAL);
  const sesi = new Map();
  const chat = new Map();
  const kontak = new Map(toko.map((t) => [t.kode, []]));
  let nomor = 10000;

  // Orang internal. nama = nama yang disimpan di HP toko, namaWa = nama yang mereka tulis sendiri di WhatsApp.
  const nomorToko = (t) => `62800111${1000 + t.urut}`;
  const orang = {
    scm: [{ nomor: "628002220001", nama: "Hasan SCM", namaWa: "Hasan" }],
    gudang: [{ nomor: "628002220002", nama: "Kepala Gudang", namaWa: "Anto" }],
    pusat: [{ nomor: "628002220003", nama: "Bu Ratna", namaWa: "Ratna" }],
    supplier: [{ nomor: "628002220004", nama: "Rio Kuas", namaWa: "Rio" }],
  };
  // Kru tersimpan dengan nama depan saja. Mereka dikenali karena ikut grup kru di WhatsApp.
  const kruInternal = new Map(toko.map((t) => [t.kode, KRU[t.kode].map((nama, i) => ({ nomor: `62800333${1000 + t.urut * 10 + i}`, nama, namaWa: nama }))]));
  const grupKru = toko.map((t, i) => ({ id: `1203630000000002${String(i).padStart(2, "0")}@g.us`, nama: `Contoh: Kru IW ${t.pendek}`, toko: [t.kode], otomatis: true, nomor: kruInternal.get(t.kode).map((k) => k.nomor) }));
  const grupInternal = [
    { id: "120363000000000290@g.us", nama: "Contoh: Koordinasi Kepala Toko IW", toko: toko.map((t) => t.kode), otomatis: true, nomor: [...toko.map(nomorToko), "628002220001", "628002220002"] },
    ...grupKru,
    { id: "120363000000000291@g.us", nama: "Contoh: Promo Tukang", toko: ["ARIFIN", "HR"], otomatis: false, nomor: [] },
  ];
  const tandaAwal = (nama, bagian, hariLalu) => ({ nama, bagian, toko: "", oleh: "Admin Contoh", at: now - hariLalu * 24 * 3600e3 });
  const internal = {
    isi: { "628002220003": tandaAwal("Bu Ratna", "pusat", 12), "628002220004": tandaAwal("Rio Kuas", "supplier", 9) },
    customer: {},
    tokoIw: Object.fromEntries(toko.map((t) => [nomorToko(t), t.kode])),
    grup: Object.fromEntries(grupInternal.filter((g) => g.otomatis).flatMap((g) => g.nomor.map((n) => [n, g.nama]))),
    multi: { "628000009103": 4 },
    sering: { "628000009106": 14 },
  };
  const orangInternal = (r, t, bagian) => {
    if (bagian === "toko") {
      const lain = pilih(r, toko.filter((x) => x.kode !== t.kode));
      return { nomor: nomorToko(lain), nama: `IW ${lain.pendek}`, namaWa: `Inti Warna ${lain.pendek}` };
    }
    return bagian === "kru" ? pilih(r, kruInternal.get(t.kode)) : pilih(r, orang[bagian]);
  };

  const simpan = (t, r, pesan, dari = null) => {
    const p = urutkanPesan(pesan.filter((x) => x.at <= now));
    if (!p.length) return null;
    // Seperempat chat datang dari customer lama yang terakhir chat lebih dari 2 hari sebelumnya.
    const lama = kontak.get(t.kode).filter((k) => p[0].at - k.akhir > 48 * 3600e3);
    let k = dari || (lama.length && r() < 0.27 ? pilih(r, lama) : null);
    const kontakBaru = !k;
    if (!k) {
      const depan = pilih(r, NAMA);
      k = { nomor: `628000000${nomor++}`, nama: `${depan}${pilih(r, KET)}`, namaWa: depan, akhir: 0 };
      kontak.get(t.kode).push(k);
    }
    k.akhir = p[p.length - 1].at;
    const id = `${t.kode}_${k.nomor}_${p[0].at}`;
    const s = {
      id, toko: t.kode, kontak: `${t.kode}_${k.nomor}`, nomor: k.nomor, nama: k.nama, namaWa: k.namaWa || "", kontakBaru: kontakBaru || !!dari?.baru,
      hasil: "", alasan: "", nilai: 0, catatan: "", kru: "", suhuManual: "", ditandaiOleh: "", ditandaiAt: 0, luar: "", luarOleh: "", luarAt: 0, review: null, ...hitungSesi(p, t, setelan, { kru: KRU[t.kode] }),
    };
    sesi.set(id, s);
    chat.set(id, p);
    return s;
  };

  for (const t of toko) {
    const [leads, balas, peluang] = SIFAT[t.kode];
    const kru = KRU[t.kode];
    for (let h = HARI_CONTOH - 1; h >= 0; h--) {
      const tanggal = tambahHari(hari, -h);
      const r = acak(`${t.kode}-${tanggal}`);
      const minggu = new Date(dariWib(tanggal, "12:00")).getUTCDay() === 0;
      const n = Math.max(1, Math.round(leads * (minggu ? 0.55 : 1) * (0.7 + r() * 0.6)));
      for (let i = 0; i < n; i++) {
        const jam = jamAcak(r);
        const mulai = dariWib(tanggal, `${String(jam).padStart(2, "0")}:00`) + Math.floor(r() * 60) * MENIT + Math.floor(r() * 60) * 1000;
        if (mulai > now) continue;
        const buka = jam >= 8 && jam < 17;
        const u = r();
        let pesan = [];
        let hasil = "";
        let ekstra = {};
        if (u < 0.07) {
          pesan = [{ id: `a${i}`, arah: "masuk", tipe: "teks", teks: pilih(r, TANPA_BALAS), at: mulai }];
          hasil = r() < 0.4 ? "tidak" : "";
          if (hasil) ekstra.alasan = "lambat";
        } else if (u < 0.13) {
          const balasSapa = buka ? mulai + balas * Math.exp((r() - 0.5) * 2.2) * MENIT : dariWib(jam < 8 ? tanggal : tambahHari(tanggal, 1), "08:00") + balas * MENIT;
          pesan = [
            { id: "s1", arah: "masuk", tipe: "teks", teks: pilih(r, HANYA_SAPA), at: mulai },
            { id: "s2", arah: "keluar", tipe: "teks", teks: pilih(r, BALAS_SAPA), at: Math.round(balasSapa) },
          ];
        } else {
          const lulus = r() < peluang;
          const calon = NASKAH.filter((x) => (lulus ? x.hasil === "closing" : x.hasil !== "closing"));
          const naskah = pilihBobot(r, calon);
          const pelayan = pilih(r, kru);
          const tandaTangan = r() < 0.35 ? ` -${pelayan}` : "";
          const tanpaSalam = r() < 0.08 + balas * 0.05;
          const mengajak = r() < 0.8 - balas * 0.06;
          let at = mulai;
          let pertama = true;
          naskah.isi.forEach(([siapa, asli, jeda, tipe], k) => {
            let teks = asli;
            if (siapa === "T" && pertama) {
              // Waktu respon toko menyebar di sekitar kecepatan toko. Chat malam sebagian besar dibalas besok pagi.
              const m = balas * Math.exp((r() - 0.5) * 2.2);
              if (buka) at += m * MENIT;
              else if (r() < 0.3) at += (5 + r() * 45) * MENIT;
              else at = dariWib(jam < 8 ? tanggal : tambahHari(tanggal, 1), "08:00") + m * 1.6 * MENIT;
              pertama = false;
              teks = teks.replace(/^(Selamat (pagi|siang)|Halo|Pagi)( (Pak|Bu|Kak))?[,.]? ?(dengan Inti Warna|dari Inti Warna)?[.,]? ?/, "").replace(/^./, (c) => c.toUpperCase());
              const jamBalas = new Date(at + 7 * 3600e3).getUTCHours();
              if (!tanpaSalam) teks = `Selamat ${jamBalas < 11 ? "pagi" : jamBalas < 15 ? "siang" : jamBalas < 18 ? "sore" : "malam"}, dengan Inti Warna. ${teks}`;
              if (mengajak && naskah.hasil === "tidak") teks = `${teks} ${pilih(r, AJAKAN)}`;
            } else if (k > 0) at += (jeda || 2) * (0.6 + r() * 0.9) * MENIT;
            if (siapa === "T" && teks) teks += tandaTangan;
            pesan.push({ id: `${k}`, arah: siapa === "P" ? "masuk" : "keluar", tipe: tipe || "teks", teks, at: Math.round(at) });
          });
          ekstra.pelayan = pelayan;
          if (!buka && r() < 0.5) pesan.splice(1, 0, { id: "oto", arah: "keluar", tipe: "teks", teks: "Terima kasih sudah menghubungi Inti Warna. Toko buka pukul 08.00-17.00, chat Anda kami balas saat buka.", at: mulai + 2000 });
          hasil = naskah.hasil;
          Object.assign(ekstra, { alasan: naskah.alasan || "", nilai: hasil === "closing" && r() < 0.8 ? Math.round((150 + r() * r() * 5200) / 5) * 5000 : 0 });
        }
        if (u >= 0.13) {
          const akhir = pesan[pesan.length - 1];
          if (akhir.arah === "masuk" && r() < 0.93) pesan.push({ id: "z", arah: "keluar", tipe: "teks", teks: pilih(r, TUTUP), at: akhir.at + Math.round((2 + r() * 8) * MENIT) });
        }
        const umur = now - mulai;
        const ditandai = umur > 26 * 3600e3 ? r() < 0.9 : umur > 3 * 3600e3 ? r() < 0.45 : false;
        const s = simpan(t, r, pesan);
        if (!s) continue;
        const { pelayan = pilih(r, kru), ...isian } = ekstra;
        if (ditandai && hasil && s.akhir < now - 30 * MENIT) {
          const k = pelayan;
          Object.assign(s, { hasil, ...isian, kru: k, ditandaiOleh: k, ditandaiAt: Math.min(now, s.akhir + 40 * MENIT) });
          if (hasil !== "bukan" && s.nKeluar > 0 && umur > 20 * 3600e3 && r() < 0.16) {
            const mutu = Math.max(0.35, 0.95 - balas * 0.06);
            const item = {};
            for (const it of setelan.review) item[it.kode] = it.na && r() < 0.55 ? "na" : r() < mutu ? "ya" : "tidak";
            item.sla = s.respon !== null && s.respon <= setelan.slaMenit * 60 ? "ya" : "tidak";
            item.salam = s.salam ? "ya" : "tidak";
            item.ajak = s.ajak ? "ya" : "tidak";
            const lemah = setelan.review.map((it) => it.kode).filter((x) => item[x] === "tidak");
            s.review = { item, skor: skorReview(item, setelan), catatan: lemah.length ? COACHING[pilih(r, lemah)] : "Sudah bagus, pertahankan.", oleh: `Kepala Toko ${t.pendek}`, at: Math.min(now, s.akhir + 20 * 3600e3) };
          }
        }
      }
      // Chat internal: tanya stok antar toko, SCM, gudang, kru, kantor pusat
      for (let i = 0; i < 1 + Math.round(r() * leads * 0.35); i++) {
        const [bagian, naskah] = pilih(r, NASKAH_INTERNAL);
        let at = dariWib(tanggal, "08:10") + Math.floor(r() * 500) * MENIT;
        const p = naskah.map(([siapa, teks, jeda], k) => {
          if (k) at += (jeda || 5) * (0.5 + r()) * MENIT;
          return { id: `i${k}`, arah: siapa === "P" ? "masuk" : "keluar", tipe: "teks", teks, at: Math.round(at) };
        });
        simpan(t, r, p, orangInternal(r, t, bagian));
      }
      // Follow up yang dimulai toko
      for (let i = 0; i < Math.round(r() * 3); i++) {
        const [t1, t2] = pilih(r, FOLLOW_UP);
        const at = dariWib(tanggal, "13:30") + Math.floor(r() * 160) * MENIT;
        if (at > now) continue;
        const p = [{ id: "f1", arah: "keluar", tipe: "teks", teks: t1, at }];
        if (t2) {
          const balas = at + Math.round((5 + r() * 60) * MENIT);
          p.push({ id: "f2", arah: "masuk", tipe: "teks", teks: t2, at: balas });
          if (r() < 0.93) p.push({ id: "f3", arah: "keluar", tipe: "teks", teks: pilih(r, TUTUP), at: balas + Math.round((2 + r() * 9) * MENIT) });
        }
        simpan(t, r, p);
      }
    }
  }

  // Chat yang sedang menunggu balasan saat ini, supaya Beranda langsung menunjukkan yang perlu dikerjakan.
  const tunggu = [
    ["PLAJU", 74, "Kak, cat genteng merah 20 kg ada? Mau order 3 pail"], ["KTP", 41, "Harga cat minyak hitam yang 1 kg berapa ya"],
    ["PSP", 23, "Bisa dikirim hari ini? Alamat saya dekat pasar"], ["AF", 12, "Kode warna NP 1012 ada kak?"],
    ["HR", 7, "Untuk kamar mandi pakai cat apa yang cocok?"], ["ARIFIN", 3, "Siang kak, stok plamir tembok masih ada?"], ["BW", 2, "Kak mau tanya promo cat tembok"],
  ];
  tunggu.forEach(([kode, menit, teks], i) => {
    const t = toko.find((x) => x.kode === kode);
    simpan(t, acak(`tunggu-${i}`), [{ id: "w1", arah: "masuk", tipe: "teks", teks, at: now - menit * MENIT }]);
  });

  // Chat yang belum jelas customer atau internal: mesin tidak menebak, orang yang memastikan.
  const cek = [
    ["ARIFIN", 95, { nomor: "628000009101", nama: "Rio Sales Cat", namaWa: "Rio" }, "Siang Pak, bulan ini ada program baru untuk toko, boleh saya mampir?"],
    ["HR", 130, { nomor: "628000009102", nama: "Fandi", namaWa: "Fandi" }, "Pak, surat jalan yang kemarin sudah ada?"],
    ["TJ", 210, { nomor: "628000009103", nama: "Rangga", namaWa: "Rangga" }, "Cat putih yang pail di sana ada berapa?"],
    ["KTP", 26 * 60, { nomor: "628000009104", nama: "Gudang Sentosa", namaWa: "Sentosa" }, "Kak, harga cat minyak per dus berapa ya?"],
    ["PLAJU", 27 * 60, { nomor: "628000009105", nama: "Vino", namaWa: "Vino" }, "Permisi, apakah ada lowongan kerja di toko?"],
    ["BW", 165, { nomor: "628000009106", nama: "Dona", namaWa: "Dona" }, "Kak, cat kayu coklat yang 1 kg ada berapa?"],
  ];
  cek.forEach(([kode, menit, k, teks], i) => {
    const t = toko.find((x) => x.kode === kode);
    const at = now - menit * MENIT;
    const p = [{ id: "c1", arah: "masuk", tipe: "teks", teks, at }];
    if (i !== 2) p.push({ id: "c2", arah: "keluar", tipe: "teks", teks: "Sebentar ya Pak, saya cek dulu", at: at + (6 + i) * MENIT });
    simpan(t, acak(`cek-${i}`), p, { ...k, baru: true });
  });

  // Chat yang ditutup dengan nota belanja dari kasir: langsung dihitung closing dengan nilai notanya, tanpa ditandai orang.
  {
    const at = now - 190 * MENIT;
    simpan(toko.find((x) => x.kode === "HR"), acak("nota"), [
      { id: "n1", arah: "masuk", tipe: "teks", teks: "Siang kak, cat tembok putih 5 kg ready? Saya ambil 2 siang ini", at },
      { id: "n2", arah: "keluar", tipe: "teks", teks: "Selamat siang, dengan Inti Warna. Ready Bu, saya siapkan 2 ya. Mau diambil jam berapa?", at: at + 3 * MENIT },
      { id: "n3", arah: "masuk", tipe: "teks", teks: "Setengah jam lagi saya sampai", at: at + 5 * MENIT },
      { id: "n4", arah: "keluar", tipe: "teks", teks: NOTA_CONTOH, at: at + 48 * MENIT },
    ], { nomor: "628000009201", nama: "Bu Marni", namaWa: "Marni", baru: true });
  }

  // Customer bertanya lewat chat lalu menelepon, dan toko mengangkat: telepon yang tersambung dihitung sebagai balasan toko.
  {
    const at = now - 125 * MENIT;
    simpan(toko.find((x) => x.kode === "HR"), acak("telepon"), [
      { id: "t1", arah: "masuk", tipe: "teks", teks: "Siang kak, toko yang di jalan besar itu sebelah mana ya?", at },
      { id: "t2", arah: "keluar", tipe: "teks", teks: "Terima kasih telah menghubungi Inti Warna. Ada yang bisa kami bantu?", at: at + 4e3 },
      { id: "t3", arah: "masuk", tipe: "teks", teks: "Lokasinya di mana kak? Saya mau ke sana", at: at + 4 * MENIT },
      { id: "t4", arah: "keluar", tipe: "telepon", teks: "Dari customer, tersambung 4 mnt", at: at + 5 * MENIT },
    ], { nomor: "628000009202", nama: "Pak Yusuf", namaWa: "Yusuf", baru: true });
  }

  // Customer sudah dijawab lalu pamit dengan ucapan terima kasih: tidak perlu dibalas lagi, jadi tidak dihitung menunggu.
  {
    const at = now - 95 * MENIT;
    simpan(toko.find((x) => x.kode === "HR"), acak("pamit"), [
      { id: "q1", arah: "masuk", tipe: "teks", teks: "Kak, cat genteng merah yang 5 kg berapa ya?", at },
      { id: "q2", arah: "keluar", tipe: "teks", teks: "Selamat siang, dengan Inti Warna. Yang 5 kg Rp 265.000 Kak, stoknya ready. Mau diambil hari ini?", at: at + 3 * MENIT },
      { id: "q3", arah: "masuk", tipe: "teks", teks: "Baik kak, makasih infonya. Nanti kalau jadi saya ke sana", at: at + 6 * MENIT },
    ], { nomor: "628000009203", nama: "Bu Laras", namaWa: "Laras", baru: true });
  }

  const perangkat = {};
  for (const t of toko) {
    const milik = [...sesi.values()].filter((s) => s.toko === t.kode);
    perangkat[t.kode] = {
      status: "tersambung", nomor: nomorToko(t), nama: `Inti Warna ${t.pendek}`,
      sejak: now - (12 + t.urut) * 24 * 3600e3, terakhirPesan: Math.max(...milik.map((s) => s.akhir)), galat: "",
    };
  }
  perangkat.PLAJU = { ...perangkat.PLAJU, status: "dikeluarkan", galat: "Tautan dilepas dari HP toko atau oleh WhatsApp. Tautkan lagi untuk mulai mencatat chat.", sejak: now - 50 * MENIT };
  perangkat.KTP = { ...perangkat.KTP, status: "menyambung-ulang", galat: "Koneksi terputus, mencoba lagi otomatis.", sejak: now - 4 * MENIT };

  perangkat[KODE_PENGIRIM] = { status: "tersambung", nomor: "628001119999", nama: "Laporan Inti Warna", sejak: now - 6 * 24 * 3600e3, galat: "" };

  const pengguna = [
    { uid: "u-admin", nama: "Admin Contoh", username: "admin", peran: "admin", toko: "ALL", area: "", aktif: true, masukTerakhir: now },
    { uid: "u-mgr", nama: "Manajemen Contoh", username: "manajemen", peran: "manager", toko: "ALL", area: "", aktif: true, masukTerakhir: now - 5 * 3600e3 },
    { uid: "u-spv1", nama: "SPV Area 1 Contoh", username: "spv.area1", peran: "manager", toko: toko.filter((t) => t.area === "Area 1").map((t) => t.kode), area: "Area 1", aktif: true, masukTerakhir: now - 3 * 3600e3 },
    { uid: "u-spv2", nama: "SPV Area 2 Contoh", username: "spv.area2", peran: "manager", toko: toko.filter((t) => t.area === "Area 2").map((t) => t.kode), area: "Area 2", aktif: true, masukTerakhir: now - 26 * 3600e3 },
    { uid: "u-toko", nama: "Akun Toko", username: "toko.iw", peran: "penaut", toko: [], area: "", aktif: true, masukTerakhir: now - 2 * 3600e3 },
    ...toko.map((t) => ({ uid: `u-l-${t.kode}`, nama: `Kepala Toko ${t.pendek}`, username: `kt.${t.kode.toLowerCase()}`, peran: "leader", toko: [t.kode], area: "", aktif: true, masukTerakhir: now - t.urut * 3600e3 })),
    ...toko.slice(0, 4).map((t) => ({ uid: `u-s-${t.kode}`, nama: `${KRU[t.kode][0]} (${t.pendek})`, username: `${KRU[t.kode][0].toLowerCase()}.${t.kode.toLowerCase()}`, peran: "staff", toko: [t.kode], area: "", aktif: t.kode !== "BW", masukTerakhir: now - t.urut * 7200e3 })),
  ];

  const grup = [
    { id: "120363000000000001@g.us", nama: "Contoh: Leader Toko IW" },
    { id: "120363000000000003@g.us", nama: "Contoh: Koordinator Toko IW" },
    { id: "120363000000000002@g.us", nama: "Contoh: Pengumuman Inti Warna", tutup: true },
    ...toko.slice(0, 3).map((t, i) => ({ id: `1203630000000001${String(i).padStart(2, "0")}@g.us`, nama: `Contoh: Kru ${t.nama}` })),
  ].sort((a, b) => a.nama.localeCompare(b.nama));
  const laporan = {
    ...structuredClone(LAPORAN_AWAL), grupManajemen: "120363000000000001@g.us",
    log: [["17:00", 0], ["12:00", 0], ["17:00", -1], ["12:00", -1]]
      .map(([jam, h]) => ({ tanggal: tambahHari(hari, h), jam, at: dariWib(tambahHari(hari, h), jam) + 9e3 }))
      .filter((x) => x.at < now)
      .map(({ tanggal, jam, at }) => ({ at, ok: true, teks: `Laporan jam ${jam.replace(":", ".")}, ${tanggalPanjang(tanggal)}: 1 grup terkirim` })),
  };

  const audit = [];
  for (const s of [...sesi.values()].filter((x) => x.ditandaiAt).sort((a, b) => b.ditandaiAt - a.ditandaiAt).slice(0, 60)) {
    audit.push({ id: `a-${s.id}`, at: s.ditandaiAt, nama: s.ditandaiOleh, peran: "staff", aksi: "Tandai hasil", toko: s.toko, ringkas: `${s.nama}: ${s.hasil === "closing" ? "Closing" : s.hasil === "tidak" ? "Tidak closing" : "Bukan calon pembeli"}` });
  }
  return { toko, setelan, sesi, chat, perangkat, pengguna, grup, laporan, audit, internal, grupInternal, pilihanGrup: {} };
}
