// Uji aturan akses Firestore. Jalankan dari folder aplikasi:
//   npx firebase emulators:exec --only firestore --project demo-wa-iw "npm --prefix firebase test"
import { after, before, beforeEach, test } from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, setLogLevel, updateDoc, where, writeBatch } from "firebase/firestore";
import { SETELAN_AWAL, TOKO_AWAL } from "../../shared/defaults.mjs";

setLogLevel("silent");
const KODE = "kode-rahasia-sekali-pakai-123456";
let env;
const T = () => serverTimestamp();

const orang = {
  adm: { nama: "Admin Uji", username: "admin.uji", peran: "admin", toko: "ALL" },
  mnj: { nama: "Manajemen Uji", username: "mnj.uji", peran: "manager", toko: "ALL" },
  spv: { nama: "SPV Uji", username: "spv.uji", peran: "manager", toko: ["ARIFIN", "TJ"] },
  kep: { nama: "Kepala Uji", username: "kep.uji", peran: "leader", toko: ["ARIFIN"] },
  tim: { nama: "Tim Uji", username: "tim.uji", peran: "staff", toko: ["ARIFIN"] },
  lain: { nama: "Tim Lain", username: "lain.uji", peran: "staff", toko: ["TJ"] },
  mati: { nama: "Nonaktif", username: "mati.uji", peran: "leader", toko: ["ARIFIN"], aktif: false },
  baru: { nama: "Belum Ganti", username: "baru.uji", peran: "leader", toko: ["ARIFIN"], gantiPassword: true },
};
const profil = (x) => ({ area: "", aktif: true, gantiPassword: false, masukTerakhir: 0, dibuatOleh: "Uji", ...x });
const sesi = (toko, nomor = "628000000111") => ({ toko, kontak: `${toko}_${nomor}`, nomor, nama: "Pelanggan Uji", tanggal: "2026-12-01", mulai: 1, abaikan: false });
const db = (uid) => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-wa-iw", firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    const b = writeBatch(d);
    for (const [uid, x] of Object.entries(orang)) b.set(doc(d, "wtPengguna", uid), profil(x));
    for (const t of TOKO_AWAL) b.set(doc(d, "wtToko", t.kode), t);
    b.set(doc(d, "wtSetelan", "app"), SETELAN_AWAL);
    b.set(doc(d, "wtSesi", "A1"), sesi("ARIFIN"));
    b.set(doc(d, "wtSesi", "T1"), sesi("TJ"));
    b.set(doc(d, "wtSesi", "P1"), sesi("PYK"));
    b.set(doc(d, "wtChat", "A1"), { toko: "ARIFIN", pesan: [] });
    b.set(doc(d, "wtChat", "T1"), { toko: "TJ", pesan: [] });
    b.set(doc(d, "wtPerangkat", "ARIFIN"), { status: "tersambung" });
    b.set(doc(d, "wtPerangkat", "TJ"), { status: "belum" });
    b.set(doc(d, "wtPerangkat", "_penghubung"), { at: 1 });
    b.set(doc(d, "wtTaut", "ARIFIN"), { qr: "x" });
    b.set(doc(d, "wtTaut", "TJ"), { qr: "x" });
    b.set(doc(d, "wtLaporan", "config"), { aktif: false });
    b.set(doc(d, "wtRahasia", "fonnte"), { token: "rahasia-uji" });
    b.set(doc(d, "wtAudit", "a"), { toko: "ARIFIN", aksi: "Uji", at: new Date() });
    b.set(doc(d, "wtAudit", "t"), { toko: "TJ", aksi: "Uji", at: new Date() });
    b.set(doc(d, "wtAudit", "u"), { toko: "", aksi: "Uji", at: new Date() });
    b.set(doc(d, "wtAwal", "admin"), { hash: createHash("sha256").update(KODE).digest("hex"), dipakai: false });
    await b.commit();
  });
});

const hasil = (uid, x = {}) => ({ hasil: "closing", alasan: "", nilai: 1500000, catatan: "Pail 25 kg", kru: "Budi", suhuManual: "", ditandaiOleh: orang[uid]?.nama || "", ditandaiUid: uid, ditandaiAt: T(), ...x });
const ulasan = (uid, x = {}) => ({ review: { item: { salam: "ya" }, skor: 100, catatan: "", oleh: orang[uid]?.nama || "", uid, at: T(), ...x }, kru: "Budi" });
const audit = (uid, x = {}) => ({ at: T(), uid, nama: orang[uid].nama, peran: orang[uid].peran, aksi: "Uji", toko: "", ringkas: "", ...x });

