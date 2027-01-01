import test from "node:test";
import assert from "node:assert/strict";
import { cariChat, jamMinta } from "./tandai-luar.mjs";

const now = Date.UTC(2026, 11, 31, 11, 40); // 31 Des 2026, 18.40 WIB
const t = (hhmm, detik = 0) => jamMinta(`2026-12-31T${hhmm}`) + detik * 1e3;
const s = (id, toko, hhmm, x = {}) => ({ id, toko, menunggu: true, menungguSejak: t(hhmm, 20), akhir: t(hhmm, 200), luar: "", luarAt: 0, ...x });

test("chat ditunjuk dengan toko dan jam mulai menunggu, dan hanya ditandai bila tepat satu yang cocok", () => {
  assert.equal(jamMinta("2026-12-31T10:07"), Date.UTC(2026, 11, 31, 3, 7));
  assert.equal(jamMinta("31 Des 10.07"), null);
  const sesi = [
    s("a", "ARIFIN", "10:07"),
    s("b", "ARIFIN", "12:33"),
    s("c", "TJ", "10:07"), // toko lain di menit yang sama
    s("d", "ARIFIN", "13:52", { menunggu: false }),
    s("e", "ARIFIN", "14:00"),
    s("f", "ARIFIN", "14:00", { menungguSejak: t("14:00", 50) }),
    s("g", "ARIFIN", "15:00", { luar: "telepon", luarAt: t("16:00") }),
    s("h", "ARIFIN", "15:30", { luar: "telepon", luarAt: t("15:00") }), // customer menulis lagi sesudah ditandai: tandanya sudah gugur
  ];
  const minta = (toko, hhmm, alasan = "telepon") => cariChat(sesi, { toko, menungguSejak: `2026-12-31T${hhmm}`, alasan }, now);
  assert.equal(minta("ARIFIN", "10:07").sesi.id, "a");
  assert.equal(minta("ARIFIN", "12:33").sesi.id, "b");
  assert.equal(minta("TJ", "10:07").sesi.id, "c");
  assert.equal(minta("ARIFIN", "15:30").sesi.id, "h");
  assert.deepEqual(minta("ARIFIN", "15:00"), { sudah: true });
  assert.deepEqual(minta("ARIFIN", "13:52"), { tolak: "tidak ada chat menunggu yang cocok" });
  assert.deepEqual(minta("ARIFIN", "10:08"), { tolak: "tidak ada chat menunggu yang cocok" });
  assert.deepEqual(minta("ARIFIN", "14:00"), { tolak: "lebih dari satu chat yang cocok" });
  assert.deepEqual(minta("ARIFIN", "10:07", "bosan"), { tolak: "alasannya tidak dikenal" });
  assert.deepEqual(minta("ARIFIN", "10:07", "toString"), { tolak: "alasannya tidak dikenal" });
  assert.deepEqual(minta("", "10:07"), { tolak: "toko atau jamnya tidak terbaca" });
  assert.deepEqual(cariChat(sesi, { toko: "ARIFIN", menungguSejak: "2026-12-29T10:07", alasan: "telepon" }, now), { tolak: "jamnya di luar 48 jam terakhir" });
  assert.deepEqual(cariChat(sesi, { toko: "ARIFIN", menungguSejak: "2026-12-31T19:00", alasan: "telepon" }, now), { tolak: "jamnya di luar 48 jam terakhir" });
});
