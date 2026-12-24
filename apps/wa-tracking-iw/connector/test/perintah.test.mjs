import test from "node:test";
import assert from "node:assert/strict";
import { periksa } from "../src/perintah.mjs";

const KINI = 1_766_400_000_000;
const orang = (x) => ({ aktif: true, gantiPassword: false, peran: "leader", toko: ["ARIFIN"], ...x });
const admin = orang({ peran: "admin", toko: "ALL" });
const toko = (k) => ({ ARIFIN: { aktif: true }, TJ: { aktif: true }, TUTUP: { aktif: false } })[k];
const cek = (p, o) => periksa({ at: KINI - 1000, uid: "u1", toko: "", ...p }, o, { toko, kini: KINI });

test("perintah perangkat: admin semua toko, kepala toko hanya tokonya", () => {
  for (const jenis of ["taut-qr", "batal-taut", "sambung", "putus"]) {
    assert.equal(cek({ jenis, toko: "TJ" }, admin), "", jenis);
    assert.equal(cek({ jenis, toko: "ARIFIN" }, orang()), "", jenis);
    assert.match(cek({ jenis, toko: "TJ" }, orang()), /tidak boleh/, jenis);
    for (const peran of ["staff", "manager"]) assert.match(cek({ jenis, toko: "ARIFIN" }, orang({ peran })), /tidak boleh/, `${jenis} ${peran}`);
  }
});
test("akun toko: menautkan semua toko, tidak bisa memutus dan tidak bisa menyentuh nomor pengirim", () => {
  const bersama = orang({ peran: "penaut", toko: [] });
  for (const jenis of ["taut-qr", "batal-taut", "sambung", "taut-benar", "taut-salah"]) {
    for (const t of ["ARIFIN", "TJ"]) assert.equal(cek({ jenis, toko: t }, bersama), "", `${jenis} ${t}`);
    assert.match(cek({ jenis, toko: "_pengirim" }, bersama), /hanya bisa diatur admin/, jenis);
  }
  assert.equal(cek({ jenis: "taut-kode", toko: "TJ", nomor: "6281234567890" }, bersama), "");
  assert.match(cek({ jenis: "taut-kode", toko: "TJ", nomor: "0812" }, bersama), /Nomor/);
  assert.match(cek({ jenis: "putus", toko: "TJ" }, bersama), /tidak boleh/);
  assert.match(cek({ jenis: "taut-qr", toko: "TUTUP" }, bersama), /tidak aktif/);
  assert.match(cek({ jenis: "taut-qr", toko: "XX" }, bersama), /tidak ditemukan/);
  for (const p of [{ jenis: "hitung-ulang" }, { jenis: "grup" }, { jenis: "sandi", sasaran: "uid-orang-lain", sandi: "Sementara123" }, { jenis: "hapus-pengguna", sasaran: "uid-orang-lain" }]) assert.match(cek(p, bersama), /hanya untuk admin/, p.jenis);
  for (const jenis of ["taut-benar", "taut-salah"]) {
    for (const o of [admin, orang(), orang({ peran: "staff" })]) assert.match(cek({ jenis, toko: "ARIFIN" }, o), /tidak boleh/, `${jenis} ${o.peran}`);
    assert.match(cek({ jenis, toko: "_pengirim" }, admin), /hanya bisa diatur admin/, jenis);
  }
});
test("akun mati, akun dengan kata sandi awal, dan akun yang sudah dihapus ditolak", () => {
  for (const o of [undefined, orang({ aktif: false }), orang({ gantiPassword: true })]) assert.match(cek({ jenis: "sambung", toko: "ARIFIN" }, o), /tidak aktif/);
});
test("perintah admin tertutup untuk peran lain", () => {
  for (const p of [{ jenis: "hitung-ulang" }, { jenis: "grup" }, { jenis: "tes-laporan", ke: "manajemen", grup: "120363000000000001@g.us" }, { jenis: "sandi", sasaran: "uid-orang-lain", sandi: "Sementara123" }, { jenis: "hapus-pengguna", sasaran: "uid-orang-lain" }]) {
    assert.equal(cek(p, admin), "", p.jenis);
    assert.match(cek(p, orang()), /hanya untuk admin/, p.jenis);
  }
});
test("nomor pengirim laporan: hanya admin", () => {
  for (const jenis of ["taut-qr", "batal-taut", "sambung", "putus"]) {
    assert.equal(cek({ jenis, toko: "_pengirim" }, admin), "", jenis);
    for (const o of [orang(), orang({ peran: "manager", toko: "ALL" }), orang({ toko: ["_pengirim"] })]) assert.match(cek({ jenis, toko: "_pengirim" }, o), /hanya bisa diatur admin/, jenis);
  }
  assert.match(cek({ jenis: "taut-kode", toko: "_pengirim", nomor: "0812" }, admin), /Nomor/);
  assert.equal(cek({ jenis: "grup", lewat: "nomor" }, admin), "");
  assert.match(cek({ jenis: "grup", lewat: "sms" }, admin), /tidak dikenal/);
});
test("isi perintah yang janggal ditolak", () => {
  assert.match(cek({ jenis: "sambung", toko: "ARIFIN", at: KINI - 3 * 60e3 }, admin), /terlalu lama/);
  assert.match(cek({ jenis: "taut-qr", toko: "XX" }, admin), /tidak ditemukan/);
  assert.match(cek({ jenis: "taut-qr", toko: "TUTUP" }, admin), /tidak aktif/);
  assert.equal(cek({ jenis: "putus", toko: "TUTUP" }, admin), "", "toko nonaktif tetap bisa dilepas");
  assert.match(cek({ jenis: "taut-kode", toko: "TJ", nomor: "0812" }, admin), /Nomor/);
  assert.match(cek({ jenis: "hapus-pengguna", sasaran: "u1-diri-sendiri", uid: "u1-diri-sendiri" }, admin), /sendiri/);
  assert.match(cek({ jenis: "sandi", sasaran: "uid-orang-lain", sandi: "pendek" }, admin), /minimal 8/);
  assert.match(cek({ jenis: "sandi", sasaran: "../wtRahasia", sandi: "Sementara123" }, admin), /tidak ditemukan/);
  assert.match(cek({ jenis: "tes-laporan", ke: "manajemen", grup: "x" }, admin), /grup/);
  assert.match(cek({ jenis: "constructor" }, admin), /tidak dikenal/);
});