test("Tanpa login, akun tanpa profil, akun nonaktif, dan akun yang belum ganti sandi tidak bisa membaca apa pun", async () => {
  for (const uid of [null, "asing", "mati", "baru"]) {
    const d = db(uid);
    for (const [k, id] of [["wtSesi", "A1"], ["wtChat", "A1"], ["wtToko", "ARIFIN"], ["wtSetelan", "app"], ["wtPerangkat", "ARIFIN"], ["wtPerangkat", "_penghubung"], ["wtTaut", "ARIFIN"], ["wtAwal", "admin"], ["wtRahasia", "fonnte"], ["wtLaporan", "config"], ["wtAudit", "a"]])
      await assertFails(getDoc(doc(d, k, id)));
    await assertFails(getDocs(query(collection(d, "wtSesi"), where("toko", "==", "ARIFIN"))));
    await assertFails(updateDoc(doc(d, "wtSesi", "A1"), hasil(uid || "asing")));
  }
  await assertSucceeds(getDoc(doc(db("baru"), "wtPengguna", "baru"))); // profil sendiri, supaya bisa diminta ganti sandi
  await assertFails(getDoc(doc(db("asing"), "wtPengguna", "adm")));
});

test("Chat hanya terbaca oleh toko yang bersangkutan", async () => {
  const bisa = { adm: ["A1", "T1", "P1"], mnj: ["A1", "T1", "P1"], spv: ["A1", "T1"], kep: ["A1"], tim: ["A1"], lain: ["T1"] };
  for (const [uid, daftar] of Object.entries(bisa)) {
    const d = db(uid);
    for (const id of ["A1", "T1", "P1"]) await (daftar.includes(id) ? assertSucceeds : assertFails)(getDoc(doc(d, "wtSesi", id)));
    for (const id of ["A1", "T1"]) await (daftar.includes(id) ? assertSucceeds : assertFails)(getDoc(doc(d, "wtChat", id)));
    await (["adm", "mnj"].includes(uid) ? assertSucceeds : assertFails)(getDocs(query(collection(d, "wtSesi"), where("tanggal", ">=", "2026-12-01"))));
    await assertFails(getDocs(collection(d, "wtChat")));
  }
  await assertSucceeds(getDocs(query(collection(db("spv"), "wtSesi"), where("toko", "==", "TJ"), where("tanggal", ">=", "2026-12-01"))));
  await assertFails(getDocs(query(collection(db("spv"), "wtSesi"), where("toko", "==", "PYK"))));
  await assertSucceeds(getDoc(doc(db("tim"), "wtChat", "sudah-dihapus")));
});

test("Menandai hasil: hanya toko sendiri, hanya kolom hasil, nama tidak bisa dipalsukan", async () => {
  for (const uid of ["adm", "mnj", "spv", "kep", "tim"]) await assertSucceeds(updateDoc(doc(db(uid), "wtSesi", "A1"), hasil(uid)));
  await assertFails(updateDoc(doc(db("lain"), "wtSesi", "A1"), hasil("lain")));
  const s = doc(db("tim"), "wtSesi", "A1");
  await assertFails(updateDoc(s, hasil("tim", { ditandaiOleh: "Orang Lain" })));
  await assertFails(updateDoc(s, hasil("tim", { ditandaiUid: "kep" })));
  await assertFails(updateDoc(s, hasil("tim", { ditandaiAt: new Date(0) })));
  await assertFails(updateDoc(s, hasil("tim", { hasil: "lunas" })));
  await assertFails(updateDoc(s, hasil("tim", { hasil: "tidak", nilai: 0, alasan: "" })));
  await assertFails(updateDoc(s, hasil("tim", { hasil: "tidak", alasan: "harga", nilai: 5000 })));
  await assertFails(updateDoc(s, hasil("tim", { nilai: -1 })));
  await assertFails(updateDoc(s, hasil("tim", { catatan: "x".repeat(301) })));
  await assertFails(updateDoc(s, { ...hasil("tim"), toko: "TJ" }));
  await assertFails(updateDoc(s, { ...hasil("tim"), respon: 1 }));
  await assertSucceeds(updateDoc(s, hasil("tim", { hasil: "tidak", alasan: "harga", nilai: 0 })));
  await assertSucceeds(updateDoc(s, hasil("tim", { hasil: "", alasan: "", nilai: 0, ditandaiOleh: "" })));
  await assertFails(setDoc(doc(db("adm"), "wtSesi", "baru"), sesi("ARIFIN")));
  await assertFails(deleteDoc(doc(db("adm"), "wtSesi", "A1")));
  await assertFails(setDoc(doc(db("adm"), "wtChat", "A1"), { toko: "ARIFIN", pesan: [] }));
});

