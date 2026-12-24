import { defineConfig } from "vite";

// Dua hasil build dari kode yang sama:
//   npm run build         -> dist/         aplikasi asli (login + Firestore), butuh konfigurasi.json dari Firebase
//   npm run build:contoh  -> dist-contoh/  versi coba dengan data contoh di browser, tanpa server
export default defineConfig(({ mode }) => ({
  base: "./",
  define: { __CONTOH__: JSON.stringify(mode === "contoh") },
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
