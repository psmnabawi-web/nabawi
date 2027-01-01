// Gambar tren rata-rata respon harian per toko, dalam SVG. Dipakai penghubung (diubah jadi foto untuk grup) dan web (pratinjau),
// jadi gambar di pratinjau = gambar yang dikirim. Satu baris per toko, semua toko memakai skala yang sama supaya bisa dibandingkan.
// Ukurannya untuk layar HP: lebar 1080, huruf paling kecil 19.
import { durasi, rentangPendek } from "./laporan.mjs";

const LEBAR = 1080;
const TEPI = 40;
const W = { navy: "#04204c", latar: "#f3f5fa", kartu: "#ffffff", garis: "#e2e8f0", tinta: "#0f172a", redup: "#5b6b82", data: "#0071bf" };
const HURUF = "Plus Jakarta Sans, sans-serif";
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const SKALA = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 540, 600, 720, 900, 1080, 1440];
const MAKS_NAMA = 18;

const KEPALA = 196; // pita biru tua di atas
const UBIN = { y: KEPALA + 24, t: 120 };
const JUDUL_KOLOM = 44;
const BARIS = { t: 118, jarak: 10 };
const PLOT = { x1: 412, x2: 800, atas: 22, bawah: 96 };
const KANAN = LEBAR - TEPI - 24;

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const bulat = (n) => Math.round(n * 10) / 10;
const teks = (x, y, isi, { ukuran = 21, tebal = 500, warna = W.redup, jangkar = "", renggang = 0, pudar = 1 } = {}) =>
  `<text x="${bulat(x)}" y="${bulat(y)}" font-family="${HURUF}" font-size="${ukuran}" font-weight="${tebal}" fill="${warna}"${jangkar ? ` text-anchor="${jangkar}"` : ""}${renggang ? ` letter-spacing="${renggang}"` : ""}${pudar < 1 ? ` fill-opacity="${pudar}"` : ""}>${esc(isi)}</text>`;
const tglPendek = (tanggal) => {
  const [, m, d] = tanggal.split("-").map(Number);
  return `${d} ${BULAN[m - 1]}`;
};
const menit = (x) => (x.n ? x.rata / 60 : null);

/**
 * Batas atas skala, dalam menit, untuk semua toko. Satu-dua hari yang sangat lambat tidak boleh membuat toko lain jadi garis datar:
 * bila nilai tertinggi lebih dari dua kali skala yang cukup untuk 97 dari 100 nilai, skalanya berhenti di situ dan yang lebih tinggi digambar terpotong.
 */
export function skalaTren(nilai, target) {
  const naik = (x) => SKALA.find((s) => s >= x) ?? Math.ceil(x / 360) * 360;
  const urut = nilai.filter(Number.isFinite).sort((a, b) => a - b);
  if (!urut.length) return { maks: naik(target * 2), potong: false };
  const tinggi = urut.at(-1);
  const hemat = naik(Math.max(target * 2, urut[Math.min(urut.length - 1, Math.floor(urut.length * 0.97))] * 1.15));
  return tinggi > hemat * 2 ? { maks: hemat, potong: true } : { maks: naik(Math.max(tinggi, target * 2)), potong: false };
}

/** Garis, isian tipis di bawahnya, dan titik hari terakhir untuk satu toko. `y0` = tepi atas barisnya. */
function gambarGaris(harian, y0, maks, x) {
  const atas = y0 + PLOT.atas;
  const bawah = y0 + PLOT.bawah;
  const y = (v) => bawah - (Math.min(v, maks) / maks) * (bawah - atas);
  const titik = harian.map((h, i) => (h.n ? { x: x(i), y: y(h.rata / 60), lewat: h.rata / 60 > maks } : null));
  const out = [];
  // Hari tanpa chat customer memutus garisnya, supaya tidak terbaca sebagai nol.
  for (let i = 0; i < titik.length; i++) {
    if (!titik[i]) continue;
    const ruas = [];
    while (i < titik.length && titik[i]) ruas.push(titik[i++]);
    const jalur = ruas.map((p, k) => `${k ? "L" : "M"}${bulat(p.x)} ${bulat(p.y)}`).join(" ");
    if (ruas.length > 1) {
      out.push(`<path d="${jalur} L${bulat(ruas.at(-1).x)} ${bawah} L${bulat(ruas[0].x)} ${bawah} Z" fill="${W.data}" fill-opacity="0.1"/>`);
      out.push(`<path d="${jalur}" fill="none" stroke="${W.data}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`);
    } else out.push(`<circle cx="${bulat(ruas[0].x)}" cy="${bulat(ruas[0].y)}" r="5" fill="${W.data}"/>`);
  }
  for (const p of titik) if (p?.lewat) out.push(`<path d="M${bulat(p.x - 8)} ${atas - 4} L${bulat(p.x)} ${atas - 17} L${bulat(p.x + 8)} ${atas - 4} Z" fill="${W.data}"/>`);
  const akhir = titik.at(-1);
  if (akhir) out.push(`<circle cx="${bulat(akhir.x)}" cy="${bulat(akhir.y)}" r="9" fill="${W.data}" stroke="${W.kartu}" stroke-width="4"/>`);
  return out.join("");
}