test("Review dan abaikan: tim toko hanya melihat", async () => {
  for (const uid of ["adm", "mnj", "spv", "kep"]) {
    await assertSucceeds(updateDoc(doc(db(uid), "wtSesi", "A1"), ulasan(uid)));
    await assertSucceeds(updateDoc(doc(db(uid), "wtSesi", "A1"), { abaikan: true }));
    await assertSucceeds(updateDoc(doc(db(uid), "wtSesi", "A1"), { abaikan: false }));
  }
  await assertFails(updateDoc(doc(db("tim"), "wtSesi", "A1"), ulasan("tim")));
  await assertFails(updateDoc(doc(db("tim"), "wtSesi", "A1"), { abaikan: true }));
  await assertFails(updateDoc(doc(db("kep"), "wtSesi", "T1"), ulasan("kep")));
  await assertFails(updateDoc(doc(db("kep"), "wtSesi", "A1"), ulasan("kep", { oleh: "Admin Uji" })));
  await assertFails(updateDoc(doc(db("kep"), "wtSesi", "A1"), ulasan("kep", { skor: 101 })));
  const kontak = (uid, x = {}) => ({ toko: "ARIFIN", nomor: "628000000111", abaikan: true, diubahAt: T(), diubahOleh: orang[uid].nama, diubahUid: uid, ...x });
  await assertSucceeds(setDoc(doc(db("kep"), "wtKontak", "ARIFIN_628000000111"), kontak("kep"), { merge: true }));
  await assertSucceeds(setDoc(doc(db("kep"), "wtKontak", "ARIFIN_628000000111"), kontak("kep", { abaikan: false }), { merge: true }));
  await assertFails(setDoc(doc(db("tim"), "wtKontak", "ARIFIN_628000000111"), kontak("tim"), { merge: true }));
  await assertFails(setDoc(doc(db("kep"), "wtKontak", "TJ_628000000111"), kontak("kep", { toko: "TJ" }), { merge: true }));
  await assertFails(setDoc(doc(db("kep"), "wtKontak", "ARIFIN_999"), kontak("kep"), { merge: true }));
});

test("Pengguna: hanya admin yang mengelola, dan admin tidak bisa mematikan dirinya sendiri", async () => {
  const isi = (x = {}) => ({ nama: "Orang Baru", username: "orang.baru", peran: "staff", toko: ["TJ"], area: "", aktif: true, gantiPassword: true, masukTerakhir: 0, dibuatAt: T(), dibuatOleh: "Admin Uji", ...x });
  const ubah = (x = {}) => ({ diubahAt: T(), diubahOleh: "Admin Uji", ...x });
  await assertSucceeds(setDoc(doc(db("adm"), "wtPengguna", "n1"), isi()));
  await assertSucceeds(setDoc(doc(db("adm"), "wtPengguna", "n2"), isi({ peran: "manager", toko: ["TJ", "BW"], area: "Area 2" })));
  await assertFails(setDoc(doc(db("adm"), "wtPengguna", "n3"), isi({ gantiPassword: false })));
  await assertFails(setDoc(doc(db("adm"), "wtPengguna", "n3"), isi({ peran: "staff", toko: "ALL" })));
  await assertFails(setDoc(doc(db("adm"), "wtPengguna", "n3"), isi({ peran: "admin", toko: ["TJ"] })));
  await assertFails(setDoc(doc(db("adm"), "wtPengguna", "n3"), isi({ peran: "leader", toko: ["TJ", "BW"] })));
  await assertFails(setDoc(doc(db("adm"), "wtPengguna", "n3"), isi({ username: "Huruf Besar" })));
  await assertFails(setDoc(doc(db("adm"), "wtPengguna", "n3"), isi({ bonus: 1 })));
  for (const uid of ["mnj", "spv", "kep", "tim", "asing", "baru"]) {
    await assertFails(setDoc(doc(db(uid), "wtPengguna", "n4"), isi()));
    await assertFails(getDocs(collection(db(uid), "wtPengguna")));
    await assertFails(updateDoc(doc(db(uid), "wtPengguna", "tim"), ubah({ peran: "admin", toko: "ALL" })));
  }
  await assertFails(updateDoc(doc(db("tim"), "wtPengguna", "tim"), { peran: "admin" }));
  await assertFails(updateDoc(doc(db("tim"), "wtPengguna", "tim"), { toko: ["TJ"] }));
  await assertFails(setDoc(doc(db("asing"), "wtPengguna", "asing"), isi({ peran: "admin", toko: "ALL", gantiPassword: false })));
  await assertSucceeds(getDocs(collection(db("adm"), "wtPengguna")));
  await assertSucceeds(updateDoc(doc(db("adm"), "wtPengguna", "tim"), ubah({ nama: "Tim Uji 2", peran: "leader", toko: ["TJ"], area: "", aktif: true })));
  await assertSucceeds(updateDoc(doc(db("adm"), "wtPengguna", "lain"), ubah({ aktif: false })));
  await assertFails(updateDoc(doc(db("adm"), "wtPengguna", "kep"), ubah({ username: "ganti" })));
  await assertFails(updateDoc(doc(db("adm"), "wtPengguna", "adm"), ubah({ aktif: false })));
  await assertFails(updateDoc(doc(db("adm"), "wtPengguna", "adm"), ubah({ peran: "staff", toko: ["TJ"] })));
  await assertFails(deleteDoc(doc(db("adm"), "wtPengguna", "kep")));
  // pemilik akun
  await assertSucceeds(updateDoc(doc(db("baru"), "wtPengguna", "baru"), { gantiPassword: false }));
  await assertFails(updateDoc(doc(db("kep"), "wtPengguna", "kep"), { gantiPassword: true }));
  await assertSucceeds(updateDoc(doc(db("kep"), "wtPengguna", "kep"), { masukTerakhir: T() }));
  await assertFails(updateDoc(doc(db("mati"), "wtPengguna", "mati"), { masukTerakhir: T() }));
});

