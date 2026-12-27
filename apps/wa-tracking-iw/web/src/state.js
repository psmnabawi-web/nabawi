// Keadaan aplikasi yang dipakai semua halaman: pengguna, toko, setelan, konteks toko, dan warna aksen.
import { SETELAN_AWAL } from "../../shared/defaults.mjs";
import { hariIni, kenaliSemua, tambahHari } from "../../shared/engine.mjs";
import { kelasToko, teksDiAtas } from "./ui.js";

export const st = {
  data: null, // adaptor data: contoh atau firebase
  user: null,
  toko: [],
  setelan: structuredClone(SETELAN_AWAL),
  internal: { isi: {}, customer: {}, tokoIw: {}, pengirim: [], grup: {}, multi: {}, sering: {} }, // daftar nomor internal, kuncinya nomor
  konteks: "ALL", // "ALL" | "AREA:<nama>" | kode toko
  sesi: [], // sesi 7 hari terakhir, selalu diperbarui dan sudah dikenali jenisnya
  sesiSiap: false,
  dariLive: "",
  perangkat: {},
  penghubung: null,
  laporan: null, // pengaturan laporan otomatis ke grup, hanya dibaca admin
  online: typeof navigator === "undefined" ? true : navigator.onLine !== false,
};

const pendengar = new Set();
export const dengar = (fn) => {
  pendengar.add(fn);
  return () => pendengar.delete(fn);
};
export const kabari = (apa) => {
  for (const fn of [...pendengar]) fn(apa);
};

export const sekarang = () => (st.data ? st.data.sekarang() : Date.now());
export const tanggalIni = () => hariIni(sekarang());

/* ---------- hak akses ---------- */
const HAK = {
  tandai: ["admin", "manager", "leader", "staff"],
  review: ["admin", "manager", "leader"],
  kenali: ["admin", "manager", "leader"], // memastikan sebuah nomor customer atau internal
  dashboard: ["admin", "manager", "leader"],
  tautkan: ["admin", "leader"],
  audit: ["admin", "manager", "leader"],
  atur: ["admin"],
  nomorPenuh: ["admin", "manager", "leader"],
};
export const boleh = (aksi, user = st.user) => !!user && (HAK[aksi] || []).includes(user.peran);
/** Akun yang dipakai bersama oleh semua toko. Tidak punya satu pun hak di atas, halamannya hanya halaman/tautkan.js. */
export const akunToko = (user = st.user) => user?.peran === "penaut";

/* ---------- toko dan konteks ---------- */
const urutkan = (a, b) => (a.urut || 99) - (b.urut || 99) || a.nama.localeCompare(b.nama);
/** Toko aktif yang boleh dilihat pengguna. */
export function tokoKu(user = st.user) {
  if (!user) return [];
  // Akun toko tidak terikat ke satu toko: yang tampil hanya nama tokonya, untuk dipilih waktu menautkan.
  return st.toko.filter((t) => t.aktif !== false && (user.toko === "ALL" || akunToko(user) || (user.toko || []).includes(t.kode))).sort(urutkan);
}
export function tokoKonteks() {
  const semua = tokoKu();
  if (st.konteks === "ALL") return semua;
  if (st.konteks.startsWith("AREA:")) return semua.filter((t) => t.area === st.konteks.slice(5));
  return semua.filter((t) => t.kode === st.konteks);
}
export const cariToko = (kode) => st.toko.find((t) => t.kode === kode);
export const namaToko = (kode) => {
  const t = cariToko(kode);
  return t ? t.pendek || t.nama : kode;
};
export const daftarArea = (toko = tokoKu()) => [...new Set(toko.map((t) => t.area).filter(Boolean))].sort();
export function judulKonteks() {
  const daftar = tokoKonteks();
  if (daftar.length === 1) return daftar[0].nama;
  if (st.konteks.startsWith("AREA:")) return `${st.konteks.slice(5)} (${daftar.length} toko)`;
  return `Semua toko (${daftar.length})`;
}
/** Kembalikan konteks ke yang sah bila toko dihapus, dinonaktifkan, atau peran berubah. */
export function rapikanKonteks() {
  const semua = tokoKu();
  if (semua.length === 1) st.konteks = semua[0].kode;
  else if (st.konteks !== "ALL" && !tokoKonteks().length) st.konteks = "ALL";
}
export function gantiKonteks(nilai) {
  st.konteks = nilai;
  rapikanKonteks();
  simpanLokal("konteks", st.konteks);
  pasangWarna();
  kabari("konteks");
}

