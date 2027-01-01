// Akun toko: satu akun untuk semua toko, isinya hanya menautkan WhatsApp. Dibuat admin, lalu pesannya diteruskan ke grup toko.
import { $, dialog, esc, ikon, salin, sibuk, tanya, toast } from "./ui.js";
import { st, tokoKu } from "./state.js";
import { USERNAME_TOKO } from "../../shared/defaults.mjs";

const alamat = () => (location.origin === "null" ? "-" : location.origin + location.pathname);
/** Toko yang belum punya tautan WhatsApp. */
const belumTertaut = () => tokoKu().filter((t) => ["belum", "dikeluarkan"].includes(st.perangkat[t.kode]?.status || "belum"));

/** Kata sandi yang mudah diketik di HP. Akunnya tidak bisa membuka data apa pun, jadi yang penting sulit ditebak, bukan rumit. */
export function sandiToko() {
  const warna = ["merah", "biru", "hijau", "kuning", "ungu", "putih", "jingga", "coklat", "krem", "nila", "emas", "perak", "marun", "tosca", "salem", "kelabu"];
  const benda = ["kuas", "rol", "kaleng", "tangga", "pagar", "jendela", "pintu", "atap", "lantai", "teras", "taman", "kebun", "payung", "perahu", "bintang", "pelangi"];
  const n = crypto.getRandomValues(new Uint32Array(3));
  return `${warna[n[0] % warna.length]}-${benda[n[1] % benda.length]}-${String(100000 + (n[2] % 900000))}`;
}

/** Pesan yang diteruskan admin ke grup toko. Setiap toko punya tautannya sendiri, supaya tidak salah pilih. sandi kosong = sudah pernah dibagikan. */
export function pesanToko({ username, sandi = "" }) {
  const belum = belumTertaut();
  const daftar = belum.length ? belum : tokoKu();
  return [
    "*Tautkan WhatsApp toko, cukup sekali*",
    "Siapkan HP toko. Waktunya kira-kira 2 menit.",
    "",
    "1. Buka tautan toko masing-masing:",
    ...daftar.map((t) => `${t.nama}: ${alamat()}#tautkan/${t.kode}`),
    "",
    "2. Masuk dengan akun ini:",
    `Username: ${username}`,
    sandi ? `Kata sandi: ${sandi}` : "Kata sandi: yang sudah dibagikan sebelumnya",
    "",
    "3. Pastikan nama tokonya benar, isi nomor WhatsApp toko, lalu tekan Minta kode.",
    "",
    "4. Di WhatsApp toko buka Perangkat tertaut (titik tiga di Android, Setelan di iPhone), tekan Tautkan perangkat, pilih Tautkan dengan nomor telepon saja, lalu ketik kodenya.",
    "",
    "5. Kembali ke halaman tadi. Kalau nomornya benar, tekan Ya, benar.",
    "",
    "Selesai. Sesudah itu tidak ada yang perlu dikerjakan, ringkasannya masuk sendiri ke grup.",
  ].join("\n");
}

/** Pesan siap kirim. Di HP tombolnya membuka pilihan aplikasi, jadi bisa langsung ke grup WhatsApp. */
export function petunjukToko({ username, sandi = "" }) {
  const teks = pesanToko({ username, sandi });
  const bisaBagi = typeof navigator.share === "function";
  const d = dialog({
    judul: sandi ? "Akun toko siap dipakai" : "Petunjuk untuk toko",
    isi: `<div class="form"><p>Kirim pesan ini ke grup toko. ${sandi ? "Kata sandinya tidak bisa dilihat lagi setelah jendela ini ditutup." : "Isinya hanya toko yang belum ditautkan."}</p>
      <div class="aksi" style="margin:0"><button class="btn ${bisaBagi ? "btn-garis" : "btn-utama"}" data-salin>${ikon("salin", 18)}Salin</button>${bisaBagi ? `<button class="btn btn-utama" data-bagi>${ikon("kirim", 18)}Bagikan</button>` : ""}</div>
      <pre class="pratinjau">${esc(teks)}</pre><button class="btn btn-garis btn-penuh" data-tutup>Selesai</button></div>`,
  });
  $("[data-salin]", d.isi).onclick = () => salin(teks);
  const b = $("[data-bagi]", d.isi);
  // Batal memilih aplikasi bukan kesalahan.
  if (b) b.onclick = () => navigator.share({ text: teks }).catch((e) => e.name !== "AbortError" && toast("Tidak bisa dibagikan dari sini. Pakai Salin.", "awas"));
}

export function buatAkunToko() {
  const d = dialog({
    judul: "Buat akun toko",
    isi: `<form class="form" novalidate><p>Satu akun untuk semua toko, bisa dipakai di banyak HP sekaligus. Akun ini hanya bisa menautkan WhatsApp toko. Chat, leads, dan angka tidak bisa dibuka, dan toko yang sudah tersambung tidak bisa diputus.</p>
      <p>Username: <b>${USERNAME_TOKO}</b></p>
      <label class="isian"><span>Kata sandi</span><input class="inp" name="sandi" maxlength="72" value="${sandiToko()}" autocomplete="new-password" autocapitalize="none" spellcheck="false"><small>Dipakai bersama oleh semua toko, jadi tidak diminta diganti</small></label>
      <div class="salah" role="alert"></div>
      <div class="aksi" style="margin:0"><button type="button" class="btn btn-garis" data-tutup>Batal</button><button class="btn btn-utama">Buat akun toko</button></div></form>`,
  });
  const f = $("form", d.isi);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const salah = $(".salah", f);
    const username = USERNAME_TOKO; // tetap, karena halaman masuk dari tautan toko sudah mengisinya
    const sandi = f.sandi.value.trim();
    salah.textContent = sandi.length < 8 ? "Kata sandi minimal 8 karakter." : "";
    if (salah.textContent) return;
    try {
      await sibuk($(".btn-utama", f), "Membuat akun", () => st.data.tambahPengguna({ nama: "Akun Toko", username, sandi, peran: "penaut", toko: [], area: "" }));
      d.tutup();
      petunjukToko({ username, sandi });
    } catch (x) {
      salah.textContent = `Gagal dibuat: ${x.message}`;
    }
  };
}

export async function gantiSandiToko(u) {
  if (!(await tanya("Semua HP yang memakai akun toko keluar, lalu masuk lagi dengan kata sandi yang baru. WhatsApp yang sudah tersambung tetap tersambung.", { judul: "Ganti kata sandi akun toko", ya: "Ganti kata sandi" }))) return;
  const sandi = sandiToko();
  try {
    await st.data.resetSandi(u, sandi);
    petunjukToko({ username: u.username, sandi });
  } catch (x) {
    toast(`Gagal: ${x.message}`, "galat", 6000);
  }
}
