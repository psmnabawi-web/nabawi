// Adaptor data untuk versi coba: semua data karangan, tersimpan di memori browser, tidak dikirim ke mana pun.
// Fungsinya sama persis dengan adaptor-firebase.js, jadi halaman tidak perlu tahu sedang memakai yang mana.
import { buatContoh, sekarang } from "./contoh.js";
import { hitungSesi, skorReview, hariIni } from "../../../shared/engine.mjs";
import { BAGIAN, KODE_PENGIRIM, LAPORAN_AWAL, LUAR } from "../../../shared/defaults.mjs";

const jeda = (ms) => new Promise((r) => setTimeout(r, ms));
const salinan = (x) => structuredClone(x);

export function adaptorContoh() {
  let db = buatContoh();
  let user = null;
  const taut = {};
  const saluran = new Map(); // nama -> Set(fn)
  const tonton = (nama, fn) => {
    if (!saluran.has(nama)) saluran.set(nama, new Set());
    saluran.get(nama).add(fn);
    queueMicrotask(fn);
    return () => saluran.get(nama).delete(fn);
  };
  const siar = (nama) => saluran.get(nama)?.forEach((fn) => fn());

  const bersama = () => user.peran === "penaut"; // akun toko: hanya nama toko dan status tautannya
  const pastikan = {}; // kode -> batas waktu menjawab "benar nomor ini?"

  const catat = (aksi, toko, ringkas) => {
    db.audit.unshift({ id: `a${Date.now()}${Math.random()}`, at: sekarang(), nama: user.nama, peran: user.peran, uid: user.uid, aksi, toko: toko || "", ringkas });
    siar("audit");
  };
  const ubahSesi = (id, data) => {
    const s = db.sesi.get(id);
    if (!s) throw new Error("Sesi tidak ditemukan.");
    Object.assign(s, data);
    siar("sesi");
    return s;
  };
  const saring = ({ toko, dari, sampai }) => {
    const kode = new Set(toko);
    return [...db.sesi.values()].filter((s) => kode.has(s.toko) && s.tanggal >= dari && s.tanggal <= sampai).map((s) => ({ ...s }));
  };

  // Chat baru masuk sesekali, supaya terlihat bahwa Beranda bergerak sendiri. Yang kedua dari toko lain, jadi masuk Internal, bukan Leads.
  const PESAN = [
    ["Yusuf", "Kak, cat tembok warna abu muda ada?"], ["IW Ujung Batu", "Cat pagar besi hitam di sana ada stok?", "628001111006"], ["Hamzah", "Bisa minta katalog warnanya kak"],
    ["Gita", "Harga cat dasar yang pail berapa?"], ["Prasetyo", "Kak pesanan saya jadi dikirim jam berapa?"],
  ];
  let ke = 0;
  const denyut = setInterval(() => {
    if (!user || ke >= PESAN.length) return;
    const pilihan = db.toko.filter((t) => t.aktif && db.perangkat[t.kode]?.status === "tersambung");
    const t = pilihan[(ke * 3 + 1) % pilihan.length];
    if (!t) return;
    const at = sekarang();
    const [nama, teks, nomor = `62800000900${ke}`] = PESAN[ke];
    const id = `${t.kode}_${nomor}_${at}`;
    const pesan = [{ id: "n1", arah: "masuk", tipe: "teks", teks, at }];
    db.chat.set(id, pesan);
    db.sesi.set(id, { id, toko: t.kode, kontak: `${t.kode}_${nomor}`, nomor, nama, namaWa: nama, kontakBaru: true, hasil: "", alasan: "", nilai: 0, catatan: "", kru: "", suhuManual: "", ditandaiOleh: "", ditandaiAt: 0, review: null, ...hitungSesi(pesan, t, db.setelan) });
    db.perangkat[t.kode].terakhirPesan = at;
    ke++;
    siar("sesi");
    siar("perangkat");
  }, 45e3);

  const api = {
    mode: "contoh",
    sekarang,
    mulai({ masuk }) {
      user = db.pengguna.find((u) => u.uid === "u-admin");
      queueMicrotask(() => masuk({ ...user }));
    },
    peranContoh: () => db.pengguna.filter((u) => ["u-admin", "u-mgr", "u-spv1", "u-l-ARIFIN", "u-l-PLAJU", "u-s-ARIFIN", "u-toko"].includes(u.uid)).map((u) => ({ ...u })),
    gantiPeranContoh(uid, masuk) {
      user = db.pengguna.find((u) => u.uid === uid);
      masuk({ ...user });
    },
    ulangContoh(masuk) {
      db = buatContoh();
      ke = 0;
      user = db.pengguna.find((u) => u.uid === user.uid) || db.pengguna[0];
      ["dasar", "sesi", "perangkat", "pengguna", "audit", "laporan", "grupInternal"].forEach(siar);
      masuk({ ...user });
    },
    tutup: () => clearInterval(denyut),
    async masuk() {},
    async keluar() {},
    async gantiSandi() {
      await jeda(300);
      catat("Ganti kata sandi", "", "Kata sandi sendiri");
    },

    tontonDasar: (fn) => tonton("dasar", () => fn({ toko: salinan(db.toko), setelan: bersama() ? {} : salinan(db.setelan), internal: bersama() ? { isi: {}, customer: {} } : salinan(db.internal) })),
    tontonSesi: (q, fn) => tonton("sesi", () => fn(saring(q))),
    async ambilSesi(q) {
      await jeda(120);
      return saring(q);
    },
    async riwayatKontak(s) {
      return [...db.sesi.values()].filter((x) => x.kontak === s.kontak && x.id !== s.id).sort((a, b) => b.mulai - a.mulai).slice(0, 10).map((x) => ({ ...x }));
    },
    async ambilChat(s) {
      await jeda(120);
      return salinan(db.chat.get(s.id) || []);
    },
    async simpanHasil(s, d) {
      await jeda(200);
      const baru = ubahSesi(s.id, { ...d, ditandaiOleh: d.hasil ? user.nama : "", ditandaiUid: user.uid, ditandaiAt: d.hasil ? sekarang() : 0 });
      catat("Tandai hasil", s.toko, `${s.nama || "Tanpa nama"}: ${d.ringkas}`);
      return { ...baru };
    },
    async simpanLuar(s, luar) {
      await jeda(200);
      const baru = ubahSesi(s.id, { luar, luarOleh: luar ? user.nama : "", luarUid: user.uid, luarAt: sekarang() });
      catat(luar ? "Tandai tidak perlu dibalas" : "Batalkan tanda tidak perlu dibalas", s.toko, `${s.nama || "Tanpa nama"}${luar ? `: ${LUAR[luar]}` : ""}`);
      return { ...baru };
    },
    async simpanReview(s, d) {
      await jeda(200);
      const review = { item: d.item, skor: skorReview(d.item, db.setelan), catatan: d.catatan, oleh: user.nama, uid: user.uid, at: sekarang() };
      const baru = ubahSesi(s.id, { review, kru: d.kru });
      catat("Review chat", s.toko, `${s.nama || "Tanpa nama"}: skor ${review.skor}`);
      return { ...baru };
    },

    /** Satu tanda berlaku untuk nomor itu di semua toko. jenis: "internal", "customer", atau "" untuk menghapus tanda. */
    async tandaiNomor({ nomor, nama = "", toko = "" }, { jenis, bagian = "lain", tokoAsal = "" }) {
      await jeda(150);
      const cap = { nama, oleh: user.nama, at: sekarang() };
      delete db.internal.isi[nomor];
      delete db.internal.customer[nomor];
      if (jenis === "internal") db.internal.isi[nomor] = { ...cap, bagian, toko: tokoAsal };
      if (jenis === "customer") db.internal.customer[nomor] = cap;
      siar("dasar");
      catat({ internal: "Tandai internal", customer: "Tandai customer" }[jenis] || "Hapus tanda nomor", toko, `${nama || "Tanpa nama"} (…${nomor.slice(-4)})${jenis === "internal" ? `: ${BAGIAN[bagian]}` : ""}`);
    },
    async imporInternal(daftar) {
      await jeda(300);
      for (const x of daftar) {
        delete db.internal.customer[x.nomor];
        db.internal.isi[x.nomor] = { nama: x.nama, bagian: x.bagian, toko: x.toko, oleh: user.nama, at: sekarang() };
      }
      siar("dasar");
      catat("Impor nomor internal", "", `${daftar.length} nomor`);
    },
    tontonGrupInternal: (fn) => tonton("grupInternal", () => fn({ daftar: db.grupInternal.map(({ nomor, ...g }) => ({ ...salinan(g), anggota: nomor.length + 3 })), pilihan: { ...db.pilihanGrup } })),
    async pilihGrup(g, ya) {
      await jeda(200);
      db.pilihanGrup[g.id] = ya;
      const dipakai = db.grupInternal.filter((x) => db.pilihanGrup[x.id] ?? x.otomatis);
      db.internal.grup = Object.fromEntries(dipakai.flatMap((x) => x.nomor.map((n) => [n, x.nama])));
      siar("grupInternal");
      siar("dasar");
      catat("Ubah grup internal", "", `${g.nama}: ${ya ? "internal" : "bukan internal"}`);
    },

    tontonPerangkat: (kode, fn) =>
      tonton("perangkat", () => fn({ perangkat: Object.fromEntries((user.toko === "ALL" ? [...kode, KODE_PENGIRIM] : kode).filter((k) => db.perangkat[k]).map((k) => [k, { ...db.perangkat[k] }])), penghubung: { at: sekarang(), versi: "contoh", mulai: sekarang() - 9 * 24 * 3600e3 } })),
    tontonTaut: (kode, fn) => tonton(`taut-${kode}`, () => fn(taut[kode] ? { ...taut[kode] } : null)),
    async perintah(jenis, d = {}) {
      const { toko } = d;
      const pengirim = toko === KODE_PENGIRIM;
      const catatWa = (aksi, ringkas) => catat(aksi, pengirim ? "" : toko, pengirim ? `Nomor pengirim laporan. ${ringkas}` : ringkas);
      const p = toko && (db.perangkat[toko] ||= { status: "belum" });
      const setel = (x) => {
        Object.assign(p, x);
        siar("perangkat");
      };
      const selesaiDicek = () => {
        clearTimeout(pastikan[toko]);
        delete pastikan[toko];
        setel({ pastikanSampai: 0 });
      };
      if (jenis === "taut-benar") {
        await jeda(300);
        selesaiDicek();
        catat("Pastikan nomor toko", toko, "Nomornya benar");
        return { ok: true };
      }
      if (jenis === "taut-salah") {
        await jeda(500);
        selesaiDicek();
        setel({ status: "belum", nomor: "", nama: "", galat: "" });
        catat("Lepas tautan WhatsApp", toko, "Salah pilih toko");
        return { ok: true };
      }
      if (jenis === "taut-qr" || jenis === "taut-kode") {
        const tahan = bersama() ? 10 * 60e3 : 0;
        catatWa("Tautkan WhatsApp", jenis === "taut-qr" ? "Lewat QR" : "Lewat kode");
        setel({ status: "menyambung", galat: "" });
        await jeda(700);
        taut[toko] = jenis === "taut-qr" ? { qr: `DATA CONTOH WA Tracking Inti Warna, bukan QR asli (${toko})`, at: sekarang() } : { kode: "CNTH-1234", at: sekarang() };
        setel({ status: jenis === "taut-qr" ? "tunggu-qr" : "tunggu-kode" });
        siar(`taut-${toko}`);
        setTimeout(() => {
          if (!taut[toko]) return;
          delete taut[toko];
          siar(`taut-${toko}`);
          const t = db.toko.find((x) => x.kode === toko);
          setel({ status: "tersambung", nomor: pengirim ? "628001119999" : `62800111${1000 + (t?.urut || 0)}`, nama: pengirim ? "Laporan Inti Warna" : t?.nama, sejak: sekarang(), galat: "", pastikanSampai: tahan ? sekarang() + tahan : 0 });
          if (tahan) pastikan[toko] = setTimeout(selesaiDicek, tahan);
          if (pengirim) siar("laporan");
        }, 9000);
        return { ok: true };
      }
      if (jenis === "batal-taut") {
        delete taut[toko];
        siar(`taut-${toko}`);
        setel({ status: "belum", galat: "" });
        return { ok: true };
      }
      if (jenis === "sambung") {
        setel({ status: "menyambung", galat: "" });
        await jeda(1400);
        setel({ status: "tersambung", sejak: sekarang(), galat: "" });
        catatWa("Sambung ulang WhatsApp", "Berhasil");
        return { ok: true };
      }
      if (jenis === "putus") {
        await jeda(600);
        setel({ status: "belum", nomor: "", galat: "" });
        catatWa("Putuskan WhatsApp", "Perangkat dilepas");
        return { ok: true };
      }
      if (jenis === "hitung-ulang") {
        await jeda(900);
        let n = 0;
        for (const s of db.sesi.values()) {
          const t = db.toko.find((x) => x.kode === s.toko);
          Object.assign(s, hitungSesi(db.chat.get(s.id), t, db.setelan));
          n++;
        }
        siar("sesi");
        catat("Hitung ulang", "", `${n} sesi`);
        return { ok: true, n };
      }
      return { ok: true };
    },

    async simpanSetelan(setelan, ringkas) {
      await jeda(200);
      db.setelan = salinan(setelan);
      siar("dasar");
      catat("Ubah pengaturan", "", ringkas);
    },
    async simpanToko(t, baru) {
      await jeda(200);
      const i = db.toko.findIndex((x) => x.kode === t.kode);
      if (baru && i >= 0) throw new Error(`Kode ${t.kode} sudah dipakai.`);
      if (i >= 0) db.toko[i] = salinan(t);
      else {
        db.toko.push(salinan(t));
        db.perangkat[t.kode] = { status: "belum" };
      }
      siar("dasar");
      siar("perangkat");
      catat(baru ? "Tambah toko" : "Ubah toko", t.kode, t.nama);
    },
    async hapusToko(t) {
      if ([...db.sesi.values()].some((s) => s.toko === t.kode)) throw new Error("Toko ini sudah punya data chat. Nonaktifkan saja supaya riwayatnya tetap ada.");
      db.toko = db.toko.filter((x) => x.kode !== t.kode);
      delete db.perangkat[t.kode];
      siar("dasar");
      siar("perangkat");
      catat("Hapus toko", t.kode, t.nama);
    },

    tontonPengguna: (fn) => tonton("pengguna", () => fn(salinan(db.pengguna))),
    async tambahPengguna(d) {
      await jeda(250);
      if (db.pengguna.some((u) => u.username === d.username)) throw new Error(`Username ${d.username} sudah dipakai.`);
      const { sandi, ...isi } = d;
      void sandi;
      db.pengguna.push({ ...isi, uid: `u-${Date.now()}-${db.pengguna.length}`, aktif: true, gantiPassword: d.peran !== "penaut", masukTerakhir: 0 });
      siar("pengguna");
      catat("Tambah pengguna", "", `${d.nama} (${d.username})`);
    },
    async ubahPengguna(uid, d, ringkas) {
      await jeda(200);
      Object.assign(db.pengguna.find((u) => u.uid === uid), d);
      siar("pengguna");
      catat("Ubah pengguna", "", ringkas);
    },
    async hapusPengguna(u) {
      await jeda(300);
      db.pengguna = db.pengguna.filter((x) => x.uid !== u.uid);
      siar("pengguna");
      catat("Hapus pengguna", "", `${u.nama} (${u.username})`);
    },
    async resetSandi(u) {
      await jeda(400);
      Object.assign(db.pengguna.find((x) => x.uid === u.uid), { gantiPassword: u.peran !== "penaut" });
      siar("pengguna");
      catat("Reset kata sandi", "", `${u.nama} (${u.username})`);
    },

    async ambilAudit({ toko, dari, sampai }) {
      await jeda(120);
      const semua = user.toko === "ALL" && !toko;
      const kode = new Set(toko || (user.toko === "ALL" ? [] : user.toko));
      return db.audit.filter((a) => (semua || kode.has(a.toko)) && hariIni(a.at) >= dari && hariIni(a.at) <= sampai).map((a) => ({ ...a }));
    },
    async catat(aksi, toko, ringkas) {
      catat(aksi, toko, ringkas);
    },

    tontonLaporan: (fn) => tonton("laporan", () => fn({ ...salinan(LAPORAN_AWAL), ...salinan(db.laporan), pernahDisimpan: true, kunci: null, grup: salinan(db.grup) })),
    async simpanLaporan({ ringkas, ...cfg }) {
      await jeda(200);
      Object.assign(db.laporan, salinan(cfg));
      siar("laporan");
      catat("Ubah laporan grup", "", ringkas);
    },
    async simpanToken() {
      await jeda(200);
      db.laporan.tokenAda = true;
      siar("laporan");
      catat("Ganti token Fonnte", "", "Token baru disimpan");
    },
    async ambilGrup() {
      await jeda(700);
      siar("laporan");
      return db.grup.length;
    },
    async tesLaporan({ grup, nama }) {
      await jeda(900);
      db.laporan.log.unshift({ at: sekarang(), ok: true, teks: `Tes kirim ke ${nama || grup} (contoh, tidak benar-benar dikirim)` });
      siar("laporan");
    },
  };
  return api;
}
