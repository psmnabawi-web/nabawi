// Layar sebelum masuk: login, ganti kata sandi awal, dan pembuatan admin pertama (sekali saja).
import { $, esc, sibuk } from "../ui.js";
import { isianSandi, pasangLihat, periksaSandi } from "./akun.js";
import { APP, POLA, TOKO_AWAL } from "../../../shared/defaults.mjs";

function layar(el, isi) {
  el.innerHTML = `<div class="masuk"><div class="masuk-gambar" aria-hidden="true">${TOKO_AWAL.map((t) => `<i style="background:${t.warna}"></i>`).join("")}</div>
    <div class="masuk-isi">${isi}</div></div>`;
  pasangLihat(el);
}
const merek = (judul, ket) => `<span class="plat"><img src="./brand/logo-inti-warna.png" alt="Inti Warna"></span><div><h1>${esc(judul)}</h1><p class="redup-teks" style="margin-top:6px">${esc(ket)}</p></div>`;

export function layarMasuk(el, { masuk, pesan = "" }) {
  layar(el, `<form novalidate>${merek(APP.nama, "Masuk untuk melihat chat WhatsApp toko Anda")}
    <label class="isian"><span>Username</span><input class="inp" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="30" required autofocus></label>
    ${isianSandi("sandi", "Kata sandi", "current-password")}
    <div class="salah" role="alert">${esc(pesan)}</div><button class="btn btn-utama btn-penuh">Masuk</button>
    <p class="kecil redup-teks">Belum punya akun? Minta admin menambahkannya di menu Pengguna. Lupa kata sandi? Minta admin menekan Reset sandi.</p></form>`);
  const f = $("form", el);
  f.username.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const salah = $(".salah", f);
    const u = f.username.value.trim().toLowerCase();
    salah.textContent = !u || !f.sandi.value ? "Isi username dan kata sandi." : "";
    if (salah.textContent) return;
    try {
      await sibuk($(".btn-utama", f), "Memeriksa", () => masuk(u, f.sandi.value));
    } catch (x) {
      salah.textContent = x.message;
    }
  };
}
export function layarSandiAwal(el, { user, simpan, keluar }) {
  layar(el, `<form novalidate>${merek("Buat kata sandi baru", `Halo ${user.nama}. Ganti kata sandi awal sebelum mulai, minimal 8 karakter, gabungan huruf dan angka.`)}
    ${isianSandi("baru", "Kata sandi baru", "new-password")}${isianSandi("ulang", "Ulangi kata sandi baru", "new-password")}
    <div class="salah" role="alert"></div><button class="btn btn-utama btn-penuh">Simpan dan mulai</button><button type="button" class="btn btn-teks" data-keluar>Keluar</button></form>`);
  const f = $("form", el);
  f.baru.focus();
  $("[data-keluar]", f).onclick = keluar;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const salah = $(".salah", f);
    salah.textContent = periksaSandi(f.baru.value, f.ulang.value);
    if (salah.textContent) return;
    try {
      await sibuk($(".btn-utama", f), "Menyimpan", () => simpan(f.baru.value));
    } catch (x) {
      salah.textContent = x.message;
    }
  };
}
export function layarAdminPertama(el, { buat }) {
  layar(el, `<form novalidate>${merek("Buat admin pertama", "Halaman ini hanya bisa dipakai sekali. Setelah admin dibuat, tautannya tidak berlaku lagi.")}
    <label class="isian"><span>Nama</span><input class="inp" name="nama" maxlength="40" autocomplete="name" required></label>
    <label class="isian"><span>Username</span><input class="inp" name="username" maxlength="30" autocomplete="username" autocapitalize="none" spellcheck="false" required><small>Huruf kecil, angka, titik, atau garis bawah</small></label>
    ${isianSandi("baru", "Kata sandi", "new-password", "Minimal 8 karakter, gabungan huruf dan angka")}${isianSandi("ulang", "Ulangi kata sandi", "new-password")}
    <div class="salah" role="alert"></div><button class="btn btn-utama btn-penuh">Buat admin dan mulai</button></form>`);
  const f = $("form", el);
  f.nama.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const salah = $(".salah", f);
    const u = f.username.value.trim().toLowerCase();
    salah.textContent = !f.nama.value.trim() ? "Nama wajib diisi." : !POLA.username.test(u) ? "Username 3 sampai 30 huruf kecil, angka, titik, atau garis bawah." : periksaSandi(f.baru.value, f.ulang.value);
    if (salah.textContent) return;
    try {
      await sibuk($(".btn-utama", f), "Membuat akun", () => buat({ nama: f.nama.value.trim(), username: u, sandi: f.baru.value }));
    } catch (x) {
      salah.textContent = x.message;
    }
  };
}
