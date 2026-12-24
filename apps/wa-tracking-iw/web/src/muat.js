// Ambil sesi untuk satu rentang tanggal. Tujuh hari terakhir selalu dari data yang bergerak sendiri,
// hari yang lebih lama diambil sekali lalu diingat, supaya hemat kuota baca database.
import { awalLive, kenali, sesiSiap, st, tokoKu } from "./state.js";
import { tambahHari } from "../../shared/engine.mjs";

const ingatan = new Map(); // "toko|dari|sampai" -> { at, sesi }
const UMUR = 10 * 60e3;

export const lupakan = () => ingatan.clear();

export async function muatSesi({ dari, sampai }) {
  if (sampai >= awalLive()) await sesiSiap();
  const kode = tokoKu().map((t) => t.kode);
  const live = awalLive();
  const baru = st.sesi.filter((s) => s.tanggal >= dari && s.tanggal <= sampai);
  if (dari >= live) return baru;
  const batas = sampai < live ? sampai : tambahHari(live, -1);
  const kunci = `${kode.join(",")}|${dari}|${batas}`;
  let lama = ingatan.get(kunci);
  if (!lama || Date.now() - lama.at > UMUR) {
    lama = { at: Date.now(), sesi: await st.data.ambilSesi({ toko: kode, dari, sampai: batas }) };
    ingatan.set(kunci, lama);
    if (ingatan.size > 12) ingatan.delete(ingatan.keys().next().value);
  }
  // Dikenali setiap kali dibaca, jadi nomor yang baru ditandai internal langsung keluar dari hitungan lama juga.
  return [...kenali(lama.sesi), ...baru.filter((s) => s.tanggal >= live)];
}
/**
 * Mengingat pemuatan yang terakhir diminta. Tombol Excel menunggunya dulu, jadi file yang diminta sebelum angkanya tampil
 * tidak kosong, dan tidak berisi periode sebelumnya.
 */
export function pencatatMuat() {
  let terakhir = Promise.resolve();
  return {
    catat: (janji) => (terakhir = janji),
    async selesai() {
      for (;;) {
        const x = terakhir;
        try {
          await x;
        } catch (e) {
          if (x === terakhir) throw e;
        }
        if (x === terakhir) return;
      }
    },
  };
}
/** Setelah hasil atau review disimpan, perbarui juga salinan yang diingat. */
export function segarkan(s) {
  for (const x of ingatan.values()) {
    const i = x.sesi.findIndex((y) => y.id === s.id);
    if (i >= 0) x.sesi[i] = { ...x.sesi[i], ...s };
  }
}
