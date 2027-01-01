import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { LAPORAN_AWAL } from "../shared/defaults.mjs";
import { aturKunci, cariGrup, cukupVersi, kata, rapat, riwayatUbah, susun, pagiSekali, ringkasPagi } from "./laporan-grup.mjs";

const sidik = (t) => createHash("sha256").update(t).digest("hex");
const G = (n) => `12036300000000000${n}@g.us`;
// Nama contoh, bukan nama grup sungguhan.
const daftar = [
  { id: G(1), nama: "Contoh Leader Toko" },
  { id: G(2), nama: "Contoh 07 - Koordinator Toko 🎨" },
  { id: G(3), nama: "Contoh Pengumuman", tutup: true },
  { id: G(4), nama: "Koordinator Gudang 07" },
];
const minta = (x) => ({ persis: [sidik("contoh07koordinatortoko")], semuaKata: [[sidik("koordinator")], [sidik("07")]], ...x });

test("nama grup dicocokkan tanpa spasi, tanda baca, emoji, dan huruf besar", () => {
  assert.equal(rapat("Contoh 07 - Koordinator Toko 🎨"), "contoh07koordinatortoko");
  assert.deepEqual(kata("Contoh 07 - Koordinator Toko 🎨"), ["contoh", "07", "koordinator", "toko"]);
  assert.deepEqual(cariGrup(daftar, minta()).cocok.map((g) => g.id), [G(2)], "nama persis didahulukan walaupun dua grup memuat katanya");
  const lewatKata = cariGrup(daftar, minta({ persis: [] }));
  assert.deepEqual([lewatKata.cara, lewatKata.cocok.length], ["kata di namanya", 2]);
  assert.equal(cariGrup(daftar, { persis: [sidik("tidakada")] }).cocok.length, 0);
});

test("jam diganti dan grup ditambahkan di belakang grup yang sudah ada", () => {
  const lap = { ...LAPORAN_AWAL, jam: ["10:00", "14:00"], grupManajemen: G(1) };
  const r = susun(lap, daftar, { jam: ["12:00", "17:00"], tambahGrup: [minta()] });
  assert.deepEqual(r.baru, { jam: ["12:00", "17:00"], grupManajemen: G(1), grupTambahan: [G(2)] });
  assert.equal(r.ringkas, "Jam kirim 12.00 dan 17.00. Rekap semua toko ke Contoh Leader Toko dan Contoh 07 - Koordinator Toko 🎨");
  assert.ok(!r.kabar.join().includes("Contoh"), "nama grup tidak ikut ke log");
  // Dijalankan sekali lagi: tidak ada yang berubah.
  assert.deepEqual(susun({ ...lap, ...r.baru }, daftar, { jam: ["12:00", "17:00"], tambahGrup: [minta()] }).baru, {});
});

test("tidak memilih bila ragu: dua grup cocok, grup khusus admin, grup tidak ada, atau sudah lima grup", () => {
  const lap = { ...LAPORAN_AWAL, grupManajemen: G(1) };
  const tambah = (g, l = lap) => susun(l, daftar, { tambahGrup: [g] });
  assert.deepEqual(tambah(minta({ persis: [] })).baru, {});
  assert.match(tambah(minta({ persis: [] })).kabar[0], /2 grup cocok lewat kata di namanya, jadi tidak dipilih/);
  assert.deepEqual(tambah({ persis: [sidik("contohpengumuman")] }).baru, {});
  assert.match(tambah({ persis: [sidik("contohpengumuman")] }).kabar[0], /hanya admin grup/);
  assert.match(tambah({ persis: [sidik("lain")] }).kabar[0], /tidak ada di daftar grup nomor pengirim/);
  assert.match(tambah({ persis: [sidik("contohleadertoko")] }).kabar[0], /sudah menjadi tujuan rekap/);
  const penuh = { ...lap, grupTambahan: [5, 6, 7, 8].map(G) };
  assert.deepEqual(tambah(minta(), penuh).baru, {});
  assert.deepEqual(tambah(minta(), { ...LAPORAN_AWAL, grupManajemen: "" }).baru, { grupManajemen: G(2), grupTambahan: [] }, "belum ada grup: menjadi grup pertama");
  assert.throws(() => susun(lap, daftar, { jam: ["25:00"] }));
  assert.throws(() => susun({ ...lap, jadwal: "waktu" }, daftar, { jam: ["12:00"] }));
});

