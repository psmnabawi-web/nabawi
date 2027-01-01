// Uji aturan akses Firestore. Jalankan dari folder aplikasi:
//   npx firebase emulators:exec --only firestore --project demo-wa-iw "npm --prefix firebase test"
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, setLogLevel, updateDoc, where, writeBatch } from "firebase/firestore";
import { SETELAN_AWAL, TOKO_AWAL } from "../../shared/defaults.mjs";

setLogLevel("silent");
const KODE = "kode-rahasia-sekali-pakai-123456";
let env;
const T = () => serverTimestamp();

const orang = {
  adm: { nama: "Admin Uji", username: "admin.uji", peran: "admin", toko: "ALL" },
  adm2: { nama: "Admin Kedua", username: "admin.dua", peran: "admin", toko: "ALL" },
  mnj: { nama: "Manajemen Uji", username: "mnj.uji", peran: "manager", toko: "ALL" },
  spv: { nama: "SPV Uji", username: "spv.uji", peran: "manager", toko: ["ARIFIN", "TJ"] },
  kep: { nama: "Kepala Uji", username: "kep.uji", peran: "leader", toko: ["ARIFIN"] },
  tim: { nama: "Tim Uji", username: "tim.uji", peran: "staff", toko: ["ARIFIN"] },
  lain: { nama: "Tim Lain", username: "lain.uji", peran: "staff", toko: ["TJ"] },
  toko: { nama: "Akun Toko", username: "toko.iw", peran: "penaut", toko: [] },
  tokoMati: { nama: "Akun Toko", username: "toko.lama", peran: "penaut", toko: [], aktif: false },
  mati: { nama: "Nonaktif", username: "mati.uji", peran: "leader", toko: ["ARIFIN"], aktif: false },
  baru: { nama: "Belum Ganti", username: "baru.uji", peran: "leader", toko: ["ARIFIN"], gantiPassword: true },
};
const profil = (x) => ({ area: "", aktif: true, gantiPassword: false, masukTerakhir: 0, dibuatOleh: "Uji", ...x });
const sesi = (toko, nomor = "628000000111") => ({ toko, kontak: `${toko}_${nomor}`, nomor, nama: "Customer Uji", tanggal: "2026-12-01", mulai: 1 });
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
    b.set(doc(d, "wtInternal", "otomatis"), { tokoIw: { 628000000222: "TJ" }, grup: {}, multi: {} });
    b.set(doc(d, "wtInternal", "grup"), { daftar: [] });
    b.set(doc(d, "wtKontak", "ARIFIN_628000000111"), { toko: "ARIFIN", nomor: "628000000111" });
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
  for (const uid of [null, "asing", "mati", "baru", "tokoMati"]) {
    const d = db(uid);
    for (const [k, id] of [["wtSesi", "A1"], ["wtChat", "A1"], ["wtToko", "ARIFIN"], ["wtSetelan", "app"], ["wtPerangkat", "ARIFIN"], ["wtPerangkat", "_penghubung"], ["wtTaut", "ARIFIN"], ["wtAwal", "admin"], ["wtRahasia", "fonnte"], ["wtLaporan", "config"], ["wtAudit", "a"], ["wtInternal", "manual"], ["wtInternal", "otomatis"], ["wtInternal", "grup"]])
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

test("Review: tim toko hanya melihat", async () => {
  for (const uid of ["adm", "mnj", "spv", "kep"]) await assertSucceeds(updateDoc(doc(db(uid), "wtSesi", "A1"), ulasan(uid)));
  await assertFails(updateDoc(doc(db("tim"), "wtSesi", "A1"), ulasan("tim")));
  await assertFails(updateDoc(doc(db("kep"), "wtSesi", "T1"), ulasan("kep")));
  await assertFails(updateDoc(doc(db("kep"), "wtSesi", "A1"), ulasan("kep", { oleh: "Admin Uji" })));
  await assertFails(updateDoc(doc(db("kep"), "wtSesi", "A1"), ulasan("kep", { skor: 101 })));
  // Jenis customer atau internal tidak bisa dititipkan di chatnya, hanya lewat daftar nomor.
  await assertFails(updateDoc(doc(db("adm"), "wtSesi", "A1"), { jenis: "internal" }));
  for (const uid of ["adm", "kep", "tim"]) {
    await assertFails(getDoc(doc(db(uid), "wtKontak", "ARIFIN_628000000111")));
    await assertFails(setDoc(doc(db(uid), "wtKontak", "ARIFIN_628000000111"), { toko: "ARIFIN" }));
  }
});

test("Tidak perlu dibalas lagi: kepala toko ke atas, hanya tokonya, alasan dari daftar, nama tidak bisa dipalsukan", async () => {
  const luar = (uid, x = {}) => ({ luar: "telepon", luarOleh: orang[uid]?.nama || "", luarUid: uid, luarAt: T(), ...x });
  for (const uid of ["adm", "mnj", "spv", "kep"]) await assertSucceeds(updateDoc(doc(db(uid), "wtSesi", "A1"), luar(uid)));
  await assertFails(updateDoc(doc(db("tim"), "wtSesi", "A1"), luar("tim")));
  await assertFails(updateDoc(doc(db("toko"), "wtSesi", "A1"), luar("toko")));
  await assertFails(updateDoc(doc(db("kep"), "wtSesi", "T1"), luar("kep")));
  const s = doc(db("kep"), "wtSesi", "A1");
  await assertFails(updateDoc(s, luar("kep", { luar: "malas" })));
  await assertFails(updateDoc(s, luar("kep", { luarOleh: "Admin Uji" })));
  await assertFails(updateDoc(s, luar("kep", { luarUid: "adm" })));
  await assertFails(updateDoc(s, luar("kep", { luarAt: new Date(0) })));
  await assertFails(updateDoc(s, { ...luar("kep"), menunggu: false }));
  await assertFails(updateDoc(s, { ...luar("kep"), respon: 1 }));
  await assertFails(updateDoc(s, luar("kep", { luar: "", luarOleh: "Kepala Uji" })));
  for (const k of ["datang", "tokoLain", "lain"]) await assertSucceeds(updateDoc(s, luar("kep", { luar: k })));
  await assertSucceeds(updateDoc(s, luar("kep", { luar: "", luarOleh: "" })));
});

test("Nomor internal: satu nomor sekali tulis, atas nama sendiri, tim toko hanya membaca", async () => {
  const [N1, N2] = ["628000000111", "628000000333"];
  const cap = (uid, x = {}) => ({ diubahAt: T(), diubahOleh: orang[uid].nama, diubahUid: uid, ...x });
  const dalam = (uid, x = {}) => ({ nama: "Budi", bagian: "scm", toko: "", oleh: orang[uid].nama, at: T(), ...x });
  const tulis = (uid, x) => setDoc(doc(db(uid), "wtInternal", "manual"), x, { merge: true });
  const internal = (uid, n, x = {}, y = {}) => tulis(uid, { isi: { [n]: dalam(uid, x) }, customer: { [n]: deleteField() }, terakhir: n, ...cap(uid, y) });
  const customer = (uid, n) => tulis(uid, { customer: { [n]: { nama: "Budi", oleh: orang[uid].nama, at: T() } }, isi: { [n]: deleteField() }, terakhir: n, ...cap(uid) });
  const baca = async () => { let x; await env.withSecurityRulesDisabled(async (c) => { x = (await getDoc(doc(c.firestore(), "wtInternal", "manual"))).data(); }); return x; };

  // Dokumennya belum ada: tanda pertama membuatnya.
  await assertFails(internal("tim", N1));
  await assertFails(customer("tim", N1));
  await assertSucceeds(internal("kep", N1));
  await assertSucceeds(internal("spv", N2, { bagian: "toko", toko: "TJ" }));
  assert.deepEqual(Object.keys((await baca()).isi).sort(), [N1, N2]);
  // Dipindah ke customer: hilang dari internal, nomor lain tidak tersentuh.
  await assertSucceeds(customer("mnj", N1));
  let x = await baca();
  assert.deepEqual([Object.keys(x.isi), Object.keys(x.customer)], [[N2], [N1]]);
  await assertSucceeds(internal("adm", N1, { bagian: "gudang" }));
  await assertSucceeds(tulis("kep", { isi: { [N1]: deleteField() }, customer: { [N1]: deleteField() }, terakhir: N1, ...cap("kep") }));
  x = await baca();
  assert.deepEqual([Object.keys(x.isi), Object.keys(x.customer)], [[N2], []]);
  await assertSucceeds(internal("kep", "lid123456789"));

  // Tidak bisa: menyentuh nomor lain, memalsukan nama, bagian asal, nomor asal, dobel, atau mengganti seluruh daftar.
  await assertFails(tulis("kep", { isi: { [N1]: dalam("kep"), [N2]: deleteField() }, terakhir: N1, ...cap("kep") }));
  await assertFails(internal("kep", N1, { oleh: "Admin Uji" }));
  await assertFails(internal("kep", N1, {}, { diubahOleh: "Admin Uji" }));
  await assertFails(internal("kep", N1, { bagian: "bos" }));
  await assertFails(internal("kep", N1, { at: new Date(0) }));
  await assertFails(internal("kep", N1, { bonus: 1 }));
  await assertFails(internal("kep", "0812"));
  await assertFails(tulis("kep", { isi: { [N1]: dalam("kep") }, customer: { [N1]: { nama: "", oleh: "Kepala Uji", at: T() } }, terakhir: N1, ...cap("kep") }));
  await assertFails(setDoc(doc(db("kep"), "wtInternal", "manual"), { isi: {}, customer: {}, terakhir: "impor", ...cap("kep") }));
  await assertFails(deleteDoc(doc(db("adm"), "wtInternal", "manual")));
  // Impor banyak nomor sekaligus hanya admin.
  const banyak = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`6281${String(1e8 + i)}`, dalam("adm")]));
  await assertSucceeds(tulis("adm", { isi: banyak, terakhir: "impor", ...cap("adm") }));
  await assertSucceeds(internal("kep", N1)); // tetap bisa menandai satu nomor saat daftarnya sudah panjang
  await assertFails(tulis("mnj", { isi: { [N1]: dalam("mnj"), 628000000444: dalam("mnj") }, terakhir: "impor", ...cap("mnj") }));

  // Membaca: semua akun aktif, karena pemilahnya jalan di layar masing-masing. Daftar grup hanya admin.
  for (const uid of ["adm", "mnj", "spv", "kep", "tim"]) for (const id of ["manual", "otomatis"]) await assertSucceeds(getDoc(doc(db(uid), "wtInternal", id)));
  await assertSucceeds(getDoc(doc(db("adm"), "wtInternal", "grup")));
  await assertSucceeds(getDoc(doc(db("adm"), "wtInternal", "pilihanGrup")));
  for (const uid of ["mnj", "kep", "tim"]) await assertFails(getDoc(doc(db(uid), "wtInternal", "grup")));
  await assertFails(getDocs(collection(db("adm"), "wtInternal")));
  // Yang ditulis penghubung tidak bisa diubah dari aplikasi, bahkan oleh admin.
  await assertFails(setDoc(doc(db("adm"), "wtInternal", "otomatis"), { tokoIw: {} }));
  await assertFails(setDoc(doc(db("adm"), "wtInternal", "grup"), { daftar: [] }));
  const grup = (uid, y = {}) => setDoc(doc(db(uid), "wtInternal", "pilihanGrup"), { isi: { "120363000000000001@g.us": false }, diubahAt: T(), diubahOleh: orang[uid].nama, ...y }, { merge: true });
  await assertSucceeds(grup("adm"));
  await assertFails(grup("adm", { diubahOleh: "Orang Lain" }));
  for (const uid of ["mnj", "kep", "tim"]) await assertFails(grup(uid));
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
  // Nomor pengirim laporan: hanya admin yang menautkan, dan hanya admin yang melihat QR-nya.
  await assertSucceeds(getDoc(doc(db("adm"), "wtTaut", "_pengirim")));
  for (const uid of ["mnj", "spv", "kep", "tim"]) await assertFails(getDoc(doc(db(uid), "wtTaut", "_pengirim")));
  for (const uid of ["spv", "kep", "tim"]) await assertFails(getDoc(doc(db(uid), "wtPerangkat", "_pengirim")));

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
  for (const jenis of ["taut-qr", "batal-taut", "sambung", "putus"]) {
    await assertSucceeds(kirim("adm", { jenis, toko: "_pengirim" }));
    for (const uid of ["mnj", "spv", "kep", "tim"]) await assertFails(kirim(uid, { jenis, toko: "_pengirim" }));
  }
  await assertSucceeds(kirim("adm", { jenis: "taut-kode", toko: "_pengirim", nomor: "6281234567890" }));
  await assertFails(kirim("adm", { jenis: "taut-qr", toko: "_penghubung" }));
  await assertSucceeds(kirim("adm", { jenis: "hitung-ulang" }));
  await assertSucceeds(kirim("adm", { jenis: "grup" }));
  await assertSucceeds(kirim("adm", { jenis: "grup", lewat: "fonnte" }));
  await assertFails(kirim("adm", { jenis: "grup", lewat: "sms" }));
  await assertSucceeds(kirim("adm", { jenis: "tes-laporan", ke: "manajemen", grup: "120363000000000000@g.us", lewat: "nomor", nilai: true }));
  await assertFails(kirim("adm", { jenis: "tes-laporan", ke: "manajemen", grup: "120363000000000000@g.us", nilai: "ya" }));
  await assertSucceeds(kirim("adm", { jenis: "tes-laporan", ke: "manajemen", grup: "120363000000000000@g.us" }));
  await assertFails(kirim("adm", { jenis: "tes-laporan", ke: "manajemen", grup: "6281234567890" }));
  // Tes rekap pagi dengan grafik: tujuan "pagi", selain itu hanya rekap semua toko atau kode toko.
  await assertSucceeds(kirim("adm", { jenis: "tes-laporan", ke: "pagi", grup: "120363000000000000@g.us" }));
  await assertFails(kirim("adm", { jenis: "tes-laporan", ke: "sore", grup: "120363000000000000@g.us" }));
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

