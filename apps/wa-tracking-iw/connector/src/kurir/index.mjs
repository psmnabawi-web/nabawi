// Pintu masuk kurir titipan, layanan kedua di mesin penghubung. Penjelasannya di README, bagian Kurir titipan.
// Selama belum ada yang memberi izin database, program ini hanya memeriksa setiap 2 menit.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { buatCatatan } from "../catat.mjs";
import { Rem } from "../rem.mjs";
import { cariPenitip } from "./penitip.mjs";

const JEDA = Number(process.env.KURIR_JEDA) || 2 * 60e3;
const catat = buatCatatan({ level: process.env.LOG_LEVEL || "info" });
const folder = process.env.DATA_DIR || "data-kurir";
mkdirSync(folder, { recursive: true, mode: 0o700 });
const rem = new Rem(join(folder, "nyala.json"));
const tunggu = (ms) => new Promise((ya) => setTimeout(ya, ms));
let nyala;
let keluar = false;

/** Keadaan yang ikut tampil di catatan pemasangan mesin. Ditulis hanya bila berubah. */
let terakhir = "";
function kabar(t) {
  if (t !== terakhir) console.log(`[mesin] kurir titipan: ${t}`);
  terakhir = t;
}
async function berhenti(kode, alasan) {
  if (keluar) return;
  keluar = true;
  catat.info({ alasan }, "berhenti");
  await Promise.race([nyala?.tutup(), tunggu(50e3)]).catch((e) => catat.error({ err: e }, "berhenti tidak rapi"));
  if (kode === 0) rem.lupakan();
  process.exit(kode);
}
process.on("SIGTERM", () => berhenti(0, "diminta sistem"));
process.on("SIGINT", () => berhenti(0, "diminta orang"));
process.on("unhandledRejection", (e) => catat.error({ err: e }, "galat yang tidak tertangani"));
process.on("uncaughtException", (e) => {
  catat.fatal({ err: e }, "galat berat");
  berhenti(1, "galat berat");
});

const lama = rem.nyala();
if (lama) {
  kabar("terlalu sering menyala ulang, menunggu dulu");
  await tunggu(lama);
}
while (!nyala && !keluar) {
  try {
    const proyek = process.env.KURIR_PROYEK || (await cariPenitip());
    if (proyek) {
      const { jalankanKurir } = await import("./kurir.mjs"); // pustakanya besar, jadi baru dimuat bila memang ada yang menitip
      nyala = await jalankanKurir({ proyek, kunci: process.env.KUNCI_KURIR, folder, catat, saatMati: (alasan) => berhenti(1, alasan) });
      kabar("menyala");
      setTimeout(() => rem.lupakan(), 10 * 60e3).unref();
      break;
    }
    kabar("menunggu izin database dari penitip");
  } catch (e) {
    catat.error({ err: e }, "kurir belum bisa menyala, dicoba lagi");
    kabar(`belum bisa menyala, kode ${e?.code ?? "-"}`);
  }
  await tunggu(JEDA);
}
