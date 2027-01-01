// Pemberitahuan untuk admin bila laporan otomatis ke grup belum bisa jalan. Toko yang sudah tersambung semua belum cukup:
// laporannya dikirim dari nomor lain, jadi yang belum siap harus kelihatan di Beranda dan di WhatsApp Toko.
import { esc, ikon } from "./ui.js";
import { boleh, st, tokoKu } from "./state.js";
import { KODE_PENGIRIM } from "../../shared/defaults.mjs";
import { belumTaut, grupRekap } from "../../shared/laporan.mjs";

/** Yang menahan laporannya: { judul, ket, tombol }, atau null. Putus sebentar tidak ditampilkan. */
export function kendalaLaporan(now) {
  const c = st.laporan;
  if (!boleh("atur") || !c?.aktif) return null;
  // Aplikasi yang baru dipasang: langkah pertamanya menautkan toko, itu sudah ditulis di atasnya.
  if (tokoKu().every((t) => belumTaut(st.perangkat[t.kode]))) return null;
  const belum = "Laporan otomatis ke grup belum jalan.";
  if (c.lewat === "fonnte") {
    if (!c.tokenAda) return { judul: belum, ket: "Token Fonnte belum diisi.", tombol: "Isi token" };
  } else {
    const p = st.perangkat[KODE_PENGIRIM];
    if (["dikeluarkan", "kendala"].includes(p?.status) || (p?.status === "menyambung-ulang" && now - p.sejak > 10 * 60e3))
      return { judul: "Nomor pengirim laporan ke grup terputus.", ket: "Laporan ke grup belum bisa dikirim sampai tersambung.", tombol: "Sambungkan" };
    if (!p || p.status === "belum") return { judul: belum, ket: "Nomor pengirimnya belum ditautkan. Laporan dikirim dari nomor lain, bukan dari nomor toko.", tombol: "Tautkan" };
  }
  if (!grupRekap(c).length && !Object.keys(c.grupToko || {}).length) return { judul: belum, ket: "Grup tujuannya belum dipilih.", tombol: "Pilih grup" };
  return null;
}
export function kabarLaporan(now) {
  const k = kendalaLaporan(now);
  return k ? `<div class="peringatan">${ikon("peringatan", 22)}<p><b>${esc(k.judul)}</b> ${esc(k.ket)}</p><a class="btn btn-garis btn-kecil" href="#pengaturan/laporan">${esc(k.tombol)}</a></div>` : "";
}
