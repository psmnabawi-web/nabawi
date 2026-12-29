import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// Versi aplikasi web ada di package.json folder ini. Penghubung punya versinya sendiri di connector/package.json,
// jadi rilis yang hanya mengubah tampilan tidak menyalakan ulang penghubung.
const VERSI = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

// Dua hasil build dari kode yang sama:
//   npm run build         -> dist/         aplikasi asli (login + Firestore), butuh konfigurasi.json dari Firebase
//   npm run build:contoh  -> dist-contoh/  versi coba dengan data contoh di browser, tanpa server
export default defineConfig(({ mode }) => ({
  base: "./",
  define: { __CONTOH__: JSON.stringify(mode === "contoh"), __VERSI__: JSON.stringify(VERSI) },
  server: { fs: { allow: [".."] } },
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    modulePreload: { polyfill: false },
    // Huruf ikut di dalam CSS supaya tampil juga di pratinjau yang membatasi alamat file huruf.
    assetsInlineLimit: (file) => file.endsWith(".woff2"),
  },
}));