test("Akun toko: menautkan semua toko, tetapi chat, leads, angka, dan pengaturan tertutup", async () => {
  const d = db("toko");
  // Yang dibutuhkan halamannya.
  await assertSucceeds(getDoc(doc(d, "wtPengguna", "toko")));
  await assertSucceeds(updateDoc(doc(d, "wtPengguna", "toko"), { masukTerakhir: T() }));
  await assertSucceeds(getDocs(collection(d, "wtToko")));
  await assertSucceeds(getDoc(doc(d, "wtPerangkat", "_penghubung")));
  for (const { kode } of TOKO_AWAL) for (const k of ["wtPerangkat", "wtTaut"]) await assertSucceeds(getDoc(doc(d, k, kode)));
  // Selain itu tertutup, juga dokumen yang tidak ada, karena jawabannya sudah memberi tahu sesuatu.
  for (const [k, id] of [["wtSesi", "A1"], ["wtSesi", "tidak-ada"], ["wtChat", "A1"], ["wtChat", "tidak-ada"], ["wtKontak", "ARIFIN_628000000111"], ["wtInternal", "manual"], ["wtInternal", "otomatis"], ["wtInternal", "grup"], ["wtInternal", "pilihanGrup"], ["wtSetelan", "app"], ["wtLaporan", "config"], ["wtLaporan", "status"], ["wtRahasia", "fonnte"], ["wtAwal", "admin"], ["wtAudit", "a"], ["wtPengguna", "adm"], ["wtPerangkat", "_pengirim"], ["wtTaut", "_pengirim"]])
    await assertFails(getDoc(doc(d, k, id)));
  for (const k of ["wtSesi", "wtChat", "wtKontak", "wtInternal", "wtSetelan", "wtPengguna", "wtPerangkat", "wtTaut", "wtPerintah", "wtLaporan", "wtAudit"]) {
    await assertFails(getDocs(collection(d, k)));
    await assertFails(getDocs(query(collection(d, k), where("toko", "==", "ARIFIN"))));
  }
  await assertFails(updateDoc(doc(d, "wtSesi", "A1"), hasil("toko")));
  await assertFails(updateDoc(doc(d, "wtSesi", "A1"), ulasan("toko")));
  await assertFails(setDoc(doc(d, "wtInternal", "manual"), { isi: {}, terakhir: "628000000111", diubahAt: T(), diubahOleh: "Akun Toko", diubahUid: "toko" }, { merge: true }));
  await assertFails(updateDoc(doc(d, "wtToko", "ARIFIN"), { nama: "Diubah", diubahAt: T(), diubahOleh: "Akun Toko" }));
  await assertFails(setDoc(doc(d, "wtPerangkat", "TJ"), { status: "tersambung" }));
  await assertFails(setDoc(doc(d, "wtTaut", "TJ"), { qr: "palsu" }));

  let n = 0;
  const kirim = (uid, x) => setDoc(doc(db(uid), "wtPerintah", `q${++n}`), { toko: "", status: "baru", uid, nama: orang[uid].nama, at: T(), ...x });
  for (const jenis of ["taut-qr", "batal-taut", "sambung", "taut-benar", "taut-salah"]) {
    for (const toko of ["ARIFIN", "TJ"]) await assertSucceeds(kirim("toko", { jenis, toko }));
    for (const toko of ["_pengirim", "_penghubung", ""]) await assertFails(kirim("toko", { jenis, toko }));
    await assertFails(kirim("tokoMati", { jenis, toko: "TJ" }));
  }
  await assertSucceeds(kirim("toko", { jenis: "taut-kode", toko: "TJ", nomor: "6281234567890" }));
  await assertFails(kirim("toko", { jenis: "taut-kode", toko: "TJ", nomor: "0812" }));
  await assertFails(kirim("toko", { jenis: "taut-kode", toko: "TJ" }));
  await assertFails(kirim("toko", { jenis: "taut-qr", toko: "TJ", nama: "Admin Uji" }));
  await assertFails(kirim("toko", { jenis: "taut-qr", toko: "TJ", uid: "adm" }));
  for (const x of [{ jenis: "putus", toko: "TJ" }, { jenis: "hitung-ulang" }, { jenis: "grup" }, { jenis: "hapus-pengguna", sasaran: "tim-uji-1234" }, { jenis: "sandi", sasaran: "tim-uji-1234", sandi: "sandi-uji-1" }, { jenis: "tes-laporan", ke: "manajemen", grup: "120363000000000000@g.us" }])
    await assertFails(kirim("toko", x));
  // Menjawab "benar toko ini?" hanya untuk sambungan yang dibuat akun toko.
  for (const uid of ["adm", "kep"]) for (const jenis of ["taut-benar", "taut-salah"]) await assertFails(kirim(uid, { jenis, toko: "ARIFIN" }));

  await assertSucceeds(setDoc(doc(d, "wtAudit", "k1"), audit("toko", { toko: "TJ", aksi: "Tautkan WhatsApp" })));
  await assertFails(setDoc(doc(d, "wtAudit", "k2"), audit("toko", { nama: "Admin Uji" })));
});