test("Admin pertama: hanya dengan kode yang benar, hanya sekali, tidak bisa setengah jalan", async () => {
  const buat = (uid, kode) => {
    const d = db(uid);
    const b = writeBatch(d);
    b.update(doc(d, "wtAwal", "admin"), { kode, uid, dipakai: true, at: T() });
    b.set(doc(d, "wtPengguna", uid), { nama: "Pemilik", username: "pemilik", peran: "admin", toko: "ALL", area: "", aktif: true, gantiPassword: false, masukTerakhir: T(), dibuatAt: T(), dibuatOleh: "Pemilik" });
    return b.commit();
  };
  await assertFails(buat("asing", "kode-yang-salah-sama-sekali"));
  await assertFails(updateDoc(doc(db("asing"), "wtAwal", "admin"), { kode: KODE, uid: "orang-lain", dipakai: true, at: T() }));
  await assertFails(updateDoc(doc(db("asing"), "wtAwal", "admin"), { hash: "0".repeat(64) }));
  await assertFails(getDoc(doc(db("asing"), "wtAwal", "admin")));
  await assertFails(getDoc(doc(db("adm"), "wtAwal", "admin")));
  await assertSucceeds(buat("pemilik", KODE));
  await assertSucceeds(getDocs(collection(db("pemilik"), "wtPengguna")));
  await assertFails(buat("asing", KODE));
  await assertFails(setDoc(doc(db("adm"), "wtAwal", "admin"), { hash: "0".repeat(64), dipakai: false }));
  await assertFails(deleteDoc(doc(db("adm"), "wtAwal", "admin")));
});

