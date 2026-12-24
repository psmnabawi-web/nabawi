// Catatan kerja penghubung. Nomor telepon tidak pernah ikut tertulis: semua deret 8 angka atau lebih disamarkan, termasuk yang terselip di pesan galat.
import pino from "pino";

export const samarkan = (teks) => String(teks).replace(/\d{8,}/g, (x) => `…${x.slice(-3)}`);

function bersih(x, dalam = 0) {
  if (typeof x === "string") return samarkan(x).slice(0, 800);
  if (x instanceof Error) return { jenis: x.name, pesan: samarkan(x.message).slice(0, 800), kode: x.output?.statusCode ?? x.code };
  if (!x || typeof x !== "object") return x;
  if (dalam > 3 || ArrayBuffer.isView(x)) return "[…]";
  if (Array.isArray(x)) return x.slice(0, 20).map((v) => bersih(v, dalam + 1));
  return Object.fromEntries(Object.entries(x).slice(0, 30).map(([k, v]) => [samarkan(k), bersih(v, dalam + 1)]));
}

export const buatCatatan = ({ level = "info", tujuan } = {}) =>
  pino(
    {
      level,
      base: undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }), log: (x) => bersih(x) },
      serializers: { err: (x) => x },
    },
    tujuan,
  );