/* ---------- customer atau internal ---------- */
/** Pasang jenis ke setiap sesi memakai daftar nomor dan pengaturan terbaru. Tidak disimpan di database,
 *  jadi begitu sebuah nomor ditandai, semua chat lamanya ikut pindah kelompok. */
export const kenali = (sesi) => kenaliSemua(sesi, { ...st.internal, namaToko: Object.fromEntries(st.toko.map((t) => [t.kode, t.nama])) }, st.setelan);

/* ---------- sesi yang selalu diperbarui ---------- */
export const HARI_LIVE = 7;
export const awalLive = () => tambahHari(tanggalIni(), -(HARI_LIVE - 1));
/** Selesai begitu data 7 hari terakhir sudah masuk, supaya halaman tidak menghitung dari data yang belum lengkap. */
export const sesiSiap = () =>
  st.sesiSiap
    ? Promise.resolve()
    : new Promise((lanjut) => {
        const lepas = dengar(() => {
          if (!st.sesiSiap) return;
          lepas();
          lanjut();
        });
      });
export function sesiKonteks() {
  const kode = new Set(tokoKonteks().map((t) => t.kode));
  return st.sesi.filter((s) => kode.has(s.toko));
}

/* ---------- warna ---------- */
const WARNA_IW = { terang: "#0071BF", gelap: "#3E97DD" };
const LATAR = { terang: "#FFFFFF", gelap: "#0B1D3B" };
const PUTIH_HANGAT = "#F6F2E8";
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const lum = (h) => {
  const c = rgb(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const kontras = (a, b) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** Gelapkan atau terangkan warna sedikit demi sedikit sampai kontrasnya cukup di atas latar. */
export function sesuaikan(warna, latar, minimal) {
  const arah = lum(latar) > 0.4 ? 0 : 255;
  let c = rgb(warna);
  for (let i = 0; i < 40 && kontras(hex(c), latar) < minimal; i++) c = c.map((v) => v + (arah - v) * 0.08);
  return hex(c).toUpperCase();
}
export const gelap = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
};
/** Warna toko yang tampil di layar. Di tampilan gelap, warna tua diterangkan sedikit. Navy tidak terlihat sama sekali,
 *  jadi ditukar ke putih hangat, pasangannya di Brand Guideline. */
export function warnaTampil(warna) {
  if (!gelap()) return warna;
  return kontras(warna, LATAR.gelap) < 1.3 ? PUTIH_HANGAT : sesuaikan(warna, LATAR.gelap, 2.6);
}
/** Satu kelas CSS untuk setiap toko: .tk-KODE. Dipakai pita, kartu, dan titik warna di semua halaman. */
function pasangKelasToko() {
  let gaya = document.getElementById("warna-toko");
  if (!gaya) {
    gaya = document.createElement("style");
    gaya.id = "warna-toko";
    document.head.appendChild(gaya);
  }
  gaya.textContent = st.toko
    .filter((t) => /^#[0-9A-Fa-f]{6}$/.test(t.warna))
    .map((t) => {
      const w = warnaTampil(t.warna);
      return `.${kelasToko(t)}{--toko:${w};--toko-teks:${teksDiAtas(w)}}`;
    })
    .join("");
}
/** Warna aplikasi mengikuti toko yang dibuka. Lebih dari satu toko = biru Inti Warna. */
export function pasangWarna() {
  pasangKelasToko();
  const root = document.documentElement;
  const malam = gelap();
  const latar = malam ? LATAR.gelap : LATAR.terang;
  const daftar = tokoKonteks();
  const dasar = daftar.length === 1 ? warnaTampil(daftar[0].warna) : malam ? WARNA_IW.gelap : WARNA_IW.terang;
  const isi = dasar;
  root.style.setProperty("--aksen", isi);
  root.style.setProperty("--aksen-atas", teksDiAtas(isi));
  root.style.setProperty("--aksen-teks", sesuaikan(dasar, latar, 4.8));
  root.style.setProperty("--aksen-garis", sesuaikan(dasar, latar, 3));
  root.style.setProperty("--aksen-lembut", `rgba(${rgb(isi).join(",")},${malam ? 0.2 : 0.12})`);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = daftar.length === 1 ? daftar[0].warna : "#04204C";
}

/* ---------- ingatan di perangkat ini (kenyamanan saja, bukan data) ---------- */
export function simpanLokal(k, v) {
  try {
    localStorage.setItem(`wa-iw:${k}`, JSON.stringify(v));
  } catch {
    /* penyimpanan perangkat dimatikan */
  }
}
export function bacaLokal(k, awal = null) {
  try {
    const v = localStorage.getItem(`wa-iw:${k}`);
    return v === null ? awal : JSON.parse(v);
  } catch {
    return awal;
  }
}
