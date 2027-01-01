// Gambar tren rata-rata respon harian per toko, dalam SVG. Dipakai penghubung (diubah jadi foto untuk grup) dan web (pratinjau),
// jadi gambar di pratinjau = gambar yang dikirim. Satu baris per toko, didahului baris semua toko. Semua baris memakai skala yang sama
// supaya bisa dibandingkan, dan angka setiap tanggal ditulis di bawah garisnya supaya tidak perlu ditebak dari gambar.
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
const JUDUL = { y: UBIN.y + UBIN.t + 24, t: 104 }; // judul kolom dan tanggalnya
const BARIS = { t: 124, jarak: 8 };
const KOLOM = { x1: 392, x2: 996 }; // tengah kolom pertama dan terakhir
const MUAT_SEMUA = 14; // sampai sekian hari, angka setiap tanggal muat di bawah garisnya
const SEMINGGU = 7; // lebih dari itu: garis tetap memuat semua hari, angka ditulis untuk 7 hari terakhir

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
 * Batas atas skala, dalam menit, untuk semua toko. Beberapa hari yang sangat lambat tidak boleh membuat toko lain jadi garis datar:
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

/**
 * Letak garis dan angka untuk `n` hari. Hasilnya { x(i), kiri, kanan, plot: { atas, bawah }, angka: [{ i, x }], angkaY, jarak, semua }.
 * semua = angka setiap tanggal muat di bawah garisnya. Selain itu garisnya di kiri, dan angka 7 hari terakhir di kanan.
 */
function tata(n) {
  const sebar = (x1, x2, banyak) => (i) => (banyak > 1 ? x1 + (i * (x2 - x1)) / (banyak - 1) : x2);
  if (n <= MUAT_SEMUA) {
    const x = sebar(KOLOM.x1, KOLOM.x2, n);
    return { x, kiri: KOLOM.x1, kanan: KOLOM.x2, plot: { atas: 27, bawah: 74 }, angka: Array.from({ length: n }, (_, i) => ({ i, x: x(i) })), angkaY: 109, jarak: n > 1 ? x(1) - x(0) : 90, semua: true };
  }
  const batas = 636;
  const kolom = sebar(690, KOLOM.x2, SEMINGGU);
  return { x: sebar(KOLOM.x1 - 24, batas, n), kiri: KOLOM.x1 - 24, kanan: batas, plot: { atas: 27, bawah: 100 }, angka: Array.from({ length: SEMINGGU }, (_, k) => ({ i: n - SEMINGGU + k, x: kolom(k) })), angkaY: 71, jarak: kolom(1) - kolom(0), semua: false };
}

/** Garis, isian tipis di bawahnya, dan titik setiap hari untuk satu baris. `y0` = tepi atas barisnya. */
function gambarGaris(harian, y0, maks, { x, plot, semua }, alas) {
  const atas = y0 + plot.atas;
  const bawah = y0 + plot.bawah;
  const titik = harian.map((h, i) => {
    const v = menit(h);
    return v === null ? null : { x: x(i), y: bawah - (Math.min(v, maks) / maks) * (bawah - atas), lewat: v > maks };
  });
  const out = [];
  // Hari tanpa chat customer memutus garisnya, supaya tidak terbaca sebagai nol.
  for (let i = 0; i < titik.length; i++) {
    if (!titik[i]) continue;
    const ruas = [];
    while (i < titik.length && titik[i]) ruas.push(titik[i++]);
    const jalur = ruas.map((p, k) => `${k ? "L" : "M"}${bulat(p.x)} ${bulat(p.y)}`).join(" ");
    if (ruas.length > 1) {
      out.push(`<path d="${jalur} L${bulat(ruas.at(-1).x)} ${bawah} L${bulat(ruas[0].x)} ${bawah} Z" fill="${W.data}" fill-opacity="0.1"/>`);
      out.push(`<path d="${jalur}" fill="none" stroke="${W.data}" stroke-width="${semua ? 5 : 4}" stroke-linejoin="round" stroke-linecap="round"/>`);
    } else if (!semua) out.push(`<circle cx="${bulat(ruas[0].x)}" cy="${bulat(ruas[0].y)}" r="5" fill="${W.data}"/>`);
  }
  for (const p of titik) if (p?.lewat) out.push(`<path d="M${bulat(p.x - 9)} ${atas - 12} L${bulat(p.x)} ${atas - 23} L${bulat(p.x + 9)} ${atas - 12} Z" fill="${W.data}"/>`);
  titik.forEach((p, i) => {
    const akhir = i === titik.length - 1;
    if (p && (semua || akhir)) out.push(`<circle cx="${bulat(p.x)}" cy="${bulat(p.y)}" r="${akhir ? 9 : 7}" fill="${W.data}" stroke="${alas}" stroke-width="3"/>`);
  });
  return out.join("");
}

