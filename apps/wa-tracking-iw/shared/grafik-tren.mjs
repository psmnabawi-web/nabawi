// Gambar tren rata-rata respon harian per toko, dalam SVG. Dipakai penghubung (diubah jadi foto untuk grup) dan web (pratinjau),
// jadi gambar di pratinjau = gambar yang dikirim. Satu baris per toko, didahului baris semua toko, isinya grafik batang: satu batang satu
// tanggal, angkanya di atas batang dan tanggalnya di bawah. Semua baris memakai skala yang sama supaya bisa dibandingkan.
// Ukurannya untuk layar HP: lebar 1080, huruf paling kecil 19.
import { menitRespon, rentangPendek, ribuan, sebutRentang } from "./laporan.mjs";

const LEBAR = 1080;
const TEPI = 40;
const W = { navy: "#04204c", latar: "#f3f5fa", kartu: "#ffffff", gabungan: "#e6edf8", garis: "#e2e8f0", tinta: "#0f172a", redup: "#5b6b82", data: "#0071bf", kemarin: "#dfeaf7", sesuai: "#c9f0d6" };
const HURUF = "Plus Jakarta Sans, sans-serif";
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const SKALA = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 540, 600, 720, 900, 1080, 1440];
const MAKS_NAMA = 18;

const KEPALA = 196; // pita biru tua di atas
const UBIN = { y: KEPALA + 24, t: 120 };
const JUDUL = { y: UBIN.y + UBIN.t + 24, t: 36 };
const BARIS = { t: 150, jarak: 8 };
const PLOT = { atas: 41, bawah: 118, tanggal: 139 }; // puncak batang tertinggi, garis dasarnya, dan tulisan tanggal, dari tepi atas baris
const KOLOM = { x1: 396, x2: 994 }; // tengah batang pertama dan terakhir
const MUAT_SEMUA = 14; // sampai sekian hari, setiap batang muat dengan angkanya
const SEMINGGU = 7; // lebih dari itu: batang kecil untuk semua hari di kiri, dan 7 hari terakhir dengan angkanya di kanan
const KECIL = { x1: 368, x2: 642 }; // tempat batang kecil

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const bulat = (n) => Math.round(n * 10) / 10;
const teks = (x, y, isi, { ukuran = 21, tebal = 500, warna = W.redup, jangkar = "", renggang = 0, pudar = 1 } = {}) =>
  `<text x="${bulat(x)}" y="${bulat(y)}" font-family="${HURUF}" font-size="${ukuran}" font-weight="${tebal}" fill="${warna}"${jangkar ? ` text-anchor="${jangkar}"` : ""}${renggang ? ` letter-spacing="${renggang}"` : ""}${pudar < 1 ? ` fill-opacity="${pudar}"` : ""}>${esc(isi)}</text>`;
const pecah = (tanggal) => {
  const [, m, d] = tanggal.split("-").map(Number);
  return { d: String(d), b: BULAN[m - 1] };
};
const tglPendek = (tanggal) => Object.values(pecah(tanggal)).join(" ");
/** Menit sebagai angka utuh, sama dengan yang ditulis. null bila tidak ada chat customer. */
const menit = (x) => (x.n ? Math.round(x.rata / 60) : null);

/**
 * Batas atas skala, dalam menit, untuk semua toko. Beberapa hari yang sangat lambat tidak boleh membuat batang toko lain nyaris rata:
 * bila nilai tertinggi lebih dari satu setengah kali skala yang cukup untuk 9 dari 10 nilai, skalanya berhenti di situ dan yang lebih tinggi
 * digambar terpotong. Angkanya tetap tertulis utuh. Skala paling kecil empat kali target, supaya beda satu dua menit tidak tampak besar.
 */
