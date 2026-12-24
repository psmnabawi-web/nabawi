// Rem darurat. Setiap kali menyala, penghubung membaca banyak data. Bila ada yang rusak dan ia menyala lalu mati berulang kali,
// jedanya dibuat makin lama supaya kuota database tidak habis dan tidak ada tagihan yang tidak perlu.
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const MENIT = 60e3;
const JENDELA = 6 * 60 * MENIT;

/** Berapa lama harus menunggu sebelum menyala: 4 kali pertama langsung, lalu 2, 4, 8 menit, dan seterusnya, paling lama 1 jam. */
export function lamaMenunggu(riwayat, kini) {
  const n = riwayat.filter((t) => t > kini - JENDELA && t <= kini).length;
  return n < 4 ? 0 : Math.min(60, 2 ** (n - 3)) * MENIT;
}

export class Rem {
  constructor(berkas) {
    this.berkas = berkas;
  }
  /** Dipanggil sekali setiap program menyala. Hasilnya lama menunggu dalam milidetik. */
  nyala(kini = Date.now()) {
    let riwayat = [];
    try {
      riwayat = JSON.parse(readFileSync(this.berkas, "utf8")).filter(Number.isFinite);
    } catch {
      /* belum pernah menyala, atau berkasnya rusak */
    }
    writeFileSync(this.berkas, JSON.stringify([...riwayat, kini].slice(-20)), { mode: 0o600 });
    return lamaMenunggu(riwayat, kini);
  }
  /** Sudah menyala dengan sehat, atau memang sengaja dimatikan. */
  lupakan() {
    rmSync(this.berkas, { force: true });
  }
}
