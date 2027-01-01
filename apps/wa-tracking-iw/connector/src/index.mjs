// Pintu masuk penghubung. Cara menyalakan ada di README, bagian Penghubung WhatsApp.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buatCatatan } from "./catat.mjs";
import { VERSI, jalankan } from "./penghubung.mjs";
import { Rem } from "./rem.mjs";

const catat = buatCatatan({ level: process.env.LOG_LEVEL || "info" });
const folder = process.env.DATA_DIR || "data";
mkdirSync(folder, { recursive: true, mode: 0o700 });
const rem = new Rem(join(folder, "nyala.json"));
const tandaSiap = join(folder, "siap.json"); // ada selama penghubung bekerja, dibaca skrip pemasangan
rmSync(tandaSiap, { force: true });
let penghubung;
let keluar = false;

async function berhenti(kode, alasan) {
  if (keluar) return;
  keluar = true;
  catat.info({ alasan }, "berhenti");
  rmSync(tandaSiap, { force: true });
  // Paling lama 50 detik, supaya tidak dipaksa mati oleh sistem di tengah menulis.
  await Promise.race([penghubung?.tutup(), new Promise((ya) => setTimeout(ya, 50e3))]).catch((e) => catat.error({ err: e }, "berhenti tidak rapi"));
  if (kode === 0) rem.lupakan();
  process.exit(kode);
}
process.on("SIGTERM", () => berhenti(0, "diminta sistem"));
process.on("SIGINT", () => berhenti(0, "diminta orang"));
// Satu sambungan WhatsApp yang bermasalah tidak boleh mematikan toko lain.
process.on("unhandledRejection", (e) => catat.error({ err: e }, "galat yang tidak tertangani"));
process.on("uncaughtException", (e) => {
  catat.fatal({ err: e }, "galat berat");
  berhenti(1, "galat berat");
});

try {
  const tunggu = rem.nyala();
  if (tunggu) {
    catat.warn({ menit: tunggu / 60e3 }, "terlalu sering menyala ulang, menunggu dulu");
    await new Promise((ya) => setTimeout(ya, tunggu));
  }
  penghubung = await jalankan({ catat, saatMati: (alasan) => berhenti(1, alasan) });
  if (!keluar) writeFileSync(tandaSiap, JSON.stringify({ versi: VERSI, at: Date.now() }), { mode: 0o600 });
  setTimeout(() => rem.lupakan(), 10 * 60e3).unref();
} catch (e) {
  catat.fatal({ err: e }, "penghubung tidak bisa menyala");
  process.exit(1);
}