/**
 * `tren` = hasil angkaTren (shared/harian.mjs), `target` = target respon dalam menit.
 * Hasilnya { svg, lebar, tinggi, potong }. Tidak memuat nama atau nomor customer, hanya nama toko dan angka.
 */
export function svgTren(tren, { target = 5 } = {}) {
  const n = tren.tanggal.length;
  const { maks, potong } = skalaTren(tren.toko.flatMap((t) => t.harian.map(menit)).filter((v) => v !== null), target);
  const x = (i) => (n > 1 ? PLOT.x1 + (i * (PLOT.x2 - PLOT.x1)) / (n - 1) : (PLOT.x1 + PLOT.x2) / 2);
  const barisY = UBIN.y + UBIN.t + 24 + JUDUL_KOLOM;
  const akhirBaris = barisY + tren.toko.length * (BARIS.t + BARIS.jarak) - BARIS.jarak;
  const catatan = [
    `Garis putus = target ${target} mnt. Titik di ujung garis = kemarin. Skala semua toko sama.`,
    "Chat yang belum dibalas ikut dihitung sampai toko tutup. Hari tanpa chat tidak digambar.",
    ...(potong ? [`Segitiga = di atas ${maks} mnt, digambar terpotong supaya toko lain tetap terbaca.`] : []),
  ];
  const catatanY = akhirBaris + 34 + 44;
  const tinggi = catatanY + (catatan.length - 1) * 30 + 36;
  const lebarUbin = (LEBAR - TEPI * 2 - 32) / 3;
  const adaChat = tren.toko.filter((t) => t.akhir.n);
  const lambat = adaChat.filter((t) => t.akhir.rata > target * 60).length;
  const ubin = [
    ["Semua toko kemarin", tren.semua.akhir.n ? durasi(tren.semua.akhir.rata) : "-"],
    ["Rata-rata periode ini", tren.semua.periode.n ? durasi(tren.semua.periode.rata) : "-"],
    ["Di atas target kemarin", adaChat.length ? `${lambat} dari ${adaChat.length} toko` : "-"],
  ];
  // Tanggal di bawah grafik: awal, akhir, dan beberapa di antaranya selama tulisannya tidak saling menimpa.
  const langkah = Math.max(1, Math.ceil(n / 5));
  const tanda = [0];
  for (let i = langkah; i < n - 1; i += langkah) if (x(i) >= x(tanda.at(-1)) + (tanda.length === 1 ? 100 : 78) && x(i) <= PLOT.x2 - 100) tanda.push(i);
  if (n > 1) tanda.push(n - 1);

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}" role="img" aria-label="Tren rata-rata respon harian per toko, ${esc(rentangPendek(tren.dari, tren.sampai))}">`,
    `<rect width="${LEBAR}" height="${tinggi}" fill="${W.latar}"/>`,
    `<rect width="${LEBAR}" height="${KEPALA}" fill="${W.navy}"/>`,
    teks(TEPI, 58, "WA TRACKING INTI WARNA", { ukuran: 20, tebal: 700, warna: "#ffffff", renggang: 2, pudar: 0.75 }),
    teks(TEPI, 118, "Tren rata-rata respon per toko", { ukuran: 46, tebal: 800, warna: "#ffffff" }),
    teks(TEPI, 162, `${rentangPendek(tren.dari, tren.sampai)}, ${tren.sejakPakai ? "sejak aplikasi dipakai" : "bulan berjalan"} · rata-rata per hari`, { ukuran: 24, warna: "#ffffff", pudar: 0.9 }),
  ];
  ubin.forEach(([label, nilai], i) => {
    const ux = TEPI + i * (lebarUbin + 16);
    out.push(
      `<rect x="${bulat(ux)}" y="${UBIN.y}" width="${bulat(lebarUbin)}" height="${UBIN.t}" rx="16" fill="${W.kartu}" stroke="${W.garis}" stroke-width="1.5"/>`,
      teks(ux + 22, UBIN.y + 42, label, { ukuran: 20 }),
      teks(ux + 22, UBIN.y + 92, nilai, { ukuran: 38, tebal: 800, warna: W.tinta }),
    );
  });
  const kolomY = barisY - 16;
  out.push(
    teks(TEPI + 28, kolomY, "TOKO DAN RATA-RATA", { ukuran: 19, tebal: 700, renggang: 1 }),
    teks(PLOT.x1, kolomY, "TREN HARIAN (MENIT)", { ukuran: 19, tebal: 700, renggang: 1 }),
    teks(KANAN, kolomY, `KEMARIN, ${tglPendek(tren.sampai).toUpperCase()}`, { ukuran: 19, tebal: 700, renggang: 1, jangkar: "end" }),
  );
  tren.toko.forEach((t, i) => {
    const y0 = barisY + i * (BARIS.t + BARIS.jarak);
    const atas = y0 + PLOT.atas;
    const bawah = y0 + PLOT.bawah;
    const nama = t.nama.length > MAKS_NAMA ? `${t.nama.slice(0, MAKS_NAMA - 1)}…` : t.nama;
    out.push(
      `<rect x="${TEPI}" y="${y0}" width="${LEBAR - TEPI * 2}" height="${BARIS.t}" rx="16" fill="${W.kartu}" stroke="${W.garis}" stroke-width="1.5"/>`,
      // Garis warna toko di kiri, sama dengan kartu toko di aplikasi.
      `<rect x="${TEPI}" y="${y0 + 14}" width="8" height="${BARIS.t - 28}" rx="4" fill="${/^#[0-9a-f]{6}$/i.test(t.warna) ? t.warna : W.navy}"/>`,
      teks(TEPI + 28, y0 + 52, nama, { ukuran: 28, tebal: 700, warna: W.tinta }),
      teks(TEPI + 28, y0 + 86, t.periode.n ? `rata-rata ${durasi(t.periode.rata)}` : "belum ada chat customer", { ukuran: 21 }),
      `<path d="M${PLOT.x1} ${atas} H${PLOT.x2} M${PLOT.x1} ${bawah} H${PLOT.x2}" stroke="${W.garis}" stroke-width="1.5" fill="none"/>`,
      teks(PLOT.x1 - 12, atas + 7, String(maks), { ukuran: 19, jangkar: "end" }),
      teks(PLOT.x1 - 12, bawah + 7, "0", { ukuran: 19, jangkar: "end" }),
    );
    if (target <= maks) {
      const ty = bulat(bawah - (target / maks) * (bawah - atas));
      out.push(`<path d="M${PLOT.x1} ${ty} H${PLOT.x2}" stroke="${W.redup}" stroke-width="3" stroke-dasharray="12 9" fill="none"/>`);
    }
    out.push(gambarGaris(t.harian, y0, maks, x), teks(KANAN, y0 + 70, t.akhir.n ? durasi(t.akhir.rata) : "-", { ukuran: 32, tebal: 800, warna: W.tinta, jangkar: "end" }));
  });
  tanda.forEach((i, k) => out.push(teks(x(i), akhirBaris + 34, tglPendek(tren.tanggal[i]), { ukuran: 19, jangkar: n === 1 ? "middle" : k === 0 ? "start" : k === tanda.length - 1 ? "end" : "middle" })));
  catatan.forEach((c, i) => out.push(teks(TEPI, catatanY + i * 30, c, { ukuran: 20 })));
  out.push("</svg>");
  return { svg: out.join(""), lebar: LEBAR, tinggi, potong };
}
