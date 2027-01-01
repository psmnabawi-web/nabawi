// Mesin hitung WA Tracking. Murni (tanpa jaringan dan tanpa DOM) supaya hasil di penghubung dan di web selalu sama.
// Waktu disimpan sebagai milidetik epoch. Pengelompokan tanggal dan jam memakai WIB (UTC+7), semua toko IW ada di WIB.
//
// Definisi:
//   Sesi baru        jeda antar chat lebih dari 12 jam
//   Jenis            customer, internal (kru, toko IW lain, SCM, gudang, supplier), atau perlu dicek. Lihat kenaliSesi.
//   Chat customer    sesi yang dimulai customer, tidak termasuk "Bukan calon pembeli"
//   Leads            chat customer yang bertanya, atau menyebut barang, harga, pesanan, atau toko. Yang baru menyapa ("Halo kak")
//                    dan yang hanya memberi kabar ("saya sudah di parkiran") belum dihitung. Lihat `tanya` di hitungSesi.
//   Respon pertama   chat pertama customer sampai balasan pertama kru. Hanya waktu di jam buka yang dihitung.
//                    Balasan otomatis WhatsApp Business dilewati. Dibaca sebagai median.
//   Dalam target     chat customer yang dibalas dalam 5 menit / semua chat customer yang dibalas. Yang tidak dibalas dihitung terpisah.
//                    Yang belum bertanya ikut di sini, karena customer yang menyapa pun harus dibalas.
//   Balasan otomatis paling lama 10 detik setelah chat masuk dan paling sedikit 25 karakter
//   Prospek          leads Warm dan Hot
//   Konversi         Closing / Leads

const JAM = 3600e3;
const MENIT = 60e3;
const HARI = 24 * JAM;
/** Chat yang customer-nya menunggu balasan dianggap masih berjalan selama ini sejak pesan terakhirnya. Lewat dari itu jadi "tidak dibalas". */
export const MAKS_TUNGGU = 48 * JAM;
const WIB = 7 * JAM;

/* ---------- waktu ---------- */