test("Membuat dan mengubah akun toko: hanya admin, dan tidak bisa menjadi peran lain", async () => {
  const isi = (x = {}) => ({ nama: "Akun Toko", username: "toko.iw", peran: "penaut", toko: [], area: "", aktif: true, gantiPassword: false, masukTerakhir: 0, dibuatAt: T(), dibuatOleh: "Admin Uji", ...x });
  const ubah = (x = {}) => ({ diubahAt: T(), diubahOleh: "Admin Uji", ...x });
  await assertSucceeds(setDoc(doc(db("adm"), "wtPengguna", "b1"), isi()));
  for (const x of [{ gantiPassword: true }, { toko: "ALL" }, { toko: ["TJ"] }, { sandiAt: "kapan saja" }]) await assertFails(setDoc(doc(db("adm"), "wtPengguna", "b2"), isi(x)));
  for (const uid of ["mnj", "kep", "tim", "toko", "asing"]) await assertFails(setDoc(doc(db(uid), "wtPengguna", "b3"), isi()));
  // Kata sandinya diketahui banyak orang, jadi hak aksesnya tidak bisa dinaikkan. Begitu juga sebaliknya.
  await assertFails(updateDoc(doc(db("adm"), "wtPengguna", "toko"), ubah({ peran: "admin", toko: "ALL" })));
  await assertFails(updateDoc(doc(db("adm"), "wtPengguna", "toko"), ubah({ peran: "leader", toko: ["TJ"] })));
  await assertFails(updateDoc(doc(db("adm"), "wtPengguna", "tim"), ubah({ peran: "penaut", toko: [] })));
  await assertSucceeds(updateDoc(doc(db("adm"), "wtPengguna", "toko"), ubah({ nama: "Akun Toko IW", aktif: false })));
  await assertFails(updateDoc(doc(db("toko"), "wtPengguna", "toko"), { masukTerakhir: T() })); // sudah dimatikan
  await assertSucceeds(updateDoc(doc(db("adm"), "wtPengguna", "toko"), ubah({ aktif: true })));
  for (const x of [{ peran: "admin", toko: "ALL" }, { toko: ["TJ"] }, { gantiPassword: true }, { sandiAt: 0 }, { nama: "Diganti" }]) await assertFails(updateDoc(doc(db("toko"), "wtPengguna", "toko"), x));
});