test("Toko dan pengaturan: semua akun aktif membaca, hanya admin yang mengubah", async () => {
  const t = (x = {}) => ({ kode: "MO1", nama: "Mini Outlet 1", pendek: "MO 1", area: "Area 1", warna: "#112233", urut: 11, aktif: true, jamBuka: "", jamTutup: "", diubahAt: T(), diubahOleh: "Admin Uji", ...x });
  await assertSucceeds(setDoc(doc(db("adm"), "wtToko", "MO1"), t()));
  await assertSucceeds(setDoc(doc(db("adm"), "wtToko", "MO1"), t({ jamBuka: "09:00", jamTutup: "18:00" })));
  await assertFails(setDoc(doc(db("adm"), "wtToko", "MO1"), t({ jamBuka: "09:00" })));
  await assertFails(setDoc(doc(db("adm"), "wtToko", "MO1"), t({ warna: "merah" })));
  await assertFails(setDoc(doc(db("adm"), "wtToko", "MO2"), t()));
  await assertFails(setDoc(doc(db("adm"), "wtToko", "MO1"), t({ diubahOleh: "Orang Lain" })));
  const s = (x = {}) => ({ ...structuredClone(SETELAN_AWAL), diubahAt: T(), diubahOleh: "Admin Uji", ...x });
  await assertSucceeds(setDoc(doc(db("adm"), "wtSetelan", "app"), s()));
  await assertFails(setDoc(doc(db("adm"), "wtSetelan", "app"), s({ slaMenit: 0 })));
  await assertFails(setDoc(doc(db("adm"), "wtSetelan", "app"), s({ jamBuka: "25:00" })));
  for (const uid of ["mnj", "spv", "kep", "tim"]) {
    await assertSucceeds(getDocs(collection(db(uid), "wtToko")));
    await assertSucceeds(getDoc(doc(db(uid), "wtSetelan", "app")));
    await assertFails(setDoc(doc(db(uid), "wtToko", "MO9"), t({ kode: "MO9", diubahOleh: orang[uid].nama })));
    await assertFails(deleteDoc(doc(db(uid), "wtToko", "TJ")));
    await assertFails(setDoc(doc(db(uid), "wtSetelan", "app"), s({ diubahOleh: orang[uid].nama })));
  }
  await assertSucceeds(deleteDoc(doc(db("adm"), "wtToko", "MO1")));
});

test("Perangkat, QR, dan perintah: menautkan hanya admin dan kepala toko itu", async () => {
  await assertSucceeds(getDocs(collection(db("adm"), "wtPerangkat")));
  await assertSucceeds(getDocs(collection(db("mnj"), "wtPerangkat")));
  for (const uid of ["spv", "kep", "tim"]) {
    await assertFails(getDocs(collection(db(uid), "wtPerangkat")));
    await assertSucceeds(getDoc(doc(db(uid), "wtPerangkat", "ARIFIN")));
    await assertSucceeds(getDoc(doc(db(uid), "wtPerangkat", "_penghubung")));
  }
  await assertFails(getDoc(doc(db("kep"), "wtPerangkat", "TJ")));
  await assertSucceeds(getDoc(doc(db("adm"), "wtTaut", "TJ")));
  await assertSucceeds(getDoc(doc(db("kep"), "wtTaut", "ARIFIN")));
  await assertFails(getDoc(doc(db("kep"), "wtTaut", "TJ")));
  for (const uid of ["mnj", "spv", "tim"]) await assertFails(getDoc(doc(db(uid), "wtTaut", "ARIFIN")));
  await assertFails(setDoc(doc(db("adm"), "wtPerangkat", "ARIFIN"), { status: "tersambung" }));

  const p = (uid, x) => ({ toko: "", status: "baru", uid, nama: orang[uid].nama, at: T(), ...x });
  let n = 0;
  const kirim = (uid, x) => setDoc(doc(db(uid), "wtPerintah", `p${++n}`), p(uid, x));
  for (const jenis of ["taut-qr", "batal-taut", "sambung", "putus"]) {
    await assertSucceeds(kirim("kep", { jenis, toko: "ARIFIN" }));
    await assertFails(kirim("kep", { jenis, toko: "TJ" }));
    for (const uid of ["mnj", "spv", "tim"]) await assertFails(kirim(uid, { jenis, toko: "ARIFIN" }));
  }
  await assertSucceeds(kirim("kep", { jenis: "taut-kode", toko: "ARIFIN", nomor: "6281234567890" }));
  await assertFails(kirim("kep", { jenis: "taut-kode", toko: "ARIFIN", nomor: "0812" }));
  await assertFails(kirim("kep", { jenis: "taut-kode", toko: "ARIFIN" }));
  await assertSucceeds(kirim("adm", { jenis: "hitung-ulang" }));
  await assertSucceeds(kirim("adm", { jenis: "grup" }));
  await assertSucceeds(kirim("adm", { jenis: "tes-laporan", ke: "manajemen", grup: "120363000000000000@g.us" }));
  await assertFails(kirim("adm", { jenis: "tes-laporan", ke: "manajemen", grup: "6281234567890" }));
  await assertSucceeds(kirim("adm", { jenis: "hapus-pengguna", sasaran: "tim-uji-1234" }));
  await assertFails(kirim("adm", { jenis: "hapus-pengguna", sasaran: "adm" }));
  await assertSucceeds(kirim("adm", { jenis: "sandi", sasaran: "tim-uji-1234", sandi: "sandi-uji-1" }));
  for (const uid of ["mnj", "kep", "tim"])
    for (const x of [{ jenis: "hitung-ulang" }, { jenis: "grup" }, { jenis: "hapus-pengguna", sasaran: "tim-uji-1234" }, { jenis: "sandi", sasaran: "tim-uji-1234", sandi: "sandi-uji-1" }]) await assertFails(kirim(uid, x));
  await assertFails(kirim("adm", { jenis: "matikan-server" }));
  await assertFails(setDoc(doc(db("adm"), "wtPerintah", "palsu"), p("adm", { jenis: "grup", status: "selesai" })));
  const milik = doc(db("kep"), "wtPerintah", "p1");
  await assertSucceeds(getDoc(milik));
  await assertFails(getDoc(doc(db("adm"), "wtPerintah", "p1")));
  await assertFails(getDocs(collection(db("adm"), "wtPerintah")));
  await assertFails(updateDoc(milik, { status: "selesai" }));
  await assertFails(deleteDoc(doc(db("tim"), "wtPerintah", "p1")));
  await assertSucceeds(deleteDoc(milik));
  await assertSucceeds(getDoc(milik)); // perintah yang sudah dihapus boleh dipantau tanpa galat
});

