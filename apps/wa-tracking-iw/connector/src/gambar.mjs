// Mengubah gambar SVG (shared/grafik-tren.mjs) menjadi foto JPEG untuk dikirim ke grup WhatsApp.
// Hurufnya sama dengan aplikasi (Plus Jakarta Sans), dibaca dari paket npm, jadi tidak bergantung pada huruf yang terpasang di mesin.
import { createRequire } from "node:module";

const butuh = createRequire(import.meta.url);
const BERAT = ["500Medium", "700Bold", "800ExtraBold"];
const KECIL = 64; // lebar gambar kecil yang tampil sebelum fotonya selesai diunduh di HP
let alat; // dimuat sekali, waktu pertama kali dipakai

async function muat() {
  const [{ Resvg }, jpeg] = await Promise.all([import("@resvg/resvg-js"), import("jpeg-js")]);
  const huruf = BERAT.map((b) => butuh.resolve(`@expo-google-fonts/plus-jakarta-sans/${b}/PlusJakartaSans_${b}.ttf`));
  const gambar = (svg, lebar) => new Resvg(svg, { background: "#ffffff", font: { fontFiles: huruf, loadSystemFonts: false, defaultFontFamily: "Plus Jakarta Sans", sansSerifFamily: "Plus Jakarta Sans" }, ...(lebar ? { fitTo: { mode: "width", value: lebar } } : {}) }).render();
  const keJpeg = (g, mutu) => Buffer.from((jpeg.default || jpeg).encode({ data: g.pixels, width: g.width, height: g.height }, mutu).data);
  return { gambar, keJpeg };
}

/**
 * { jpeg, lebar, tinggi, kecil }: fotonya, ukurannya, dan gambar kecilnya. Melempar galat bila alat gambarnya tidak bisa dimuat di mesin ini;
 * pemanggilnya lalu mengirim teks saja.
 */
export async function buatFoto(svg) {
  alat ||= await muat();
  const besar = alat.gambar(svg);
  return { jpeg: alat.keJpeg(besar, 90), lebar: besar.width, tinggi: besar.height, kecil: alat.keJpeg(alat.gambar(svg, KECIL), 60) };
}