test("berkas permintaan: hanya sidik jari, tanpa nama grup", () => {
  const j = JSON.parse(readFileSync(new URL("./laporan-grup.json", import.meta.url), "utf8"));
  assert.equal(typeof j.terapkan, "boolean");
  assert.match(j.berlakuSampai, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(typeof j.oleh === "string" && j.oleh.length > 3);
  for (const g of j.tambahGrup) for (const s of [...g.persis, ...g.semuaKata.flat()]) assert.match(s, /^[0-9a-f]{64}$/);
});


test("riwayat perubahan: akun admin disebut dengan nomor urut, tanpa nama orang dan nama grup", () => {
  const t = (jam) => Date.parse(`2026-12-29T${jam}:00+07:00`);
  const pengguna = [
    { uid: "u2", peran: "admin", dibuat: 200 },
    { uid: "u1", peran: "admin", dibuat: 100 },
    { uid: "u3", peran: "penaut", dibuat: 50 },
  ];
  const audit = [
    { at: t("08:16"), uid: "u2", aksi: "Ubah laporan grup", nama: "Orang Kedua", ringkas: "Menyala, jam 09.00, 11.00, 14.00 dan 16.00, rekap semua toko ke Grup Rahasia 12.30 dan Grup Lain" },
    { at: t("09:07"), uid: "", aksi: "Ubah laporan grup", nama: "Alat", ringkas: "Jam kirim 12.00 dan 17.00" },
    { at: t("09:46"), uid: "u1", aksi: "Ubah laporan grup", nama: "Orang Pertama", ringkas: "Menyala, jam 09.00 dan 11.00, rekap semua toko ke Grup Rahasia" },
    { at: t("10:00"), uid: "u1", aksi: "Masuk", ringkas: "Lewat halaman login" },
    { at: t("10:30"), uid: "u9", aksi: "Ubah laporan grup", ringkas: "Laporan otomatis mati" },
  ];
  const baris = riwayatUbah(audit, pengguna);
  assert.deepEqual(baris, [
    "10.30 WIB lewat aplikasi oleh akun yang sekarang bukan admin",
    "09.46 WIB lewat aplikasi oleh akun admin ke-1 dari 2 (urutan dibuat), jam kirim 09.00 11.00",
    "09.07 WIB oleh alat ini, jam kirim 12.00 17.00",
    "08.16 WIB lewat aplikasi oleh akun admin ke-2 dari 2 (urutan dibuat), jam kirim 09.00 11.00 14.00 16.00",
  ]);
  assert.ok(!/Orang|Rahasia|Grup Lain|12\.30/.test(baris.join(" ")));
});

test("kunci laporan grup: dipasang untuk akun admin yang dibuat paling dulu, tanpa menyebut nama", () => {
  const pengguna = [
    { uid: "u2", peran: "admin", nama: "Orang Kedua", dibuat: 200 },
    { uid: "u1", peran: "admin", nama: "Orang Pertama", dibuat: 100 },
    { uid: "u0", peran: "admin", nama: "Sudah Dimatikan", dibuat: 10, aktif: false },
    { uid: "u3", peran: "penaut", nama: "Akun Toko", dibuat: 50 },
  ];
  assert.deepEqual(aturKunci("", null, pengguna), { aksi: "", kabar: "kunci laporan grup: tidak ada" });
  const pasang = aturKunci("admin-pertama", null, pengguna);
  assert.equal(pasang.aksi, "pasang");
  assert.equal(pasang.uid, "u1");
  assert.equal(aturKunci("admin-pertama", { uid: "u1" }, pengguna).aksi, "");
  assert.equal(aturKunci("admin-pertama", { uid: "u2" }, pengguna).uid, "u1");
  assert.equal(aturKunci("lepas", { uid: "u1" }, pengguna).aksi, "lepas");
  assert.equal(aturKunci("lepas", null, pengguna).aksi, "");
  // Tutup: tidak ada akun yang memegang kunci, termasuk admin pertama. Bisa dibuka lagi dengan admin-pertama atau lepas.
  const tutup = aturKunci("tutup", { uid: "u1" }, pengguna);
  assert.deepEqual([tutup.aksi, tutup.uid], ["tutup", "tertutup"]);
  assert.ok(!pengguna.some((u) => u.uid === tutup.uid));
  assert.equal(aturKunci("tutup", { uid: "tertutup" }, pengguna).aksi, "");
  assert.match(aturKunci("", { uid: "tertutup" }, pengguna).kabar, /tertutup untuk semua akun/);
  assert.equal(aturKunci("admin-pertama", { uid: "tertutup" }, pengguna).uid, "u1");
  assert.equal(aturKunci("lepas", { uid: "tertutup" }, pengguna).aksi, "lepas");
  assert.throws(() => aturKunci("siapa-saja", null, pengguna));
  assert.throws(() => aturKunci("admin-pertama", null, pengguna.filter((u) => u.peran !== "admin")));
  for (const x of [aturKunci("", { uid: "u2" }, pengguna), pasang, aturKunci("lepas", { uid: "u9" }, pengguna)]) assert.ok(!/Orang|Akun Toko|Dimatikan/.test(x.kabar), x.kabar);
});

test("rekap pagi sekali di luar jam tetapnya: hanya hari itu dan sebelum jamnya lewat, sesudah itu jam tetapnya dipasang lagi", () => {
  const t = (tanggal, jam) => Date.parse(`${tanggal}T${jam}:00+07:00`);
  const minta = { jam: ["12:00", "17:00"], jamPagi: "08:00", pagiSekali: { tanggal: "2027-01-01", jam: "10:30" } };
  assert.equal(pagiSekali(minta, t("2027-01-01", "10:27")), "10:30");
  assert.equal(pagiSekali(minta, t("2027-01-01", "10:30")), "", "jamnya sudah lewat: kembali ke jam tetap");
  assert.equal(pagiSekali(minta, t("2027-01-02", "09:00")), "", "besoknya tidak terulang");
  assert.equal(pagiSekali({ jamPagi: "08:00" }, t("2027-01-01", "10:27")), "");
  assert.throws(() => pagiSekali({ ...minta, pagiSekali: { tanggal: "2027-01-01", jam: "10.30" } }, t("2027-01-01", "10:27")), /tidak sah/);
  assert.throws(() => pagiSekali({ pagiSekali: minta.pagiSekali }, t("2027-01-01", "10:27")), /tidak sah/, "harus ada jam tetap untuk kembali");
  const lap = { ...LAPORAN_AWAL, grupManajemen: G(1), jam: ["12:00", "17:00"], jamPagi: "10:30" };
  assert.deepEqual(susun(lap, daftar, minta).baru, { jamPagi: "08:00" }, "dijalankan lagi sesudah terkirim: hanya jam rekap pagi yang kembali");
});

test("rekap pagi hari ini: hanya jam, jumlah grup, dan dengan atau tanpa gambar yang tercetak", () => {
  const at = (jam, tanggal = "2027-01-01") => Date.parse(`${tanggal}T${jam}:00+07:00`);
  const dua = { "2027-01-01_harian": { manajemen: at("10:29"), "manajemen-120363": at("10:29") } };
  const baris = (jam, teks, ok = true) => ({ at: at(jam), ok, teks: `Rekap pagi jam 10.29, Jumat, 1 Jan 2027: ${teks}` });
  assert.equal(ringkasPagi({}, "2027-01-01"), "Rekap pagi hari ini: belum dikirim");
  assert.equal(ringkasPagi({ log: [{ at: at("17:00", "2026-12-31"), ok: true, teks: "Laporan jam 17.00, Kamis, 31 Des 2026: 2 grup terkirim" }], terkirim: {} }, "2027-01-01"), "Rekap pagi hari ini: belum dikirim");
  assert.equal(ringkasPagi({ log: [baris("10:29", "2 grup terkirim")], terkirim: dua }, "2027-01-01"), "Rekap pagi hari ini: terkirim ke 2 grup jam 10.29, dengan gambar");
  assert.equal(ringkasPagi({ log: [baris("10:29", "2 grup terkirim. Gambar grafiknya tidak bisa dikirim, jadi yang terkirim teksnya saja")], terkirim: dua }, "2027-01-01"), "Rekap pagi hari ini: terkirim ke 2 grup jam 10.29, teks saja karena gambarnya tidak bisa dikirim");
  const sebagian = ringkasPagi({ log: [baris("10:29", "1 grup terkirim. Gagal ke Rekap pagi ke Grup Rahasia: Nomor pengirim bukan anggota. Dicoba lagi 5 menit lagi", false)], terkirim: { "2027-01-01_harian": { manajemen: at("10:29") } } }, "2027-01-01");
  assert.equal(sebagian, "Rekap pagi hari ini: terkirim ke 1 grup jam 10.29, dengan gambar, kiriman terakhirnya ada yang gagal");
  assert.equal(ringkasPagi({ log: [baris("10:29", "0 grup terkirim. Gagal ke Grup Rahasia: putus", false)], terkirim: {} }, "2027-01-01"), "Rekap pagi hari ini: belum sampai ke grup mana pun, kiriman terakhirnya ada yang gagal");
});

test("rekap pagi dengan grafik: dinyalakan, dimatikan, atau tidak disentuh", () => {
  const lap = { ...LAPORAN_AWAL, grupManajemen: G(1) };
  const nyala = susun(lap, daftar, { jamPagi: "08:00" });
  assert.deepEqual(nyala.baru, { jamPagi: "08:00" }, "jam kirim dan grup tidak ikut berubah");
  assert.deepEqual(nyala.kabar, ["rekap pagi dengan grafik dinyalakan jam 08:00"]);
  assert.equal(nyala.ringkas, "Rekap pagi dengan grafik jam 08.00");
  assert.deepEqual(susun({ ...lap, jamPagi: "08:00" }, daftar, { jamPagi: "08:00" }).baru, {}, "sudah menyala: tidak ditulis lagi");
  const mati = susun({ ...lap, jamPagi: "08:00" }, daftar, { jamPagi: "" });
  assert.deepEqual([mati.baru, mati.ringkas], [{ jamPagi: "" }, "Rekap pagi dengan grafik dimatikan"]);
  assert.deepEqual(susun({ ...lap, jamPagi: "08:00" }, daftar, { jam: ["12:00", "17:00"] }).baru, {}, "tidak disebut di permintaan: tidak disentuh");
  assert.throws(() => susun(lap, daftar, { jamPagi: "8 pagi" }), /Jam rekap pagi di permintaan tidak sah/);
  assert.deepEqual([cukupVersi("1.7.0+abc", [1, 7, 0]), cukupVersi("1.6.0+abc", [1, 7, 0]), cukupVersi("2.0.0", [1, 7, 0]), cukupVersi("", [1, 7, 0])], [true, false, true, false]);
  const isi = JSON.parse(readFileSync(new URL("./laporan-grup.json", import.meta.url), "utf8"));
  assert.equal(isi.jamPagi, "08:00", "permintaan pemilik 1 Jan 2027");
  assert.deepEqual(isi.jam, ["12:00", "17:00"], "jam 12.00 dan 17.00 tetap");
});