/**
 * `tren` = hasil angkaTren (shared/harian.mjs), `target` = target respon dalam menit.
 * Hasilnya { svg, lebar, tinggi, potong }. Tidak memuat nama atau nomor customer, hanya nama toko dan angka.
 */
export function svgTren(tren, { target = 5 } = {}) {
  const n = tren.tanggal.length;
  const baris = [{ nama: "Semua toko", gabungan: true, ...tren.semua }, ...tren.toko];
  const { maks, potong } = skalaTren(baris.flatMap((t) => t.harian.map(menit)).filter((v) => v !== null), target);
  const letak = tata(n);
  const { angka, angkaY, jarak, plot, semua } = letak;
  const sesuai = (h) => h.n > 0 && menit(h) <= target;
  const adaSesuai = baris.some((t) => angka.some(({ i }) => sesuai(t.harian[i])));
  const barisY = JUDUL.y + JUDUL.t;
  const akhirBaris = barisY + baris.length * (BARIS.t + BARIS.jarak) - BARIS.jarak;
  const catatan = [
    `Angka = rata-rata respon hari itu dalam menit, target ${target} mnt.${adaSesuai ? " Kotak hijau = sesuai target." : ""}`,
    "Chat yang belum dibalas ikut dihitung sampai toko tutup. Tanda - = tidak ada chat customer.",
    ...(semua ? [] : [`Garis memuat ${n} hari, angkanya ditulis untuk ${SEMINGGU} hari terakhir.`]),
    ...(potong ? [`Skala garis semua toko sama. Segitiga = di atas ${maks} mnt, garisnya dipotong di situ.`] : []),
  ];
  const catatanY = akhirBaris + 72 + 42;
  const tinggi = catatanY + (catatan.length - 1) * 30 + 36;

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}" role="img" aria-label="Tren rata-rata respon harian per toko, ${esc(rentangPendek(tren.dari, tren.sampai))}">`,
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

  /** Tanggal di atas (dan diulang di bawah) setiap kolom angka. Kemarin diberi kotak biru tua. */
  const lebarKolom = Math.min(jarak - 6, 76);
  const tanggalKolom = (y) => {
    for (const { i, x } of angka) {
      const { d, b } = pecah(tren.tanggal[i]);
      const akhir = i === n - 1;
      if (akhir) out.push(`<rect x="${bulat(x - Math.max(lebarKolom, 48) / 2)}" y="${y}" width="${bulat(Math.max(lebarKolom, 48))}" height="58" rx="12" fill="${W.navy}"/>`);
      out.push(teks(x, y + 27, d, { ukuran: 25, tebal: 800, warna: akhir ? "#ffffff" : W.tinta, jangkar: "middle" }), teks(x, y + 48, b, { ukuran: 19, warna: akhir ? "#ffffff" : W.redup, jangkar: "middle" }));
    }
    if (!semua) out.push(teks(letak.kiri, y + 48, tglPendek(tren.dari), { ukuran: 19 }), teks(letak.kanan, y + 48, tglPendek(tren.sampai), { ukuran: 19, jangkar: "end" }));
  };
  out.push(
    teks(TEPI + 28, JUDUL.y + 18, `TOKO DAN TOTAL ${n} HARI`, { ukuran: 19, tebal: 700, renggang: 1 }),
    teks(LEBAR - TEPI, JUDUL.y + 18, "RATA-RATA RESPON SETIAP HARI (MENIT)", { ukuran: 19, tebal: 700, renggang: 1, jangkar: "end" }),
  );
  tanggalKolom(JUDUL.y + 36);

  baris.forEach((t, k) => {
    const y0 = barisY + k * (BARIS.t + BARIS.jarak);
    const atas = y0 + plot.atas;
    const bawah = y0 + plot.bawah;
    const alas = t.gabungan ? W.gabungan : W.kartu;
    const nama = t.nama.length > MAKS_NAMA ? `${t.nama.slice(0, MAKS_NAMA - 1)}…` : t.nama;
    out.push(
      `<rect x="${TEPI}" y="${y0}" width="${LEBAR - TEPI * 2}" height="${BARIS.t}" rx="16" fill="${alas}" stroke="${W.garis}" stroke-width="1.5"/>`,
      // Garis warna toko di kiri, sama dengan kartu toko di aplikasi.
      `<rect x="${TEPI}" y="${y0 + 14}" width="8" height="${BARIS.t - 28}" rx="4" fill="${/^#[0-9a-f]{6}$/i.test(t.warna) ? t.warna : W.navy}"/>`,
      teks(TEPI + 28, y0 + 42, nama, { ukuran: 28, tebal: 700, warna: W.tinta }),
      teks(TEPI + 28, y0 + 74, t.periode.n ? `rata-rata ${menitRespon(t.periode.rata)} mnt` : "belum ada chat customer", { ukuran: 21, ...(t.periode.n ? { tebal: 700, warna: W.tinta } : {}) }),
      ...(t.jumlah?.semua ? [teks(TEPI + 28, y0 + 103, `${ribuan(t.jumlah.leads)} leads, ${ribuan(t.jumlah.closing)} closing`, { ukuran: 20 })] : []),
      // Kolom kemarin diberi latar, garis tegak tipis menuntun mata dari titik ke angkanya.
      `<rect x="${bulat(KOLOM.x2 - Math.max(lebarKolom, 48) / 2)}" y="${y0 + 8}" width="${bulat(Math.max(lebarKolom, 48))}" height="${BARIS.t - 16}" rx="12" fill="${t.gabungan ? "#d3e1f4" : W.kemarin}"/>`,
      `<path d="${semua ? angka.map(({ x }) => `M${bulat(x)} ${atas} V${bawah}`).join(" ") : `M${letak.kiri} ${atas} H${letak.kanan}`} M${letak.kiri} ${bawah} H${letak.kanan}" stroke="${t.gabungan ? "#c9d6ea" : W.garis}" stroke-width="1.5" fill="none"/>`,
      gambarGaris(t.harian, y0, maks, letak, alas),
    );
    const ukuran = jarak >= 62 ? 25 : 22;
    for (const { i, x } of angka) {
      const h = t.harian[i];
      const akhir = i === n - 1;
      const isi = h.n ? menitRespon(h.rata) : "-";
      const lebar = isi.length * ukuran * 0.62 + 18;
      if (sesuai(h)) out.push(`<rect x="${bulat(x - lebar / 2)}" y="${y0 + angkaY - 24}" width="${bulat(lebar)}" height="32" rx="9" fill="${W.sesuai}"/>`);
      out.push(teks(x, y0 + angkaY, isi, { ukuran, tebal: akhir ? 800 : 600, warna: h.n ? W.tinta : W.redup, jangkar: "middle" }));
    }
  });
  tanggalKolom(akhirBaris + 10);
  catatan.forEach((c, i) => out.push(teks(TEPI, catatanY + i * 30, c, { ukuran: 20 })));
  out.push("</svg>");
  return { svg: out.join(""), lebar: LEBAR, tinggi, potong };
}
