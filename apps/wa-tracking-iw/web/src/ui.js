// Alat bantu tampilan: format angka, dialog, pesan singkat, unduh file.
import { ikon } from "./ikon.js";
import { durasi } from "../../shared/laporan.mjs";
import { wib, tambahHari, hariIni } from "../../shared/engine.mjs";

export { ikon, durasi };

export function esc(v) {
  return v === null || v === undefined
    ? ""
    : String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
export const $ = (sel, akar = document) => akar.querySelector(sel);
export const $$ = (sel, akar = document) => [...akar.querySelectorAll(sel)];

/* ---------- format ---------- */
const nf0 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
export const angka = (n) => (Number.isFinite(n) ? nf0.format(n) : "-");
export const rupiah = (n) => (Number.isFinite(n) ? `Rp\u00a0${nf0.format(Math.round(n))}` : "-");
export const persen = (x, d = 0) =>
  x === null || x === undefined || !Number.isFinite(x) ? "-" : `${(x * 100).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
export function tgl(t) {
  if (!t) return "-";
  const [y, m, d] = t.split("-").map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}
export function tglPendek(t) {
  if (!t) return "-";
  const [, m, d] = t.split("-").map(Number);
  return `${d} ${BULAN[m - 1]}`;
}
const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI_PANJANG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
/** "Selasa, 29 Desember 2026" dari "2026-12-29". */
export function tglPanjang(t) {
  if (!t) return "-";
  const [y, m, d] = t.split("-").map(Number);
  return `${HARI_PANJANG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${BULAN_PANJANG[m - 1]} ${y}`;
}
export function namaHari(t) {
  const [y, m, d] = t.split("-").map(Number);
  return HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
export const jamTitik = (ms) => wib(ms).hhmm.replace(":", ".");
/** "10.15" bila hari ini, "Kemarin 10.15", atau "21 Des 10.15". */
export function kapan(ms, now = Date.now()) {
  if (!Number.isFinite(ms)) return "-";
  const w = wib(ms);
  const h = hariIni(now);
  const j = w.hhmm.replace(":", ".");
  if (w.tanggal === h) return j;
  if (w.tanggal === tambahHari(h, -1)) return `Kemarin ${j}`;
  return `${tglPendek(w.tanggal)} ${j}`;
}
/** Untuk di tengah kalimat: "sejak kemarin 10.15". */
export const kapanKalimat = (ms, now) => kapan(ms, now).replace("Kemarin", "kemarin");
export const lamanya = (ms) => durasi(Math.max(0, ms / 1000));
/** Huruf depan kata pertama dan terakhir. Tanda baca diabaikan. */
export const inisial = (nama) => {
  const k = String(nama || "").replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/);
  return ((k[0] || "?")[0] + (k.length > 1 ? k[k.length - 1][0] : "")).toUpperCase();
};

/* ---------- warna toko ---------- */
function terang(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const kontras = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** Warna tulisan yang terbaca di atas warna toko: putih atau navy, mana yang kontrasnya lebih tinggi. */
export function teksDiAtas(hex) {
  const l = terang(hex);
  return kontras(l, 1) >= kontras(l, terang("#04204C")) ? "#FFFFFF" : "#04204C";
}
/** Warna toko untuk elemen yang belum punya toko tersimpan, misalnya contoh kartu di form Tambah toko. */
export const gayaToko = (t) => `--toko:${esc(t.warna)};--toko-teks:${teksDiAtas(t.warna)}`;
/** Kelas warna toko. Isinya ditulis pasangWarna() di state.js, jadi ikut berganti saat tampilan terang atau gelap. */
export const kelasToko = (t) => (t ? `tk-${String(t.kode).replace(/[^A-Za-z0-9]/g, "")}` : "");
export const titik = (t) => (t ? `<i class="titik ${kelasToko(t)}"></i>` : "");

/* ---------- pesan singkat ---------- */
export function toast(pesan, jenis = "info", ms = 3600) {
  const akar = document.getElementById("akar-toast");
  const el = document.createElement("div");
  el.className = `toast toast-${jenis}`;
  el.innerHTML = `${ikon(jenis === "ok" ? "centangBulat" : jenis === "info" ? "info" : "peringatan", 20)}<span></span>`;
  el.lastElementChild.textContent = pesan;
  akar.appendChild(el);
  requestAnimationFrame(() => el.classList.add("tampil"));
  setTimeout(() => {
    el.classList.remove("tampil");
    setTimeout(() => el.remove(), 250);
  }, ms);
}

/* ---------- dialog ---------- */
let nomorDialog = 0;
/** Dialog di tengah, atau panel samping (samping: true). Isi berupa HTML atau elemen. */
export function dialog({ judul, isi, lebar = "", samping = false, kepala = "", saatTutup } = {}) {
  const akar = document.getElementById("akar-modal");
  const sebelum = document.activeElement;
  const id = `dlg-${++nomorDialog}`;
  const el = document.createElement("div");
  el.className = `latar ${samping ? "latar-samping" : ""}`;
  el.innerHTML = `<div class="dialog ${samping ? "samping" : ""} ${lebar}" role="dialog" aria-modal="true" aria-labelledby="${id}">
    <div class="dialog-kepala">${kepala || `<h2 id="${id}">${esc(judul)}</h2>`}<button class="tbl-ikon" data-tutup aria-label="Tutup">${ikon("x", 22)}</button></div>
    <div class="dialog-isi"></div></div>`;
  const badan = el.querySelector(".dialog-isi");
  if (typeof isi === "string") badan.innerHTML = isi;
  else if (isi) badan.appendChild(isi);
  let sudah = false;
  const tutup = () => {
    if (sudah) return;
    sudah = true;
    document.removeEventListener("keydown", tombol);
    el.remove();
    if (!akar.children.length) document.body.classList.remove("ada-dialog");
    if (sebelum && document.contains(sebelum)) sebelum.focus();
    saatTutup && saatTutup();
  };
  const tombol = (e) => {
    if (akar.lastElementChild !== el) return;
    if (e.key === "Escape") tutup();
    if (e.key === "Tab") {
      const f = $$("a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])", el).filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const awal = f[0], akhir = f[f.length - 1];
      if (e.shiftKey && document.activeElement === awal) { e.preventDefault(); akhir.focus(); }
      else if (!e.shiftKey && document.activeElement === akhir) { e.preventDefault(); awal.focus(); }
    }
  };
  el.addEventListener("mousedown", (e) => { if (e.target === el) tutup(); });
  el.addEventListener("click", (e) => { if (e.target.closest("[data-tutup]")) tutup(); });
  document.addEventListener("keydown", tombol);
  akar.appendChild(el);
  document.body.classList.add("ada-dialog");
  const fokus = el.querySelector("[autofocus]") || el.querySelector("[data-tutup]");
  fokus && fokus.focus({ preventScroll: true });
  return { el, isi: badan, tutup };
}

export function tanya(pesan, { judul = "Konfirmasi", ya = "Ya, lanjutkan", bahaya = false, alasan = "" } = {}) {
  return new Promise((selesai) => {
    let jawab = null;
    const d = dialog({
      judul,
      isi: `<p class="tanya">${esc(pesan)}</p>
        ${alasan ? `<label class="isian"><span>${esc(alasan)}</span><input class="inp" id="tanya-alasan" maxlength="200"></label><div class="salah" role="alert"></div>` : ""}
        <div class="aksi"><button class="btn btn-garis" data-tutup>Batal</button><button class="btn ${bahaya ? "btn-bahaya" : "btn-utama"}" data-ya>${esc(ya)}</button></div>`,
      saatTutup: () => selesai(jawab),
    });
    $("[data-ya]", d.isi).onclick = () => {
      if (alasan) {
        const v = $("#tanya-alasan", d.isi).value.trim();
        if (!v) { $(".salah", d.isi).textContent = "Wajib diisi."; return; }
        jawab = v;
      } else jawab = true;
      d.tutup();
    };
  });
}

/* ---------- lain-lain ---------- */
export function tunda(fn, ms = 220) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
export async function salin(teks) {
  try {
    await navigator.clipboard.writeText(teks);
    toast("Disalin.", "ok", 1800);
  } catch {
    toast("Tidak bisa menyalin otomatis. Blok teksnya lalu salin.", "awas");
  }
}
/** Simpan file. Di halaman pratinjau Claude, unduhan lewat izin khusus; di situs biasa lewat tautan unduh. */
export async function simpanFile(data, nama, tipe) {
  if (typeof window.claude?.use === "function") {
    const unduhan = await window.claude.use("downloads");
    if (!unduhan) throw new Error("Unduh file tidak tersedia di tampilan ini.");
    await unduhan.save({ filename: nama, data });
    return;
  }
  const blob = data instanceof Blob ? data : new Blob([data], { type: tipe });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
export async function sibuk(tombol, teks, kerja) {
  const asli = tombol.innerHTML;
  tombol.disabled = true;
  tombol.innerHTML = `<i class="putar"></i>${esc(teks)}`;
  try {
    return await kerja();
  } finally {
    if (document.contains(tombol)) {
      tombol.disabled = false;
      tombol.innerHTML = asli;
    }
  }
}
export const kosong = (judul, ket = "", aksi = "") => `<div class="kosong"><b>${esc(judul)}</b>${ket ? `<p>${esc(ket)}</p>` : ""}${aksi}</div>`;
export const pil = (teks, jenis = "") => `<span class="pil ${jenis}">${esc(teks)}</span>`;
const IKON_HALAMAN = { Beranda: "house", Dashboard: "dashboard", "Leads & Chat": "chat", "Review Chat": "review", "WhatsApp Toko": "hp", "Nomor Internal": "kontak", Toko: "toko", Pengguna: "orang", Pengaturan: "atur", "Catatan Aktivitas": "riwayat", "Akun Saya": "akun" };
const HALAMAN_KELOLA = new Set(["Nomor Internal", "Toko", "Pengguna", "Pengaturan", "Catatan Aktivitas"]);
/** Kepala halaman: bidang navy berisi tulisan kecil di atas judul, judul, keterangan, tombol halaman, dan tombol "Cara pakai" (dibuka oleh main.js).
 *  pilihan.alis = tulisan kecil di atas judul (HTML), pilihan.bawah = isi tambahan di dalam bidang, misalnya kartu angka. */
export const kepala = (judul, ket = "", aksi = "", { ikon: gambar = IKON_HALAMAN[judul] || "house", alis = HALAMAN_KELOLA.has(judul) ? "Kelola" : judul === "Akun Saya" ? "Akun" : "Ruang kerja", bawah = "", panduan = true, judulHtml = "" } = {}) =>
  `<div class="kepala"><span class="kepala-ikon">${ikon(gambar, 24)}</span><div class="kepala-teks"><span class="alis">${alis}</span><h1>${judulHtml || esc(judul)}</h1>${ket ? `<p>${ket}</p>` : ""}</div>${aksi || panduan ? `<div class="aksi">${aksi}${panduan ? `<button class="btn btn-garis" data-panduan>${ikon("buku", 18)}Cara pakai</button>` : ""}</div>` : ""}${bawah}</div>`;
/** Satu kartu angka di kepala halaman. status: "baik", "awas", "bahaya", atau kosong. banding dan ket berupa HTML. */
export const ubin = ({ nama, nilai, status = "", banding = "", ket = "", garis = "" }) =>
  `<div class="ubin ${status}"><dt>${esc(nama)}</dt><dd><b class="ubin-nilai">${esc(nilai)}</b>${banding ? `<span class="ubin-banding">${banding}</span>` : ""}${ket ? `<span class="ubin-ket">${ket}</span>` : ""}</dd>${garis}</div>`;
/** Buka pemilih file lalu kembalikan isinya. */
export function pilihFile(terima) {
  return new Promise((selesai) => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = terima;
    i.style.display = "none";
    document.body.appendChild(i);
    i.onchange = () => { selesai(i.files[0] || null); i.remove(); };
    i.oncancel = () => { selesai(null); i.remove(); };
    i.click();
  });
}
