// Akun Saya: profil, ganti kata sandi, tampilan terang atau gelap, dan keluar.
import { $, esc, ikon, inisial, kepala, pil, sibuk, toast } from "../ui.js";
import { bacaLokal, simpanLokal, st } from "../state.js";
import { APP, KET_PERAN, PERAN } from "../../../shared/defaults.mjs";
import { cakupan } from "./pengguna.js";

export const diPratinjau = () => !!window.claude;
/** Ganti tampilan. Warna dan grafik ikut diperbarui oleh main.js yang memantau data-theme. */
export function pasangTema(t) {
  if (t === "ikut") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  simpanLokal("tema", t);
}
export const temaAwal = () => {
  const t = bacaLokal("tema", "ikut");
  if (!diPratinjau() && (t === "light" || t === "dark")) document.documentElement.dataset.theme = t;
};

/** Isian kata sandi dengan tombol lihat. */
export const isianSandi = (nama, label, auto, ket = "") => `<label class="isian"><span>${esc(label)}</span><span class="sandi"><input class="inp" type="password" name="${nama}" autocomplete="${auto}" maxlength="72" required><button type="button" class="tbl-ikon" data-lihat aria-label="Tampilkan kata sandi">${ikon("mata", 20)}</button></span>${ket ? `<small>${esc(ket)}</small>` : ""}</label>`;
export function pasangLihat(akar) {
  akar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-lihat]");
    if (!b) return;
    const i = b.parentElement.querySelector("input");
    const buka = i.type === "password";
    i.type = buka ? "text" : "password";
    b.innerHTML = ikon(buka ? "mataTutup" : "mata", 20);
    b.setAttribute("aria-label", buka ? "Sembunyikan kata sandi" : "Tampilkan kata sandi");
  });
}
export const periksaSandi = (baru, ulang) => (baru.length < 8 ? "Kata sandi baru minimal 8 karakter." : !/[a-zA-Z]/.test(baru) || !/\d/.test(baru) ? "Pakai gabungan huruf dan angka." : baru !== ulang ? "Ulangi kata sandi baru dengan isi yang sama." : "");

export const akun = {
  judul: "Akun Saya",
  buka(el) {
    const u = st.user;
    const tema = document.documentElement.dataset.theme || "ikut";
    el.innerHTML = `${kepala("Akun Saya", "")}
      <div class="kolom-2"><section class="kartu"><div class="profil"><i class="avatar besar">${esc(inisial(u.nama))}</i><div><h2>${esc(u.nama)}</h2><p class="redup-teks">${esc(u.username)}</p></div></div>
          <dl class="fakta" style="margin-top:16px"><div><dt>Peran</dt><dd>${esc(PERAN[u.peran])}</dd></div><div><dt>Toko</dt><dd>${esc(cakupan(u))}</dd></div></dl><p class="kecil redup-teks" style="margin-top:12px">${esc(KET_PERAN[u.peran])}.</p>
          ${diPratinjau() ? "" : `<div class="isian" style="margin-top:18px"><span>Tampilan</span><div class="pilihan rapat" role="radiogroup" aria-label="Tampilan">${[["ikut", "Ikut perangkat"], ["light", "Terang"], ["dark", "Gelap"]].map(([k, n]) => `<label><input type="radio" name="tema" value="${k}" ${tema === k ? "checked" : ""}><span>${n}</span></label>`).join("")}</div></div>`}
          ${st.data.mode === "contoh" ? "" : `<div class="aksi"><button class="btn btn-garis" data-keluar>${ikon("keluar", 18)}Keluar</button></div>`}</section>
        <section class="kartu"><header class="kartu-kepala"><div><h2>Ganti kata sandi</h2><p>Minimal 8 karakter, gabungan huruf dan angka</p></div>${st.data.mode === "contoh" ? pil("Data contoh", "awas") : ""}</header>
          <form class="form" novalidate>${isianSandi("lama", "Kata sandi sekarang", "current-password")}${isianSandi("baru", "Kata sandi baru", "new-password")}${isianSandi("ulang", "Ulangi kata sandi baru", "new-password")}
          <div class="salah" role="alert"></div><div class="aksi" style="margin:0"><button class="btn btn-utama">Ganti kata sandi</button></div></form></section></div>
      <p class="kecil redup-teks">${esc(APP.nama)} ${esc(APP.klien)}, versi ${esc(APP.versi)}</p>`;
    pasangLihat(el);
    el.querySelectorAll('[name="tema"]').forEach((r) => (r.onchange = () => pasangTema(r.value)));
    const k = $("[data-keluar]", el);
    if (k) k.onclick = () => st.data.keluar();
    const f = $("form", el);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const salah = $(".salah", f);
      salah.textContent = !f.lama.value ? "Isi kata sandi sekarang." : periksaSandi(f.baru.value, f.ulang.value) || (f.lama.value === f.baru.value ? "Kata sandi baru harus berbeda dari yang lama." : "");
      if (salah.textContent) return;
      try {
        await sibuk($(".btn-utama", f), "Menyimpan", () => st.data.gantiSandi(f.lama.value, f.baru.value));
        f.reset();
        toast(st.data.mode === "contoh" ? "Di data contoh, kata sandi tidak benar-benar diganti." : "Kata sandi diganti.", "ok");
      } catch (x) {
        salah.textContent = x.message;
      }
    };
    return {};
  },
};