export function skalaTren(nilai, target) {
  const naik = (x) => SKALA.find((s) => s >= x) ?? Math.ceil(x / 360) * 360;
  const paling = target * 4;
  const urut = nilai.filter(Number.isFinite).sort((a, b) => a - b);
  if (!urut.length) return { maks: naik(paling), potong: false };
  const tinggi = urut.at(-1);
  const hemat = naik(Math.max(paling, urut[Math.min(urut.length - 1, Math.floor(urut.length * 0.9))] * 1.1));
  return tinggi > hemat * 1.5 ? { maks: hemat, potong: true } : { maks: naik(Math.max(tinggi, paling)), potong: false };
}

/** Satu batang: ujung atas membulat, dasar rata. Yang melebihi skala digambar setinggi skala dan dibelah miring. */
function batang(x, lebar, dasar, tinggi, warna, lewat, alas) {
  const r = Math.min(8, lebar / 3, tinggi);
  const [kiri, kanan, atas] = [x - lebar / 2, x + lebar / 2, dasar - tinggi];
  const bentuk = `<path d="M${bulat(kiri)} ${dasar} V${bulat(atas + r)} Q${bulat(kiri)} ${bulat(atas)} ${bulat(kiri + r)} ${bulat(atas)} H${bulat(kanan - r)} Q${bulat(kanan)} ${bulat(atas)} ${bulat(kanan)} ${bulat(atas + r)} V${dasar} Z" fill="${warna}"/>`;
  if (!lewat) return bentuk;
  const miring = Math.min(5, lebar / 4);
  return `${bentuk}<path d="M${bulat(kiri - 2)} ${bulat(atas + 17 + miring)} L${bulat(kanan + 2)} ${bulat(atas + 17 - miring)}" stroke="${alas}" stroke-width="${lebar > 12 ? 6 : 4}" fill="none"/>`;
}

/**
 * `tren` = hasil angkaTren (shared/harian.mjs), `target` = target respon dalam menit.
 * Hasilnya { svg, lebar, tinggi, potong }. Tidak memuat nama atau nomor customer, hanya nama toko dan angka.
 */
