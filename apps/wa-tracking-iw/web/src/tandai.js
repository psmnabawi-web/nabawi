// Memastikan sebuah nomor customer atau internal. Dipakai Beranda, Leads, rincian chat, dan halaman Nomor Internal.
import { dialog, esc, ikon, sibuk, toast } from "./ui.js";
import { st } from "./state.js";
import { BAGIAN } from "../../shared/defaults.mjs";

/** Simpan tanda satu nomor. Berlaku untuk nomor itu di semua toko, termasuk chat lamanya. */
export async function tandaiNomor(s, tanda, tombol) {
  const kerja = () => st.data.tandaiNomor({ nomor: s.nomor, nama: s.nama, toko: s.toko }, tanda);
  const nama = s.nama || "Nomor ini";
  try {
    await (tombol ? sibuk(tombol, "Menyimpan", kerja) : kerja());
    toast({ internal: `${nama} masuk Internal (${BAGIAN[tanda.bagian]}), tidak dihitung leads.`, customer: `${nama} dihitung sebagai customer.` }[tanda.jenis] || `Tanda untuk ${nama} dihapus.`, "ok");
    return true;
  } catch (e) {
    toast(`Gagal disimpan: ${e.message}`, "galat", 6000);
    return false;
  }
}
/** Pilih bagian internal: satu ketukan langsung tersimpan. Tebakan aplikasi diberi warna. */
export function pilihBagian(s) {
  const d = dialog({
    judul: `${s.nama || "Nomor ini"} dari bagian mana?`,
    isi: `<p class="redup-teks">Cukup sekali. Berlaku untuk nomor ini di semua toko, dan semua chatnya keluar dari hitungan leads.</p>
      <div class="bagian-pilih">${Object.entries(BAGIAN).map(([k, n]) => `<button class="btn ${k === s.bagian ? "btn-utama" : "btn-garis"}" data-bagian="${k}">${esc(n)}</button>`).join("")}</div>`,
  });
  d.isi.onclick = async (e) => {
    const b = e.target.closest("[data-bagian]");
    if (b && (await tandaiNomor(s, { jenis: "internal", bagian: b.dataset.bagian }, b))) d.tutup();
  };
}
/** Sepasang tombol Customer dan Internal. Kliknya ditangani klikKenali. */
export const tombolKenali = (id, { kecil = true } = {}) =>
  `<span class="kenali"><button class="btn btn-garis ${kecil ? "btn-kecil" : ""}" data-kenali="customer" data-untuk="${esc(id)}">${ikon("customer", 16)}Customer</button><button class="btn btn-garis ${kecil ? "btn-kecil" : ""}" data-kenali="internal" data-untuk="${esc(id)}">${ikon("internal", 16)}Internal</button></span>`;
/** true bila klik itu untuk tombol Customer atau Internal. cari(id) mengembalikan sesinya. */
export function klikKenali(e, cari) {
  const b = e.target.closest("[data-kenali]");
  if (!b) return false;
  const s = cari(b.dataset.untuk);
  if (!s) return true;
  if (b.dataset.kenali === "customer") tandaiNomor(s, { jenis: "customer" }, b);
  else pilihBagian(s);
  return true;
}