export function wib(ms) {
  const d = new Date(ms + WIB);
  const iso = d.toISOString();
  return { tanggal: iso.slice(0, 10), jam: d.getUTCHours(), menit: d.getUTCMinutes(), hari: d.getUTCDay(), hhmm: iso.slice(11, 16) };
}
/** Milidetik epoch untuk tanggal (YYYY-MM-DD) dan jam (HH:MM) WIB. */
export function dariWib(tanggal, hhmm = "00:00") {
  const [y, m, d] = tanggal.split("-").map(Number);
  const [j, n] = hhmm.split(":").map(Number);
  return Date.UTC(y, m - 1, d, j, n) - WIB;
}
export const hariIni = (now = Date.now()) => wib(now).tanggal;
export function tambahHari(tanggal, n) {
  const [y, m, d] = tanggal.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function selisihHari(dari, sampai) {
  return Math.round((dariWib(sampai) - dariWib(dari)) / HARI);
}
export function daftarTanggal(dari, sampai) {
  const out = [];
  for (let t = dari; t <= sampai && out.length < 400; t = tambahHari(t, 1)) out.push(t);
  return out;
}
export const keMenit = (hhmm) => {
  const [j, m] = String(hhmm || "0:0").split(":").map(Number);
  return j * 60 + m;
};

/** Jam buka toko dalam menit. Buka dan tutup sama (misalnya 00:00 dan 00:00) berarti buka 24 jam. */
export function jamBuka(toko, setelan) {
  const buka = keMenit((toko && toko.jamBuka) || setelan.jamBuka);
  const tutup = keMenit((toko && toko.jamTutup) || setelan.jamTutup);
  return { buka, tutup, penuh: buka === tutup || (buka === 0 && tutup >= 1440) };
}
export function bukaPada(ms, toko, setelan) {
  const w = wib(ms);
  const m = w.jam * 60 + w.menit;
  const { buka, tutup, penuh } = jamBuka(toko, setelan);
  if (penuh) return true;
  return tutup > buka ? m >= buka && m < tutup : m >= buka || m < tutup;
}
/** Detik antara a dan b yang jatuh di jam buka toko. Chat pukul 22.00 yang dibalas 08.10 dihitung 10 menit bila toko buka 08.00. */
export function detikBuka(a, b, toko, setelan) {
  if (!(b > a)) return 0;
  const { buka, tutup, penuh } = jamBuka(toko, setelan);
  if (penuh) return Math.round((b - a) / 1000);
  const jendela = tutup > buka ? [[buka, tutup]] : [[buka, 1440], [0, tutup]];
  let total = 0;
  for (let hari = dariWib(wib(a).tanggal); hari < b; hari += HARI) {
    for (const [x, y] of jendela) {
      const awal = Math.max(a, hari + x * MENIT);
      const akhir = Math.min(b, hari + y * MENIT);
      if (akhir > awal) total += akhir - awal;
    }
  }
  return Math.round(total / 1000);
}
/** Saat sebuah chat mulai dihitung: saat masuk, atau jam buka berikutnya bila masuk selagi toko tutup. Sama dengan cara waktu respon dihitung. */
export function mulaiDihitung(ms, toko, setelan) {
  if (bukaPada(ms, toko, setelan)) return ms;
  const buka = dariWib(wib(ms).tanggal) + jamBuka(toko, setelan).buka * MENIT;
  return buka > ms ? buka : buka + HARI;
}
/** Blok waktu sebuah sesi: kode dari setelan.waktu, atau "luar" bila di luar jam buka. */
export function kodeWaktu(ms, toko, setelan) {
  if (!bukaPada(ms, toko, setelan)) return "luar";
  const w = wib(ms);
  const m = w.jam * 60 + w.menit;
  const blok = setelan.waktu || [];
  const kena = blok.find((b) => m >= keMenit(b.mulai) && m < keMenit(b.selesai));
  if (kena) return kena.kode;
  if (!blok.length) return "buka";
  return m < keMenit(blok[0].mulai) ? blok[0].kode : blok[blok.length - 1].kode;
}
export function namaWaktu(kode, setelan) {
  if (kode === "luar") return "Luar jam buka";
  const b = (setelan.waktu || []).find((x) => x.kode === kode);
  return b ? b.nama : "Jam buka";
}

/* ---------- teks ---------- */

export function normalTeks(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
const cacheKata = new WeakMap();
function siapkan(daftar) {
  if (!Array.isArray(daftar)) return [];
  let hasil = cacheKata.get(daftar);
  if (!hasil) {
    hasil = daftar
      .map((k) => {
        const awalan = /\*\s*$/.test(k);
        const t = normalTeks(k);
        return t ? { cari: awalan ? ` ${t}` : ` ${t} `, kata: t } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.kata.length - a.kata.length);
    cacheKata.set(daftar, hasil);
  }
  return hasil;
}
/** Kata atau frasa yang ditemukan sebagai kata utuh ("harga*" juga cocok dengan "harganya"), atau "" bila tidak ada. */
const TANPA_KATA = [];
export function kataKena(teks, daftar) {
  const t = ` ${normalTeks(teks)} `;
  const k = siapkan(daftar).find((x) => t.includes(x.cari));
  return k ? k.kata : "";
}
export const adaKata = (teks, daftar) => !!kataKena(teks, daftar);

const TERIMA_KASIH = ["terima kasih", "terimakasih", "makasih", "makasi", "mksh", "trims", "thanks", "thx", "tq", "thank you"];
const SAPAAN = ["kak", "kakak", "pak", "bu", "bang", "bg", "mas", "mbak", "mba", "min", "kk", "ka", "om", "gan", "bos", "bapak", "ibu", "ya", "yaa", "deh", "dulu", "banyak", "dong"];
const BATAL = [
  "tidak jadi", "ga jadi", "gak jadi", "nggak jadi", "ngga jadi", "enggak jadi", "batal", "belum jadi", "belum mau", "tidak mau", "ga mau", "gak mau", "nggak mau",
  "dak jadi", "ndak jadi", "indak jadi", "belum beli", "tidak beli", "jangan dulu", "nanti dulu", "belum dulu", "ga dulu", "gak dulu", "nggak dulu",
];
/** Teks tanpa frasa batal. Tanda tanyanya dipertahankan. */
const tanpaBatal = (teks) => `${BATAL.reduce((t, b) => t.replaceAll(` ${b} `, " "), ` ${normalTeks(teks)} `).trim()}${/\?/.test(teks) ? "?" : ""}`;
const TANYA_HARGA = ["harga*", "hrg", "berapa*", "brp", "brapa"];
const TANYA_ADA = /\bad[ao]\s*(?:kak|ka|pak|bu|bang|bg|da|uda|uni|min|gan|ya|kah)?\s*\?/i; // "sealant ada?", "yang 5 kg ado da?"
const JUMLAH = /(?:^| )(\d+ ?(?:pail|pil|galon|gln|kaleng|klg|dus|dos|lusin|pcs|buah|bh|biji|sak|zak|roll|rol|botol|btl|set|ember|drum|pak|pack))(?= |$)/;

// Huruf berulang dirapatkan supaya "halooo" sama dengan "halo" dan "makasiih" sama dengan "makasih".
const rapat = (s) => normalTeks(s).replace(/([a-z])\1+/g, "$1");
const cacheFrasa = new WeakMap();
/** Frasa dari beberapa daftar kata ditambah sapaan, terpanjang lebih dulu. Disusun ulang hanya bila daftarnya diganti. */
function frasa(setelan, ...kunci) {
  const sumber = kunci.map((k) => setelan[k]);
  const nama = kunci.join();
  if (!cacheFrasa.has(setelan)) cacheFrasa.set(setelan, new Map());
  const simpanan = cacheFrasa.get(setelan);
  const lama = simpanan.get(nama);
  if (lama && lama.sumber.every((x, i) => x === sumber[i])) return lama.isi;
  const isi = [...new Set([...sumber.flat(), ...SAPAAN].map(rapat).filter(Boolean))].sort((a, b) => b.length - a.length);
  simpanan.set(nama, { sumber, isi });
  return isi;
}
/** Kata yang tersisa setelah semua frasa di daftar dibuang. */
function sisaKata(teks, daftar) {
  let t = ` ${rapat(teks)} `;
  for (const f of daftar) while (t.includes(` ${f} `)) t = t.replace(` ${f} `, " ");
  return t.trim();
}

/** Pesan penutup customer seperti "ok makasih kak" atau hanya emoji: tidak perlu dibalas. "Kak?" saja bukan penutup. */
export function pesanPenutup(pesan, setelan) {
  if (pesan.tipe === "stiker" || pesan.tipe === "reaksi") return true;
  if (pesan.tipe && pesan.tipe !== "teks") return false;
  if (normalTeks(pesan.teks) === "") return !/\?/.test(pesan.teks || "");
  // Harus ada kata penutupnya, bukan hanya panggilan seperti "Pak".
  return sisaKata(pesan.teks, frasa(setelan, "kataPenutup")) === "" && sisaKata(pesan.teks, frasa(setelan)) !== "";
}
// Di dalam ucapan terima kasih, kata-kata ini berarti masih ada yang harus dikerjakan atau ditunggu dari toko, jadi bukan pamit.
const MASIH_PERLU = [
  "tolong", "tlg", "tlng", "minta", "mohon", "kirim*", "share*", "tunggu*", "ditunggu*", "menunggu", "nunggu", "kabari", "kabarin", "dikabari", "infokan", "infoin", "info ya",
  "cek*", "dicek*", "carikan", "cariin", "sisakan", "simpankan", "simpan dulu", "keep", "hubungi", "telepon", "telpon", "telp", "tlp", "call",
];
const MAKS_KATA_PAMIT = 14;
/**
 * Pamit customer: ucapan terima kasih yang pendek, tidak bertanya, tidak meminta apa pun, dan tidak memuat tanda mau beli.
 * "Baik kak, makasih infonya, nanti kalau jadi saya ke sana" tidak perlu dibalas. "Makasih kak, yang 5 kg berapa?" dan "makasih, saya tunggu ya" tetap menunggu.
 */
export function pesanPamit(pesan, setelan) {
  if (pesan.tipe && pesan.tipe !== "teks") return false;
  const teks = pesan.teks || "";
  if (!adaKata(teks, TERIMA_KASIH) || bertanya(teks) || adaKata(teks, MASIH_PERLU)) return false;
  if (normalTeks(teks).split(" ").filter(Boolean).length > MAKS_KATA_PAMIT) return false;
  return suhuPesan(pesan, setelan).suhu === "cold" && !kataKena(teks, setelan.kataClosing);
}
/** Pesan yang isinya hanya menyapa atau menutup: "Halo kak", "Assalamualaikum", "P", "ok makasih", stiker, emoji. Belum ada yang ditanyakan. */
export function hanyaSapaan(pesan, setelan) {
  if (pesan.tipe === "stiker" || pesan.tipe === "reaksi") return true;
  if (pesan.tipe && pesan.tipe !== "teks") return false;
  return sisaKata(pesan.teks, frasa(setelan, "kataSapa", "kataSalam", "kataPenutup")) === "";
}

/** Label satu pesan customer: { suhu, sebab }. sudahDiajak = kru sudah pernah mengajak beli di sesi ini. */
export function suhuPesan(pesan, setelan, sudahDiajak = false) {
  let teks = pesan.teks || "";
  if (adaKata(teks, BATAL)) teks = tanpaBatal(teks); // "belum beli, tanya dulu" bukan Warm, "ga jadi, harganya mahal" tetap Warm
  else {
    const kata = kataKena(teks, setelan.kataHot);
    if (kata) return { suhu: "hot", sebab: kata };
    const jumlah = JUMLAH.exec(normalTeks(teks));
    if (jumlah && !adaKata(teks, TANYA_HARGA)) return { suhu: "hot", sebab: jumlah[1] };
    if (pesan.tipe === "lokasi") return { suhu: "hot", sebab: "kirim lokasi" };
    if (pesan.tipe === "pesanan") return { suhu: "hot", sebab: "pesanan dari katalog" };
    const kataKata = normalTeks(teks).split(" ").filter(Boolean);
    if (sudahDiajak && kataKata.length && kataKata.length <= 4 && !adaKata(teks, TERIMA_KASIH) && adaKata(teks, setelan.kataSetuju)) return { suhu: "hot", sebab: `setuju: ${kataKata[0]}` };
  }
  const kata = kataKena(teks, setelan.kataWarm);
  if (kata) return { suhu: "warm", sebab: kata };
  if (TANYA_ADA.test(teks)) return { suhu: "warm", sebab: "ada?" };
  if (pesan.tipe === "foto" || pesan.tipe === "dokumen" || pesan.tipe === "katalog") return { suhu: "warm", sebab: `kirim ${pesan.tipe}` };
  return { suhu: "cold", sebab: "" };
}

const KATA_TANYA = [
  "apa", "apakah", "apanya", "kapan", "dimana", "mana", "kemana", "siapa", "kenapa", "knp", "mengapa", "gimana", "gmn", "bagaimana", "bgmn", "kok", "adakah", "bisakah", "bolehkah",
  "bisa ga", "bisa gak", "bisa ngga", "bisa nggak", "bisa tidak", "boleh ga", "boleh gak", "boleh nggak", "boleh tidak", "ga ya", "gak ya", "ngga ya", "nggak ya", "ada ngga",
  "apo", "mano", "dimano", "kemano", "siapo", "bilo", "ngapo", // logat Minang, Melayu, dan Palembang
];
// Pertanyaan yang ditutup "ga" atau "belum": "bisa kredit ga kak", "barangnya sudah jalan belum". Jawaban singkat seperti "belum kak" tidak termasuk.
const AKHIR_TANYA = /(?:^| )(?:\S+ \S+|buka|bisa|boleh|biso|jual|dapat|libur|terima) (?:ga|gak|gk|ngga|nggak|enggak|engga|tidak|tdk|dak|ndak|belum|blm)(?: (?:ya|sih|kak|ka|pak|bu|bang|bg|mas|mbak|min|da|uda|uni|yuk|mang))*$/;
/** Pesan ini bertanya: ada tanda tanya, kata tanya, atau ditutup "ga" dan sejenisnya. */
const bertanya = (teks) => /\?/.test(teks || "") || adaKata(teks, KATA_TANYA) || AKHIR_TANYA.test(normalTeks(teks));

const KATA_CUSTOMER = /^(customer|costumer|kustomer|cust|pelanggan|konsumen)(nya)?$/;
const DIRI = new Set(["saya", "aku", "sy", "kami", "jadi", "sebagai", "khusus", "layanan", "pelayanan"]);
const SESUDAH_DIRI = new Set(["saya", "aku", "sy", "kami", "lama", "baru", "setia", "tetap", "service", "servis", "care"]);
const PEMBUKA_NAMA = new Set(["saya", "aku", "sy", "ini", "kami", "kita"]);
const BUKAN_NAMA = new Set(["mau", "pakai", "pake", "beli", "cari", "butuh", "ambil", "pesan", "order", "lihat", "liat", "dapat", "dapet", "tahu", "tau", "baru", "sudah", "udah", "yang", "yg", "kan", "juga", "bukan", "barang", "warna", "harga", "produk", "merk", "merek"]);
/**
 * Tanda di pesan masuk bahwa yang menulis bukan pembeli, atau "" bila tidak ada:
 * - kata di daftar kataInternal, misalnya "setoran";
 * - menyebut customer sebagai orang lain: "ada customer nanya", "cust minta warna". Yang menulis hampir selalu kru atau toko lain.
 *   "Saya pelanggan lama", "customer saya minta", "promo pelanggan baru", dan "customer service" tidak termasuk;
 * - memperkenalkan diri dari supplier, kurir, atau gudang: "saya Rudi dari Avian". "Ini cat dari Avian" tidak termasuk.
 */
export function bukanPembeli(teks, setelan) {
  const kata = kataKena(teks, setelan.kataInternal);
  if (kata) return kata;
  const k = normalTeks(teks).split(" ");
  for (let i = 0; i < k.length; i++) {
    if (KATA_CUSTOMER.test(k[i]) && !DIRI.has(k[i - 1]) && !SESUDAH_DIRI.has(k[i + 1])) return [k[i], k[i + 1]].filter(Boolean).join(" ");
    if (k[i] !== "dari") continue;
    const kenalan = PEMBUKA_NAMA.has(k[i - 1]) || (PEMBUKA_NAMA.has(k[i - 2]) && !BUKAN_NAMA.has(k[i - 1]) && !adaKata(k[i - 1], setelan.kataWarm));
    const asal = kenalan && kataKena(k.slice(i + 1, i + 3).join(" "), setelan.kataNamaRagu);
    if (asal) return `dari ${asal}`;
  }
  return "";
}

/** Nama kru di akhir pesan, misalnya "Siap Pak -Dewi", "~ Fajar", atau "(Yoga)". Hanya nama yang ada di daftar. */
export function kruDiPesan(teks, daftarNama = []) {
  if (!teks || !daftarNama.length) return "";
  const m = /(?:[-~–—]\s*|\(|\b(?:admin|by|dari|dengan|ttd)\s+)([A-Za-z]{2,20})\)?\s*$/i.exec(String(teks).trim());
  if (!m) return "";
  return daftarNama.find((n) => n.toLowerCase() === m[1].toLowerCase()) || "";
}

/* ---------- sesi ---------- */

/** Pesan: { id, arah: "masuk" | "keluar", tipe, teks, at } */
export function urutkanPesan(pesan) {
  const unik = new Map();
  for (const p of pesan) if (p && p.id && Number.isFinite(p.at) && !unik.has(p.id)) unik.set(p.id, p);
  return [...unik.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

export function pecahSesi(pesan, setelan) {
  const jeda = (setelan.jedaSesiJam || 12) * JAM;
  const sesi = [];
  for (const p of urutkanPesan(pesan)) {
    const akhir = sesi[sesi.length - 1];
    if (akhir && p.at - akhir[akhir.length - 1].at <= jeda) akhir.push(p);
    else sesi.push([p]);
  }
  return sesi;
}

/** Balasan otomatis dibandingkan dengan chat customer pertama yang belum dibalas. */
export function balasanOtomatis(keluar, belumDibalasSejak, setelan) {
  if (belumDibalasSejak === null || belumDibalasSejak === undefined) return false;
  const detik = (keluar.at - belumDibalasSejak) / 1000;
  return detik >= 0 && detik <= (setelan.autoReplyDetik ?? 10) && String(keluar.teks || "").trim().length >= (setelan.autoReplyMinKarakter ?? 25);
}

const PANAS = { cold: 0, warm: 1, hot: 2 };

/**
 * Naikkan bila hitungSesi mendapat angka baru. Penghubung lalu menghitung angka baru itu sekali untuk chat lama yang isinya masih disimpan.
 * 2 = nota belanja (nota, notaNilai).
 * 3 = ucapan pamit customer dikenali sebagai penutup (pesanPamit): chat lama yang tertulis menunggu padahal sudah ditutup customer berhenti menunggu.
 */
export const VERSI_ANGKA = 3;

/** Rupiah pertama di sebuah teks: "Rp 526,012.00", "Rp526.012", "Rp 1.250.000,50". Sen dibuang. 0 bila tidak ada. */
export function rupiahDiTeks(teks) {
  const m = /rp\.?\s*([\d.,]*\d)/i.exec(String(teks || ""));
  if (!m) return 0;
  // Satu atau dua angka sesudah pemisah terakhir adalah sen, tiga angka adalah ribuan.
  return Number(m[1].replace(/[.,]\d{1,2}$/, "").replace(/[.,]/g, "")) || 0;
}
const BUKAN_TOTAL = /sub ?total|diskon|potongan|bayar|tunai|kembali/i;
/**
 * Nota belanja dari kasir (POS) yang dikirim toko: memuat tanda nota, misalnya "Rincian Belanja", dan baris total dengan rupiahnya.
 * Hasilnya total belanja dalam rupiah, 0 bila bukan nota. Penawaran harga biasa tidak memuat tanda nota, jadi tidak terbaca.
 */
export function notaBelanja(teks, setelan) {
  if (!teks || !kataKena(teks, setelan.kataNota || TANPA_KATA)) return 0;
  const baris = String(teks).split("\n").filter((b) => /total/i.test(b) && /rp/i.test(b));
  const total = baris.find((b) => /total belanja/i.test(b)) || baris.filter((b) => !BUKAN_TOTAL.test(b)).pop();
  return total ? rupiahDiTeks(total.slice(total.search(/total/i))) : 0;
}

/**
 * Angka satu sesi dari daftar pesan yang sudah urut. Hasilnya yang ditulis penghubung ke Firestore.
 * saatPesan(pesan, { otomatis, detik }) dipanggil untuk setiap pesan, dipakai web untuk menulis "dibalas 3 mnt" di gelembung chat.
 */
export function hitungSesi(pesan, toko, setelan, { kru = [], saatPesan } = {}) {
  const awal = pesan[0];
  const akhir = pesan[pesan.length - 1];
  const w = wib(awal.at);
  const awalMasuk = awal.arah === "masuk";
  let belumSejak = null; // chat customer pertama yang belum dibalas, termasuk pesan penutup
  let menungguSejak = null; // sama, tetapi pesan penutup customer tidak dihitung
  let respon = null;
  let balasN = 0, balasTotal = 0, balasMaks = 0;
  let nMasuk = 0, nKeluar = 0, nOtomatis = 0;
  let suhu = "cold";
  const alasanSuhu = [];
  let indikasiKet = "";
  let ajak = false;
  let kruBertanya = false;
  let salam = null;
  let kruAuto = "";
  let bicara = false; // customer sudah menulis lebih dari sapaan
  let tanya = false; // customer sudah bertanya, atau menyebut barang, harga, pesanan, atau toko
  let kataDalam = ""; // kata yang biasanya bukan dari customer, misalnya "setoran"
  let notaNilai = 0; // jumlah total nota belanja yang dikirim toko sesudah customer menulis
  let nTelepon = 0; // panggilan WhatsApp yang tersambung: toko melayani lewat suara
  const notaTeks = new Set(); // nota yang dikirim dua kali dihitung sekali

  for (const p of pesan) {
    const ket = { otomatis: false, detik: null };
    if (p.arah === "masuk") {
      nMasuk++;
      if (!kataDalam) kataDalam = bukanPembeli(p.teks, setelan);
      const isi = !hanyaSapaan(p, setelan);
      if (isi) bicara = true;
      if (belumSejak === null) belumSejak = p.at;
      // "Ok" atau "iya" yang menjawab pertanyaan atau ajakan kru tetap dihitung menunggu, karena kru harus melanjutkan.
      const penutup = (pesanPenutup(p, setelan) && (!kruBertanya || p.tipe === "stiker" || adaKata(p.teks, TERIMA_KASIH))) || pesanPamit(p, setelan);
      if (menungguSejak === null && !penutup) menungguSejak = p.at;
      const l = suhuPesan(p, setelan, ajak);
      if (l.suhu !== "cold" || (isi && bertanya(p.teks))) tanya = true;
      if (PANAS[l.suhu] > PANAS[suhu]) suhu = l.suhu;
      if (l.sebab && !alasanSuhu.includes(l.sebab) && alasanSuhu.length < 6) alasanSuhu.push(l.sebab);
      const c = kataKena(p.teks, setelan.kataClosing);
      if (c) indikasiKet = `customer: ${c}`;
    } else {
      nKeluar++;
      // Panggilan yang tersambung adalah balasan toko lewat suara. Tidak pernah dianggap balasan otomatis, dan tidak dinilai salam atau ajakannya.
      const telepon = p.tipe === "telepon";
      if (telepon) nTelepon++;
      if (!telepon && balasanOtomatis(p, belumSejak, setelan)) {
        nOtomatis++;
        ket.otomatis = true;
      } else if (telepon) {
        if (menungguSejak !== null) {
          const detik = detikBuka(menungguSejak, p.at, toko, setelan);
          if (awalMasuk && respon === null) respon = detik;
          balasN++;
          balasTotal += detik;
          balasMaks = Math.max(balasMaks, detik);
          ket.detik = detik;
        }
        belumSejak = null;
        menungguSejak = null;
        kruBertanya = false;
        ket.telepon = true;
      } else {
        if (menungguSejak !== null) {
          const detik = detikBuka(menungguSejak, p.at, toko, setelan);
          if (awalMasuk && respon === null) respon = detik;
          balasN++;
          balasTotal += detik;
          balasMaks = Math.max(balasMaks, detik);
          ket.detik = detik;
        }
        belumSejak = null;
        menungguSejak = null;
        if (salam === null) salam = adaKata(p.teks, setelan.kataSalam);
        const diajak = adaKata(p.teks, setelan.kataAjakan);
        if (diajak) ajak = true;
        // Pesan suara tidak bisa dibaca aplikasi: jawaban kru soal barang atau harga membuktikan customer tadi bertanya.
        if (bicara && (diajak || adaKata(p.teks, setelan.kataWarm))) tanya = true;
        if (!kataDalam) kataDalam = kataKena(p.teks, setelan.kataInternalKru);
        kruBertanya = diajak || /\?/.test(p.teks || "");
        const c = kataKena(p.teks, setelan.kataClosingKru);
        if (c) indikasiKet = `kru: ${c}`;
        const k = kruDiPesan(p.teks, kru);
        if (k) kruAuto = k;
      }
      // Nota yang dikirim sebelum customer menulis apa pun adalah nota pembeli yang datang ke toko, bukan hasil chat ini.
      const total = nMasuk > 0 ? notaBelanja(p.teks, setelan) : 0;
      if (total && !notaTeks.has(p.teks)) {
        notaTeks.add(p.teks);
        notaNilai += total;
        indikasiKet = "kru: nota belanja";
      }
    }
    if (saatPesan) saatPesan(p, ket);
  }

  return {
    mulai: awal.at,
    akhir: akhir.at,
    tanggal: w.tanggal,
    jam: w.jam,
    waktu: kodeWaktu(awal.at, toko, setelan),
    dalamJam: bukaPada(awal.at, toko, setelan),
    awalMasuk, // true = customer yang mulai, false = toko yang mulai (follow up)
    tanya,
    kataDalam,
    nMasuk,
    nKeluar,
    dibalas: awalMasuk ? respon !== null : nMasuk > 0,
    respon, // detik di jam buka, null = belum atau tidak dibalas
    balasN,
    balasTotal,
    balasMaks,
    otomatis: nOtomatis > 0,
    menunggu: menungguSejak !== null,
    menungguSejak,
    suhu,
    alasanSuhu,
    indikasi: !!indikasiKet,
    indikasiKet,
    nota: notaNilai > 0, // toko mengirim nota belanja dari kasir di chat ini
    telepon: nTelepon > 0, // ada panggilan WhatsApp yang tersambung di chat ini
    notaNilai,
    ajak,
    salam, // null = belum ada balasan kru
    kruAuto,
    teksAkhir: cuplikan(akhir),
    arahAkhir: akhir.arah,
  };
}

const NAMA_TIPE = {
  foto: "[Foto]", video: "[Video]", suara: "[Pesan suara]", dokumen: "[Dokumen]", stiker: "[Stiker]", lokasi: "[Lokasi]", kontak: "[Kontak]",
  telepon: "[Telepon]", katalog: "[Katalog]", pesanan: "[Pesanan]", lain: "[Pesan lain]",
};
export function cuplikan(p, maks = 90) {
  const t = String(p.teks || "").replace(/\s+/g, " ").trim();
  const isi = t ? (p.tipe && p.tipe !== "teks" ? `${NAMA_TIPE[p.tipe] || ""} ${t}`.trim() : t) : NAMA_TIPE[p.tipe] || "";
  return isi.length > maks ? `${isi.slice(0, maks - 1)}…` : isi;
}

/* ---------- customer atau internal ---------- */

const cacheIw = new WeakMap();
/** Kata di daftar nama internal yang menyebut Inti Warna sendiri. */
function kataIw(daftar) {
  if (!Array.isArray(daftar)) return [];
  if (!cacheIw.has(daftar)) cacheIw.set(daftar, daftar.filter((k) => /^(iw|inti ?warna)$/.test(normalTeks(k))));
  return cacheIw.get(daftar);
}
const TEBAK_BAGIAN = [
  ["scm", ["scm", "supply chain", "purchasing", "logistik"]],
  ["gudang", ["gudang", "warehouse"]],
  ["ekspedisi", ["ekspedisi", "expedisi", "expedition", "cargo", "kurir", "driver", "supir", "sopir", "jne", "jnt", "sicepat", "anteraja", "lalamove", "gojek", "grab", "maxim"]],
  ["supplier", ["sales", "supplier", "distributor", "principal", "nippon", "dulux", "avian", "jotun", "mowilex", "propan", "indaco", "danapaint"]],
  ["pusat", ["hrd", "hcga", "finance", "accounting", "kantor pusat", "head office", "spv", "supervisor"]],
  ["kru", ["kru", "crew", "kepala toko", "kasir", "admin", "tim", "staff", "staf", "karyawan"]],
];
/** Tebakan dari kata yang ditemukan di isi chat, hanya untuk kata yang jelas bagiannya. */
const TEBAK_ISI = [
  ["ekspedisi", ["driver", "kurir", "supir", "sopir", "gojek", "grab", "maxim", "lalamove", "ekspedisi", "paket*", "titik*", "lokasi*", "koli", "jemput paket", "ambil paket", "antar paket"]],
  ["supplier", ["sales", "menawarkan", "penawaran*", "tukar faktur", "titip faktur", "jatuh tempo", "penagihan", "distributor", "konsinyasi", "kunjungan*"]],
  ["kru", ["absen*", "lembur*", "shift*", "cuti*", "gaji*", "kasbon*", "kas bon", "seragam*", "libur", "off", "izin*", "ijin*", "surat izin", "surat dokter", "kunci*", "briefing"]],
  ["scm", ["scm", "permintaan*", "penerimaan*", "po toko", "po untuk toko", "stok minimum", "slow moving", "fast moving", "dead stock", "deadstock", "forecast"]],
];
/** Tebakan bagian dari nama kontak atau nama grup. Hanya untuk mengisi pilihan awal, orang tetap bisa menggantinya. */
export const tebakBagian = (teks) => (TEBAK_BAGIAN.find(([, kata]) => adaKata(teks, kata)) || [""])[0];
const tebakIsi = (kata) => (TEBAK_ISI.find(([, daftar]) => adaKata(kata, daftar)) || [""])[0];

/**
 * Siapa yang chat di sebuah sesi: { jenis: "customer" | "cek" | "internal", bagian, sebab, manual }.
 * `daftar` = isi wtInternal: { isi, customer, tokoIw, pengirim, grup, multi, sering }, kuncinya nomor. `namaToko` { kode: nama } hanya untuk keterangan.
 * Urutannya dari yang paling pasti: ditandai orang, nomor WhatsApp toko IW, anggota grup internal, nama kontak.
 * Tanda yang masih bisa salah tidak langsung dibuang ke internal, tetapi masuk "Perlu dicek" supaya customer tidak hilang.
 */
export function kenaliSesi(s, daftar, setelan) {
  const n = s.nomor;
  const d = daftar || {};
  // nama = nama di kontak HP toko, atau nama WhatsApp bila nomornya tidak disimpan. namaWa = nama yang ditulis orangnya sendiri.
  const nama = s.nama || "";
  const namaWa = s.namaWa || "";
  const tebakan = () => tebakBagian(`${nama} ${namaWa}`);
  const internal = (bagian, sebab, manual = false) => ({ jenis: "internal", bagian: bagian || "lain", sebab, manual });
  const cek = (sebab, kata = "") => ({ jenis: "cek", bagian: tebakan() || (kata && tebakIsi(kata)), sebab, manual: false });

  const tanda = d.isi?.[n];
  if (tanda) return internal(tanda.bagian, `Ditandai internal oleh ${tanda.oleh || "admin"}`, true);
  if (d.customer?.[n]) return { jenis: "customer", bagian: "", sebab: `Ditandai customer oleh ${d.customer[n].oleh || "admin"}`, manual: true };
  if (d.tokoIw?.[n]) return internal("toko", `Nomor WhatsApp toko ${d.namaToko?.[d.tokoIw[n]] || d.tokoIw[n]}`);
  if (d.pengirim?.includes(n)) return internal("pusat", "Nomor pengirim laporan grup");
  if (d.grup?.[n]) return internal(tebakan() || tebakBagian(d.grup[n]), `Anggota grup WhatsApp ${d.grup[n]}`);

  const disimpan = !!nama && nama !== namaWa;
  const customer = kataKena(nama, setelan.kataNamaCustomer) || kataKena(namaWa, setelan.kataNamaCustomer);
  let ragu = "";
  if (!customer) {
    const kontak = kataKena(nama, setelan.kataNamaInternal);
    const wa = kataKena(namaWa, setelan.kataNamaInternal);
    const iw = kataKena(`${nama} ${namaWa}`, kataIw(setelan.kataNamaInternal));
    if ((kontak && disimpan) || iw) return internal(tebakan() || "kru", `Nama kontak memuat "${kontak || iw}"`);
    const kata = kontak || wa || kataKena(nama, setelan.kataNamaRagu) || kataKena(namaWa, setelan.kataNamaRagu);
    if (kata) ragu = `Nama kontak memuat "${kata}"`;
  }
  // Toko yang memulai chat ke penjual makanan atau keperluan harian: biasanya kru yang berbelanja memakai HP toko.
  const penjual = !customer && !s.awalMasuk && (kataKena(nama, setelan.kataNamaPenjual || TANPA_KATA) || kataKena(namaWa, setelan.kataNamaPenjual || TANPA_KATA));
  // Hasil yang sudah ditandai kru berarti chatnya sudah dibaca orang: tidak perlu dicek lagi.
  if (!s.hasil) {
    if (ragu) return cek(ragu);
    if (penjual) return cek(`Toko yang memulai chat, dan nama kontak memuat "${penjual}"`);
    if (!(customer && disimpan)) {
      if (s.kataDalam) return cek(`Isi chat memuat "${s.kataDalam}"`, s.kataDalam);
      const banyak = d.multi?.[n] || 0;
      if (banyak >= (setelan.batasBanyakToko ?? 3)) return cek(`Chat ke ${banyak} toko IW dalam 30 hari`);
      const sering = d.sering?.[n] || 0;
      if (sering >= (setelan.batasSering ?? 10)) return cek(`Chat ${sering} kali dalam 30 hari`);
    }
  }
  return { jenis: "customer", bagian: "", sebab: customer ? `Nama kontak memuat "${customer}"` : s.hasil ? "Hasilnya sudah ditandai" : "Tidak ada tanda internal", manual: false };
}
/**
 * Chat yang tertulis menunggu balasan padahal percakapannya sudah berlanjut di chat berikutnya dari nomor yang sama di toko yang sama:
 * toko sudah menulis lagi, atau customer menulis lagi dan chat barunya yang sekarang menunggu. Hanya lanjutan yang mulai sebelum
 * batas menunggu habis. Terjadi bila lanjutannya datang sesudah jeda sesi, sehingga tercatat sebagai chat baru.
 */
export function punyaLanjutan(sesi) {
  const per = new Map();
  for (const s of sesi) {
    const kunci = s.kontak || (s.toko && s.nomor ? `${s.toko}_${s.nomor}` : "");
    if (!kunci) continue;
    if (!per.has(kunci)) per.set(kunci, []);
    per.get(kunci).push(s);
  }
  const hasil = new Set();
  for (const daftar of per.values()) {
    if (daftar.length < 2) continue;
    daftar.sort((a, b) => a.mulai - b.mulai);
    daftar.forEach((s, i) => {
      if (!s.menunggu) return;
      for (const x of daftar.slice(i + 1)) {
        if (x.mulai - s.akhir >= MAKS_TUNGGU) break;
        if (x.mulai > s.akhir && (x.nKeluar > 0 || x.menunggu)) return void hasil.add(s);
      }
    });
  }
  return hasil;
}
/**
 * Pasang jenis, bagian, dan sebab ke setiap sesi. Dipakai web dan penghubung, jadi hasilnya selalu sama.
 * `dilanjutkan` ikut dipasang, lihat punyaLanjutan. Tanda yang sudah ada dipertahankan, supaya satu chat yang dikenali ulang sendirian tidak kehilangan tandanya.
 *
 * Closing dari nota: chat customer yang belum ditandai orang dan memuat nota belanja dari kasir dihitung closing dengan nilai notanya
 * (`hasilNota`). Tidak disimpan ke database, jadi tanda dari orang selalu menang: begitu orang menandai hasilnya, tanda itu yang dipakai.
 */
export const kenaliSemua = (sesi, daftar, setelan) => {
  const lanjut = punyaLanjutan(sesi);
  return sesi.map((asal) => {
    // Closing yang dipasang di sini pada putaran sebelumnya dihitung lagi dari awal. Yang ditandai orang punya `ditandaiOleh`.
    const s = asal.hasilNota && !asal.ditandaiOleh ? { ...asal, hasil: "", nilai: 0 } : asal;
    const k = kenaliSesi(s, daftar, setelan);
    const dariNota = !s.hasil && !!s.nota && k.jenis === "customer";
    return {
      ...s, jenis: k.jenis, bagian: k.bagian, sebabJenis: k.sebab, jenisManual: k.manual, dilanjutkan: lanjut.has(asal) || !!s.dilanjutkan,
      hasilNota: dariNota, ...(dariNota ? { hasil: "closing", nilai: Number(s.notaNilai) || 0 } : {}),
    };
  });
};

/* ---------- penilaian satu sesi ---------- */

export const suhuSesi = (s) => s.suhuManual || s.suhu || "cold";
export const jenisSesi = (s) => s.jenis || "customer";
/** Chat yang dimulai customer. Dasar hitungan pelayanan: respon, dalam target, tidak dibalas. */
export const chatCustomer = (s) => jenisSesi(s) === "customer" && !!s.awalMasuk && s.hasil !== "bukan";
/** Leads: chat customer yang bertanya. Yang belum bertanya tidak dihitung, kecuali kru sudah menandai hasilnya. */
export const leadSah = (s) => chatCustomer(s) && (!!s.tanya || s.hasil === "closing" || s.hasil === "tidak");
export const belumBertanya = (s) => chatCustomer(s) && !leadSah(s);
export const kruSesi = (s) => String(s.kru || s.kruAuto || "").trim();
const adaRespon = (s) => s.respon !== null && s.respon !== undefined;
const batasDetik = (setelan) => (setelan.slaMenit || 5) * 60;

/** true = dibalas dalam target, false = dibalas lewat target, null = belum dibalas atau bukan chat customer. */
export const dalamSla = (s, setelan) => (chatCustomer(s) && adaRespon(s) ? s.respon <= batasDetik(setelan) : null);
const keMs = (t) => (t && typeof t.toMillis === "function" ? t.toMillis() : Number(t) || 0);
/**
 * Customer sudah dilayani di luar chat ini: ditelepon, datang ke toko, atau dilayani toko lain (lihat LUAR di defaults.mjs).
 * Tandanya dipasang orang. Begitu ada pesan baru sesudah tanda itu, tandanya gugur sendiri dan chatnya dihitung menunggu lagi.
 */
export const ditanganiLuar = (s) => !!s.luar && keMs(s.luarAt) >= (s.akhir || 0);
/** Masih menunggu di chat ini sendiri: belum dibalas, percakapannya tidak berlanjut di chat berikutnya, dan belum dilayani di luar chat. */
const masihMenunggu = (s) => !!s.menunggu && !s.dilanjutkan && !ditanganiLuar(s);
export const tidakDibalas = (s) => chatCustomer(s) && !adaRespon(s) && masihMenunggu(s);

/**
 * Rata-rata waktu respon yang ikut menghitung chat yang belum dibalas: lamanya dihitung sampai `now`, misalnya saat laporan dikirim.
 * Sepuluh chat, sembilan dibalas dengan jumlah 55 menit dan satu belum dibalas sejak 4 jam: (55 + 240) / 10 = 29,5 menit.
 * Semua dalam detik jam buka. `cariToko(kode)` memberi tokonya, untuk jam buka toko itu. Chat yang ditutup customer sendiri ("ok", stiker) tidak ikut.
 */
export function responBerjalan(sesi, cariToko, setelan, now = Date.now()) {
  let total = 0, dibalas = 0, belum = 0;
  for (const s of sesi) {
    if (!chatCustomer(s)) continue;
    if (adaRespon(s)) {
      total += s.respon;
      dibalas++;
    } else if (masihMenunggu(s) && s.menungguSejak) {
      total += detikBuka(s.menungguSejak, now, cariToko(s.toko), setelan);
      belum++;
    }
  }
  return { rata: bagi(total, dibalas + belum), dibalas, belum, n: dibalas + belum };
}
/**
 * Menunggu balasan yang masih relevan: chat terakhir belum lewat 48 jam. Yang perlu dicek ikut bila orangnya yang chat lebih dulu,
 * karena bisa saja customer. Yang perlu dicek dan dimulai toko tidak ikut sampai dipastikan customer: biasanya supplier, kurir, atau penjual makanan.
 */
export function menungguBalasan(s, now = Date.now()) {
  const jenis = jenisSesi(s);
  return masihMenunggu(s) && jenis !== "internal" && !(jenis === "cek" && !s.awalMasuk) && s.hasil !== "bukan" && now - s.akhir < MAKS_TUNGGU;
}
/** Lama menunggu dalam detik jam buka. */
export const lamaMenunggu = (s, now, toko, setelan) => (s.menungguSejak ? detikBuka(s.menungguSejak, now, toko, setelan) : 0);

export function perluDitandai(s, setelan, now = Date.now()) {
  if (!leadSah(s) || s.hasil) return false;
  return !!s.indikasi || now - s.akhir > (setelan.tandaiSetelahJam ?? 2) * JAM;
}
export const TANDA = {
  tunggu: "Menunggu balasan",
  lama: "Menunggu lama",
  tidak: "Tidak dibalas",
  lambat: "Balas lambat",
  ajak: "Tanpa ajakan beli",
  salam: "Tanpa salam",
};
/** Penanda masalah sebuah sesi, dari yang paling penting. */
export function tandaSesi(s, setelan, now = Date.now(), toko = null) {
  const t = [];
  if (menungguBalasan(s, now)) t.push(lamaMenunggu(s, now, toko, setelan) >= (setelan.menungguLamaMenit ?? 15) * 60 ? "lama" : "tunggu");
  else if (tidakDibalas(s)) t.push("tidak");
  if (dalamSla(s, setelan) === false) t.push("lambat");
  if (leadSah(s) && suhuSesi(s) !== "cold" && !s.ajak && s.nKeluar > 0 && s.hasil !== "closing") t.push("ajak");
  if (jenisSesi(s) === "customer" && s.hasil !== "bukan" && s.salam === false) t.push("salam");
  return t;
}
/** Urutan review: yang paling bermasalah lebih dulu. */
export function prioritasReview(s, setelan, now = Date.now(), toko = null) {
  const t = tandaSesi(s, setelan, now, toko);
  return (
    (tidakDibalas(s) ? 4 : 0) + (t.includes("lambat") ? 3 : 0) + (t.includes("ajak") ? 2 : 0) + (t.includes("salam") ? 1 : 0) +
    (s.hasil === "tidak" && suhuSesi(s) !== "cold" ? 1 : 0)
  );
}

/* ---------- rekap ---------- */

export function median(angka) {
  const a = angka.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const t = Math.floor(a.length / 2);
  return a.length % 2 ? a[t] : (a[t - 1] + a[t]) / 2;
}
const bagi = (a, b) => (b ? a / b : null);

/**
 * Semua angka untuk sekumpulan sesi. Setiap chat masuk tepat satu kelompok:
 *   semua = internal + cek + bukan + followUp + chat, dan chat = leads + sapa (belum bertanya)
 */
export function rekap(sesi, setelan, now = Date.now()) {
  const r = {
    semua: 0, internal: 0, cek: 0, chat: 0, sapa: 0, leads: 0, kontakBaru: 0, followUp: 0, followUpDibalas: 0, followUpClosing: 0, followUpNilai: 0, hot: 0, warm: 0, cold: 0,
    slaDasar: 0, slaOk: 0, tidakDibalas: 0, menunggu: 0, indikasi: 0, ajak: 0, prospekDiajak: 0, salamDasar: 0, salamOk: 0,
    closing: 0, closingProspek: 0, tidak: 0, bukan: 0, belum: 0, perluTandai: 0, nilai: 0, direview: 0, skorTotal: 0,
    balasN: 0, balasTotal: 0, nMasuk: 0, nKeluar: 0,
  };
  const respon = [];
  for (const s of sesi) {
    r.semua++;
    if (menungguBalasan(s, now)) r.menunggu++;
    if (jenisSesi(s) === "internal") {
      r.internal++;
      continue;
    }
    if (jenisSesi(s) === "cek") {
      r.cek++;
      continue;
    }
    r.nMasuk += s.nMasuk || 0;
    r.nKeluar += s.nKeluar || 0;
    r.balasN += s.balasN || 0;
    r.balasTotal += s.balasTotal || 0;
    if (s.review && Number.isFinite(s.review.skor)) {
      r.direview++;
      r.skorTotal += s.review.skor;
    }
    if (s.hasil === "bukan") {
      r.bukan++;
      continue;
    }
    if (!s.awalMasuk) {
      r.followUp++;
      if (s.nMasuk > 0) r.followUpDibalas++;
      if (s.hasil === "closing") {
        r.followUpClosing++;
        r.followUpNilai += Number(s.nilai) || 0;
      }
      continue;
    }
    // Pelayanan dihitung dari semua chat customer, termasuk yang belum bertanya.
    r.chat++;
    if (s.salam === true || s.salam === false) {
      r.salamDasar++;
      if (s.salam) r.salamOk++;
    }
    const sla = dalamSla(s, setelan);
    if (sla !== null) {
      r.slaDasar++;
      respon.push(s.respon);
      if (sla) r.slaOk++;
    }
    if (tidakDibalas(s)) r.tidakDibalas++;
    if (!leadSah(s)) {
      r.sapa++;
      continue;
    }
    // Penjualan dihitung dari leads.
    const suhu = suhuSesi(s);
    r.leads++;
    r[suhu]++;
    if (s.kontakBaru) r.kontakBaru++;
    if (s.indikasi && !s.hasil) r.indikasi++;
    if (s.ajak) {
      r.ajak++;
      if (suhu !== "cold") r.prospekDiajak++;
    }
    if (s.hasil === "closing") {
      r.closing++;
      if (suhu !== "cold") r.closingProspek++;
      r.nilai += Number(s.nilai) || 0;
    } else if (s.hasil === "tidak") r.tidak++;
    else r.belum++;
    if (perluDitandai(s, setelan, now)) r.perluTandai++;
  }
  r.prospek = r.hot + r.warm;
  r.responMedian = median(respon);
  r.responRata = bagi(respon.reduce((a, b) => a + b, 0), respon.length);
  r.balasRata = bagi(r.balasTotal, r.balasN);
  r.lambat = r.slaDasar - r.slaOk;
  r.slaPersen = bagi(r.slaOk, r.slaDasar);
  r.konversi = bagi(r.closing, r.leads);
  r.konversiProspek = bagi(r.closingProspek, r.prospek);
  r.ditandaiPersen = bagi(r.closing + r.tidak, r.leads);
  r.ajakPersen = bagi(r.prospekDiajak, r.prospek);
  r.salamPersen = bagi(r.salamOk, r.salamDasar);
  r.skorReview = bagi(r.skorTotal, r.direview);
  return r;
}

export function kelompokkan(sesi, kunci) {
  const m = new Map();
  for (const s of sesi) {
    const k = kunci(s);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(s);
  }
  return m;
}

export function rekapHarian(sesi, dari, sampai, setelan, now = Date.now()) {
  const per = kelompokkan(sesi, (s) => s.tanggal);
  return daftarTanggal(dari, sampai).map((tanggal) => ({ tanggal, ...rekap(per.get(tanggal) || [], setelan, now) }));
}
/** Jumlah chat internal per bagian, terbanyak lebih dulu. */
export function rekapInternal(sesi) {
  const m = new Map();
  for (const s of sesi) if (jenisSesi(s) === "internal") m.set(s.bagian || "lain", (m.get(s.bagian || "lain") || 0) + 1);
  return [...m.entries()].map(([bagian, n]) => ({ bagian, n })).sort((a, b) => b.n - a.n);
}
/** Leads masuk dan median respon chat customer untuk setiap jam 0-23. */
export function rekapJam(sesi) {
  const jam = Array.from({ length: 24 }, (_, j) => ({ jam: j, leads: 0, respon: [] }));
  for (const s of sesi) {
    if (!chatCustomer(s)) continue;
    if (leadSah(s)) jam[s.jam].leads++;
    if (adaRespon(s)) jam[s.jam].respon.push(s.respon);
  }
  return jam.map((j) => ({ jam: j.jam, leads: j.leads, responMedian: median(j.respon) }));
}
const SEBARAN = [
  ["Sampai 1 menit", 0, 60], ["1 sampai 5 menit", 60, 300], ["5 sampai 15 menit", 300, 900], ["15 sampai 30 menit", 900, 1800], ["30 sampai 60 menit", 1800, 3600], ["Lebih dari 1 jam", 3600, Infinity],
];
export function sebaranRespon(sesi) {
  const chat = sesi.filter(chatCustomer);
  return [
    ...SEBARAN.map(([nama, a, b]) => ({ nama, n: chat.filter((s) => adaRespon(s) && (s.respon > a || a === 0) && s.respon <= b).length })),
    { nama: "Tidak dibalas", n: chat.filter(tidakDibalas).length },
  ];
}
export const namaAlasan = (kode, setelan) => ((setelan.alasan || []).find((a) => a.kode === kode) || { nama: kode ? "Lainnya" : "-" }).nama;
export function rekapAlasan(sesi, setelan) {
  const hitung = new Map();
  for (const s of sesi) if (leadSah(s) && s.hasil === "tidak") hitung.set(s.alasan || "lain", (hitung.get(s.alasan || "lain") || 0) + 1);
  const total = [...hitung.values()].reduce((a, b) => a + b, 0);
  let kum = 0;
  return [...hitung.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([kode, n]) => {
      kum += n;
      return { kode, nama: namaAlasan(kode, setelan), n, persen: bagi(n, total), kumulatif: bagi(kum, total) };
    });
}

/** Rekap per kru: leads, median respon, closing. Leads tanpa nama kru dihitung terpisah. */
export function rekapKru(sesi, setelan, now = Date.now()) {
  let tanpa = 0;
  const m = new Map();
  for (const s of sesi) {
    if (!chatCustomer(s)) continue;
    const nama = kruSesi(s);
    if (!nama) {
      if (leadSah(s)) tanpa++;
      continue;
    }
    const k = `${s.toko}|${nama.toLowerCase()}`;
    if (!m.has(k)) m.set(k, { nama, toko: s.toko, sesi: [] });
    m.get(k).sesi.push(s);
  }
  const daftar = [...m.values()].map(({ nama, toko, sesi: milik }) => ({ ...rekap(milik, setelan, now), nama, toko }));
  return { daftar: daftar.sort((a, b) => b.leads - a.leads || a.nama.localeCompare(b.nama)), tanpa };
}

/* ---------- review ---------- */

/** Skor review 0-100: Ya / (Ya + Tidak). Jawaban "Tidak perlu" tidak ikut dihitung. */
export function skorReview(jawaban, setelan) {
  let ya = 0, tidak = 0;
  for (const it of setelan.review || []) {
    if (jawaban[it.kode] === "ya") ya++;
    else if (jawaban[it.kode] === "tidak") tidak++;
  }
  return ya + tidak ? Math.round((ya / (ya + tidak)) * 100) : null;
}
const direview = (s) => !!s.review && Number.isFinite(s.review.skor);
/** Persen terpenuhi untuk setiap poin checklist. */
export function rekapPoin(sesi, setelan) {
  return (setelan.review || []).map((it) => {
    let ya = 0, tidak = 0;
    for (const s of sesi) {
      if (!direview(s)) continue;
      const v = (s.review.item || {})[it.kode];
      if (v === "ya") ya++;
      else if (v === "tidak") tidak++;
    }
    return { kode: it.kode, nama: it.nama, n: ya + tidak, persen: bagi(ya, ya + tidak) };
  });
}
export function rekapReview(sesi, kunci, setelan) {
  return [...kelompokkan(sesi.filter(direview), kunci).entries()]
    .map(([k, milik]) => {
      const lemah = rekapPoin(milik, setelan).filter((p) => p.persen !== null && p.persen < 1).sort((a, b) => a.persen - b.persen)[0];
      const total = milik.reduce((a, s) => a + s.review.skor, 0);
      return { kunci: k, n: milik.length, skor: Math.round(total / milik.length), lemah: lemah ? lemah.nama : "", lemahPersen: lemah ? lemah.persen : null };
    })
    .sort((a, b) => b.skor - a.skor || b.n - a.n);
}

/* ---------- nomor ---------- */

export function rapikanNomor(n) {
  let d = String(n || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = `62${d.slice(1)}`;
  else if (d.startsWith("8")) d = `62${d}`;
  return d;
}
export const nomorSah = (n) => /^[1-9]\d{8,14}$/.test(n);
/** WhatsApp kadang menyembunyikan nomor customer. Penghubung menyimpannya sebagai "lid…". */
export const nomorTersembunyi = (n) => /^lid/.test(String(n || ""));
export function tampilNomor(n) {
  const d = String(n || "");
  if (!d) return "-";
  if (nomorTersembunyi(d)) return "Nomor disembunyikan WhatsApp";
  if (d.startsWith("62") && d.length > 9) {
    const r = d.slice(2);
    return `+62 ${r.slice(0, 3)}-${r.slice(3, 7)}-${r.slice(7)}`.replace(/-$/, "");
  }
  return `+${d}`;
}
/**
 * Toko lain yang disebut di sebuah nama WhatsApp, padahal tokonya sendiri tidak disebut. Misalnya "Inti Warna Harapan Raya" di HP yang
 * ditautkan sebagai Arifin. null = tidak ada tanda salah toko. Hanya untuk mengingatkan orang, tidak dipakai menolak.
 */
export function tokoLainDiNama(nama, toko, semua) {
  const rapat = (s) => normalTeks(s).replace(/ /g, "");
  const isi = rapat(nama);
  const disebut = (t) => [t.pendek, t.nama].some((n) => rapat(n).length >= 4 && isi.includes(rapat(n)));
  return disebut(toko) ? null : semua.find((t) => t.kode !== toko.kode && disebut(t)) || null;
}
export const samarkanNomor = (n) => (!n ? "-" : nomorTersembunyi(n) ? "nomor tersembunyi" : `…${String(n).slice(-4)}`);