export function svgTren(tren, { target = 5 } = {}) {
  const n = tren.tanggal.length;
  const baris = [{ nama: "Semua toko", gabungan: true, ...tren.semua }, ...tren.toko];
  const { maks, potong } = skalaTren(baris.flatMap((t) => t.harian.map(menit)).filter((v) => v !== null), target);
  const sesuai = (h) => h.n > 0 && menit(h) <= target;
  const tinggiBatang = (h) => Math.max(3, (Math.min(menit(h), maks) / maks) * (PLOT.bawah - PLOT.atas));

  // Batang besar: semua hari, atau 7 hari terakhir bila rentangnya panjang. Batang kecil hanya untuk rentang panjang, memuat semua hari.
  const panjang = n > MUAT_SEMUA;
  const banyak = panjang ? SEMINGGU : n;
  const x1 = panjang ? 692 : KOLOM.x1;
  const jarak = banyak > 1 ? (KOLOM.x2 - x1) / (banyak - 1) : 90;
  const besar = Array.from({ length: banyak }, (_, k) => ({ i: n - banyak + k, x: banyak > 1 ? x1 + k * jarak : KOLOM.x2 }));
  const lebarBesar = Math.min(46, jarak * 0.56);
  const lebarKecil = (KECIL.x2 - KECIL.x1) / n;
  const pita = Math.max(50, Math.min(jarak - 4, 78)); // latar kolom kemarin
  /** Bulan ditulis di semua tanggal selama muat. Selain itu hanya di tanggal 1 dan kemarin, rentang lengkapnya ada di judul. */
  const sebutTanggal = (i) => {
    const { d, b } = pecah(tren.tanggal[i]);
    return jarak >= 72 || d === "1" || i === n - 1 ? `${d} ${b}` : d;
  };

  const barisY = JUDUL.y + JUDUL.t;
  const akhirBaris = barisY + baris.length * (BARIS.t + BARIS.jarak) - BARIS.jarak;
  const tampak = baris.flatMap((t) => besar.map(({ i }) => t.harian[i]));
  const catatan = [
    `Angka = rata-rata respon hari itu dalam menit, target ${target} mnt.${tampak.some(sesuai) ? " Kotak hijau = sesuai target." : ""}`,
    "Makin pendek batangnya, makin cepat dibalas. Batang biru tua = kemarin.",
    `Chat yang belum dibalas ikut dihitung sampai toko tutup.${tampak.some((h) => !h.n) ? " Tanda - = tidak ada chat customer." : ""}`,
    `Skala batang semua toko sama.${potong ? ` Batang yang terbelah = di atas ${maks} mnt, tingginya dipotong.` : ""}`,
  ];
  const catatanY = akhirBaris + 44;
  const tinggi = catatanY + (catatan.length - 1) * 30 + 36;

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}" role="img" aria-label="Grafik batang rata-rata respon harian per toko, ${esc(rentangPendek(tren.dari, tren.sampai))}">`,
    `<rect width="${LEBAR}" height="${tinggi}" fill="${W.latar}"/>`,
    `<rect width="${LEBAR}" height="${KEPALA}" fill="${W.navy}"/>`,
    teks(TEPI, 58, "WA TRACKING INTI WARNA", { ukuran: 20, tebal: 700, warna: "#ffffff", renggang: 2, pudar: 0.75 }),
    teks(TEPI, 118, "Tren respon harian per toko", { ukuran: 46, tebal: 800, warna: "#ffffff" }),
    teks(TEPI, 163, sebutRentang(tren), { ukuran: 26, tebal: 700, warna: "#ffffff", pudar: 0.95 }),
  ];
  const adaChat = tren.toko.filter((t) => t.akhir.n);
  const ubin = [
    [`Rata-rata ${n} hari`, tren.semua.periode.n ? `${menitRespon(tren.semua.periode.rata)} mnt` : "-"],
    [`Kemarin, ${tglPendek(tren.sampai)}`, tren.semua.akhir.n ? `${menitRespon(tren.semua.akhir.rata)} mnt` : "-"],
    ["Di atas target kemarin", adaChat.length ? `${adaChat.filter((t) => !sesuai(t.akhir)).length} dari ${adaChat.length} toko` : "-"],
  ];
  const lebarUbin = (LEBAR - TEPI * 2 - 32) / 3;
  ubin.forEach(([label, nilai], i) => {
    const ux = TEPI + i * (lebarUbin + 16);
    out.push(
      `<rect x="${bulat(ux)}" y="${UBIN.y}" width="${bulat(lebarUbin)}" height="${UBIN.t}" rx="16" fill="${W.kartu}" stroke="${W.garis}" stroke-width="1.5"/>`,
      teks(ux + 22, UBIN.y + 42, label, { ukuran: 20 }),
      teks(ux + 22, UBIN.y + 92, nilai, { ukuran: 38, tebal: 800, warna: W.tinta }),
    );
  });
  const judul = { ukuran: 19, tebal: 700, renggang: 1 };
  out.push(teks(TEPI + 28, JUDUL.y + 18, panjang ? "TOKO" : `TOKO DAN TOTAL ${n} HARI`, judul));
  if (panjang) out.push(teks(KECIL.x1, JUDUL.y + 18, `SEMUA ${n} HARI`, judul));
  out.push(teks(LEBAR - TEPI, JUDUL.y + 18, panjang ? "7 HARI TERAKHIR (MENIT)" : "RATA-RATA RESPON SETIAP HARI (MENIT)", { ...judul, jangkar: "end" }));

  const ukuran = jarak >= 62 ? 25 : 22;
  baris.forEach((t, k) => {
    const y0 = barisY + k * (BARIS.t + BARIS.jarak);
    const dasar = y0 + PLOT.bawah;
    const alas = t.gabungan ? W.gabungan : W.kartu;
    const alasKemarin = t.gabungan ? "#d3e1f4" : W.kemarin;
    const nama = t.nama.length > MAKS_NAMA ? `${t.nama.slice(0, MAKS_NAMA - 1)}…` : t.nama;
    out.push(
      `<rect x="${TEPI}" y="${y0}" width="${LEBAR - TEPI * 2}" height="${BARIS.t}" rx="16" fill="${alas}" stroke="${W.garis}" stroke-width="1.5"/>`,
      // Garis warna toko di kiri, sama dengan kartu toko di aplikasi.
      `<rect x="${TEPI}" y="${y0 + 14}" width="8" height="${BARIS.t - 28}" rx="4" fill="${/^#[0-9a-f]{6}$/i.test(t.warna) ? t.warna : W.navy}"/>`,
      teks(TEPI + 28, y0 + 55, nama, { ukuran: 28, tebal: 700, warna: W.tinta }),
      teks(TEPI + 28, y0 + 89, t.periode.n ? `rata-rata ${menitRespon(t.periode.rata)} mnt` : "belum ada chat customer", { ukuran: 21, ...(t.periode.n ? { tebal: 700, warna: W.tinta } : {}) }),
      ...(t.jumlah?.semua ? [teks(TEPI + 28, y0 + 119, `${ribuan(t.jumlah.leads)} leads, ${ribuan(t.jumlah.closing)} closing`, { ukuran: 20 })] : []),
      `<rect x="${bulat(KOLOM.x2 - pita / 2)}" y="${y0 + 6}" width="${bulat(pita)}" height="${BARIS.t - 12}" rx="12" fill="${alasKemarin}"/>`,
      `<path d="M${bulat(besar[0].x - lebarBesar / 2 - 8)} ${dasar} H${KOLOM.x2 + Math.round(lebarBesar / 2) + 8}${panjang ? ` M${KECIL.x1} ${dasar} H${KECIL.x2}` : ""}" stroke="${t.gabungan ? "#b7c8e2" : "#cbd5e1"}" stroke-width="2" fill="none"/>`,
    );
    if (panjang) {
      t.harian.forEach((h, i) => {
        if (h.n) out.push(batang(KECIL.x1 + (i + 0.5) * lebarKecil, Math.min(14, lebarKecil - 2), dasar, tinggiBatang(h), i === n - 1 ? W.navy : W.data, menit(h) > maks, alas));
      });
      out.push(teks(KECIL.x1, y0 + PLOT.tanggal, tglPendek(tren.dari), { ukuran: 19 }), teks(KECIL.x2, y0 + PLOT.tanggal, tglPendek(tren.sampai), { ukuran: 19, jangkar: "end" }));
    }
    for (const { i, x } of besar) {
      const h = t.harian[i];
      const akhir = i === n - 1;
      const puncak = h.n ? dasar - tinggiBatang(h) : dasar;
      const isi = h.n ? menitRespon(h.rata) : "-";
      if (h.n) out.push(batang(x, lebarBesar, dasar, dasar - puncak, akhir ? W.navy : W.data, menit(h) > maks, akhir ? alasKemarin : alas));
      if (sesuai(h)) {
        const lebar = isi.length * ukuran * 0.62 + 18;
        out.push(`<rect x="${bulat(x - lebar / 2)}" y="${bulat(puncak - 35)}" width="${bulat(lebar)}" height="31" rx="9" fill="${W.sesuai}"/>`);
      }
      out.push(teks(x, puncak - 11, isi, { ukuran, tebal: akhir ? 800 : 700, warna: h.n ? W.tinta : W.redup, jangkar: "middle" }));
    }
    besar.forEach(({ i, x }) => out.push(teks(x, y0 + PLOT.tanggal, sebutTanggal(i), { ukuran: 19, ...(i === n - 1 ? { tebal: 800, warna: W.tinta } : {}), jangkar: "middle" })));
  });
  catatan.forEach((c, i) => out.push(teks(TEPI, catatanY + i * 30, c, { ukuran: 20 })));
  out.push("</svg>");
  return { svg: out.join(""), lebar: LEBAR, tinggi, potong };
}