test("Laporan grup dan token: hanya admin, token tidak pernah bisa dibaca", async () => {
  const c = (x = {}) => ({ aktif: true, jadwal: "harian", jam: "17:30", grupManajemen: "120363000000000000@g.us", grupToko: { TJ: "120363000000000001@g.us" }, diubahAt: T(), diubahOleh: "Admin Uji", ...x });
  await assertSucceeds(setDoc(doc(db("adm"), "wtLaporan", "config"), c()));
  await assertFails(setDoc(doc(db("adm"), "wtLaporan", "config"), c({ grupManajemen: "6281234567890" })));
  await assertFails(setDoc(doc(db("adm"), "wtLaporan", "status"), { log: [] }));
  await assertSucceeds(setDoc(doc(db("adm"), "wtLaporan", "config"), { tokenAda: true }, { merge: true }));
  await assertSucceeds(setDoc(doc(db("adm"), "wtRahasia", "fonnte"), { token: "token-uji-1234", uid: "adm", at: T() }));
  await assertFails(getDoc(doc(db("adm"), "wtRahasia", "fonnte")));
  for (const uid of ["mnj", "spv", "kep", "tim"]) {
    await assertFails(getDoc(doc(db(uid), "wtLaporan", "config")));
    await assertFails(setDoc(doc(db(uid), "wtLaporan", "config"), c()));
    await assertFails(setDoc(doc(db(uid), "wtRahasia", "fonnte"), { token: "token-uji-1234", uid, at: T() }));
  }
});

test("Catatan aktivitas: hanya bisa ditambah atas nama sendiri", async () => {
  await assertSucceeds(setDoc(doc(db("tim"), "wtAudit", "b1"), audit("tim", { toko: "ARIFIN" })));
  await assertFails(setDoc(doc(db("tim"), "wtAudit", "b2"), audit("tim", { toko: "TJ" })));
  await assertFails(setDoc(doc(db("tim"), "wtAudit", "b2"), audit("tim", { nama: "Admin Uji" })));
  await assertFails(setDoc(doc(db("tim"), "wtAudit", "b2"), audit("tim", { peran: "admin" })));
  await assertFails(setDoc(doc(db("tim"), "wtAudit", "b2"), audit("tim", { at: new Date(0) })));
  await assertFails(updateDoc(doc(db("adm"), "wtAudit", "a"), { ringkas: "diubah" }));
  await assertFails(deleteDoc(doc(db("adm"), "wtAudit", "a")));
  const baca = (uid, ...q) => getDocs(query(collection(db(uid), "wtAudit"), ...q, limit(10)));
  await assertSucceeds(baca("adm"));
  await assertSucceeds(baca("mnj"));
  await assertSucceeds(baca("kep", where("toko", "==", "ARIFIN")));
  await assertFails(baca("kep"));
  await assertFails(baca("kep", where("toko", "==", "TJ")));
  await assertFails(baca("tim", where("toko", "==", "ARIFIN")));
});

test("Koleksi lain tertutup untuk semua orang", async () => {
  await assertFails(getDoc(doc(db("adm"), "lain", "x")));
  await assertFails(setDoc(doc(db("adm"), "lain", "x"), { a: 1 }));
});