test("Laporan grup dan token: hanya admin, token tidak pernah bisa dibaca", async () => {
  const c = (x = {}) => ({ aktif: true, jadwal: "harian", jam: "17:30", grupManajemen: "120363000000000000@g.us", grupToko: { TJ: "120363000000000001@g.us" }, diubahAt: T(), diubahOleh: "Admin Uji", ...x });
  await assertSucceeds(setDoc(doc(db("adm"), "wtLaporan", "config"), c()));
  await assertSucceeds(setDoc(doc(db("adm"), "wtLaporan", "config"), c({ lewat: "nomor", nilai: false, jam: ["10:00", "14:00"] })));
  const G = (n) => `12036300000000000${n}@g.us`;
  for (const x of [[], [G(2)], [G(2), G(3), G(4), G(5)]]) await assertSucceeds(setDoc(doc(db("adm"), "wtLaporan", "config"), c({ grupTambahan: x })));
  for (const x of [G(2), [G(2), "6281234567890"], [G(2), `${G(3)},x`], [G(2), 7], [""], [G(2), G(3), G(4), G(5), G(6)], { a: G(2) }])
    await assertFails(setDoc(doc(db("adm"), "wtLaporan", "config"), c({ grupTambahan: x })));
  for (const x of [{ grupManajemen: "6281234567890" }, { jam: [] }, { jam: ["10:00", "25:00"] }, { jam: ["10:00", "14:00,15"] }, { jam: ["08:00", "10:00", "12:00", "14:00", "16:00"] }, { jam: [10] }, { lewat: "sms" }, { nilai: 1 }, { asing: true }])
    await assertFails(setDoc(doc(db("adm"), "wtLaporan", "config"), c(x)));
  // Rekap pagi dengan grafik: satu jam, atau kosong bila tidak dikirim.
  for (const x of ["08:00", ""]) await assertSucceeds(setDoc(doc(db("adm"), "wtLaporan", "config"), c({ jamPagi: x })));
  for (const x of ["8.00", "25:00", ["08:00"], true]) await assertFails(setDoc(doc(db("adm"), "wtLaporan", "config"), c({ jamPagi: x })));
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

test("Laporan grup dikunci: hanya akun pemegang kunci yang bisa mengubah, kuncinya tidak bisa disentuh dari aplikasi", async () => {
  const c = (x = {}) => ({ aktif: true, jadwal: "harian", jam: ["12:00", "17:00"], grupManajemen: "120363000000000000@g.us", grupToko: {}, diubahAt: T(), diubahOleh: "Admin Uji", ...x });
  const kunci = (isi) => env.withSecurityRulesDisabled((k) => (isi ? setDoc(doc(k.firestore(), "wtLaporan", "kunci"), isi) : deleteDoc(doc(k.firestore(), "wtLaporan", "kunci"))));
  // Tanpa kunci: kedua admin bisa menyimpan, seperti biasa.
  await assertSucceeds(setDoc(doc(db("adm2"), "wtLaporan", "config"), c({ jam: ["09:00", "11:00", "14:00", "16:00"] })));
  await kunci({ uid: "adm", nama: "Admin Uji", at: new Date() });
  await assertSucceeds(getDoc(doc(db("adm2"), "wtLaporan", "kunci"))); // admin lain boleh tahu siapa pemegangnya
  await assertSucceeds(getDoc(doc(db("adm2"), "wtLaporan", "config")));
  await assertFails(setDoc(doc(db("adm2"), "wtLaporan", "config"), c({ jam: ["09:00", "11:00", "14:00", "16:00"] })));
  await assertFails(setDoc(doc(db("adm2"), "wtLaporan", "config"), { tokenAda: true }, { merge: true }));
  await assertSucceeds(setDoc(doc(db("adm"), "wtLaporan", "config"), c()));
  // Kuncinya sendiri: tidak bisa dibuat, diganti, atau dihapus dari aplikasi, juga oleh pemegangnya.
  for (const uid of ["adm", "adm2"]) {
    await assertFails(setDoc(doc(db(uid), "wtLaporan", "kunci"), { uid, nama: "x", at: new Date() }));
    await assertFails(deleteDoc(doc(db(uid), "wtLaporan", "kunci")));
  }
  for (const uid of ["mnj", "kep", "tim"]) await assertFails(getDoc(doc(db(uid), "wtLaporan", "kunci")));
  // Ditutup untuk semua akun: uid di kunci bukan akun mana pun, jadi admin mana pun tidak bisa menyimpan. Membacanya tetap bisa.
  await kunci({ uid: "tertutup", nama: "pemilik aplikasi, untuk semua akun", at: new Date() });
  for (const uid of ["adm", "adm2"]) {
    await assertFails(setDoc(doc(db(uid), "wtLaporan", "config"), c({ jam: ["09:00", "11:00", "14:00", "16:00"] })));
    await assertFails(setDoc(doc(db(uid), "wtLaporan", "config"), { tokenAda: true }, { merge: true }));
    await assertFails(deleteDoc(doc(db(uid), "wtLaporan", "kunci")));
    await assertSucceeds(getDoc(doc(db(uid), "wtLaporan", "config")));
  }
  await kunci(null);
  await assertSucceeds(setDoc(doc(db("adm2"), "wtLaporan", "config"), c()));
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
