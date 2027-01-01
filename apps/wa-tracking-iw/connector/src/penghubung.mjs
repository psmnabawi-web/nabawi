// Penghubung WhatsApp WA Tracking Inti Warna: satu program yang menyala terus di satu mesin.
// Menyambungkan 1 nomor per toko, membaca chat, menyusun sesi, menjalankan perintah dari aplikasi, dan mengirim laporan ke grup
// dari satu nomor lain yang khusus untuk itu.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FieldValue } from "firebase-admin/firestore";
import { KODE_PENGIRIM, LAPORAN_AWAL, SETELAN_AWAL } from "../../shared/defaults.mjs";
import { VERSI_ANGKA, wib } from "../../shared/engine.mjs";
import { Alur } from "./alur.mjs";
import { buatCatatan } from "./catat.mjs";
import { Tolak, ms } from "./galat.mjs";
import { Gudang, sambungFirebase } from "./gudang.mjs";
import { DaftarInternal } from "./internal.mjs";
import { BukuKontak } from "./kontak.mjs";
import { Laporan } from "./laporan.mjs";
import { Pengirim } from "./pengirim.mjs";
import { Perangkat } from "./perangkat.mjs";
import { Perintah } from "./perintah.mjs";

const baca = (jalur) => readFileSync(new URL(jalur, import.meta.url), "utf8").trim();
const berkasVersi = new URL("../../versi.txt", import.meta.url); // ditulis saat kodenya dipasang di mesin
/** Misalnya 1.0.0+a3136cdc671e, supaya terlihat kode mana yang sedang menyala. */
export const VERSI = JSON.parse(baca("../package.json")).version + (existsSync(berkasVersi) ? `+${baca(berkasVersi)}` : "");

const MENIT = 60e3;
const HARI = 24 * 3600e3;
const LEPAS_GILIRAN = 5 * MENIT; // penghubung yang diam selama ini dianggap mati, dan mesin lain boleh menggantikannya
const PASTIKAN = 10 * MENIT; // waktu yang diberikan ke toko untuk melihat nomornya benar, sebelum chatnya mulai dicatat
const JEDA_CHAT_TERAKHIR = 10 * MENIT; // jam "chat terakhir" di aplikasi cukup diperbarui sesekali, supaya hemat kuota

/** Tanda pengenal mesin ini, supaya dua penghubung tidak menulis ke data yang sama. */
function tandaMesin(folder) {
  const berkas = join(folder, "mesin.txt");
  if (!existsSync(berkas)) writeFileSync(berkas, randomUUID(), { mode: 0o600 });
  return readFileSync(berkas, "utf8").trim();
}

/**
 * Menyalakan penghubung. Hasilnya { tutup, … }.
 * env: FIREBASE_PROJECT (wajib), DATA_DIR (tempat tautan WhatsApp), KUNCI_FIREBASE (berkas kunci, hanya bila tidak jalan di Google Cloud).
 * sambungan, panggilFonnte, fotoUji, dan waktu hanya diisi saat pengujian. saatMati dipanggil bila penghubung harus dinyalakan ulang dari awal.
 */
export async function jalankan({ env = process.env, sambungan, panggilFonnte, fotoUji, catat = buatCatatan({ level: env.LOG_LEVEL || "info" }), waktu = {}, saatMati = () => {} } = {}) {
  const w = { denyut: 2 * MENIT, menit: MENIT, ulangi: MENIT / 2, antarToko: 1500, internal: 4000, tulis: 3000, pastikan: PASTIKAN, ...waktu };
  const folder = env.DATA_DIR || "data";
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const { db, auth } = sambungFirebase({ proyek: env.FIREBASE_PROJECT, kunci: env.KUNCI_FIREBASE });
  const mesin = tandaMesin(folder);
  const mulai = Date.now();

  /* ---------- hanya satu penghubung yang boleh menyala ---------- */
  const hub = db.collection("wtPerangkat").doc("_penghubung");
  let angka = 0; // VERSI_ANGKA yang sudah dihitung untuk chat lama, lihat lengkapiAngka
  // Ya atau tidak saja, untuk pemeriksaan: sejak menyala, adakah panggilan masuk yang terbaca, yang terbaca diangkat, dan catatan panggilan di chat.
  let kabarTelepon = () => ({ masuk: false, diangkat: false, catatan: false, akhir: [] });
  // Ya atau tidak saja: gambar rekap pagi bisa dibuat di mesin ini, bisa diunggah dari nomor pengirim, dan rekap kemarin bisa disusun dan muat di satu foto. null = belum diuji.
  let kabarGambar = () => ({ buat: null, unggah: null, isi: null, muat: null });
  const lapor = () =>
    db.runTransaction(async (t) => {
      const x = (await t.get(hub)).data() || {};
      if (x.mesin && x.mesin !== mesin && Date.now() - ms(x.at) < LEPAS_GILIRAN) throw new Error("Penghubung lain masih menyala di mesin yang berbeda. Matikan salah satunya.");
      angka = Math.max(angka, Number(x.angka) || 0);
      t.set(hub, { at: Date.now(), versi: VERSI, mulai, mesin, angka, telepon: kabarTelepon(), gambar: kabarGambar() });
      return ms(x.at);
    });
  const terakhirHidup = await lapor();
  catat.info({ versi: VERSI, proyek: env.FIREBASE_PROJECT }, "penghubung menyala");

  /* ---------- keadaan ---------- */
  let setelan = structuredClone(SETELAN_AWAL);
  let berhenti = null;
  const toko = new Map();
  const pengguna = new Map();
  const perangkat = new Map(); // kode -> Perangkat, dan KODE_PENGIRIM -> Pengirim
  kabarTelepon = () => {
    const ada = (apa) => [...perangkat.values()].some((p) => (p.telepon?.[apa] || 0) > 0);
    const akhir = [...new Set([...perangkat.values()].flatMap((p) => [...(p.alasanSelesai || [])]))].sort().slice(0, 8);
    return { masuk: ada("masuk"), diangkat: ada("diangkat"), catatan: ada("catatan"), akhir };
  };
  const keadaan = {}; // kode -> isi wtPerangkat
  const dinyalakan = new Set();
  const kruToko = new Map(); // kode -> nama depan orang toko itu
  const lepas = [];
  const jadwal = [];
  const berkasGagal = join(folder, "pesan-tertunda.json");

  const buku = (kode) => perangkat.get(kode)?.buku;
  const namaToko = (kode) => toko.get(kode)?.nama || kode;
  const aktif = (kode) => toko.has(kode) && toko.get(kode).aktif !== false;

  const gudang = new Gudang(db, { catat, berkasTunda: join(folder, "tulisan-tertunda.json"), jeda: w.tulis });
  const internal = new DaftarInternal({ db, catat, setelan: () => setelan, namaToko: () => Object.fromEntries([...toko].map(([k, t]) => [k, t.nama])), jeda: w.internal });
  const alur = new Alur({
    gudang, catat,
    setelan: () => setelan,
    toko: (kode) => toko.get(kode),
    kru: (kode) => kruToko.get(kode) || [],
    nama: (kode, nomor) => buku(kode)?.nama(nomor) || { nama: "", namaWa: "" },
    pernahChat: (kode, nomor) => !!buku(kode)?.pernahChat(nomor),
    saatNomor: (nomor, jumlahToko, jumlahChat) => {
      internal.aturBanyak(nomor, jumlahToko);
      internal.aturSering(nomor, jumlahChat);
    },
  });
  const laporan = new Laporan({
    db, catat,
    setelan: () => setelan,
    toko: () => [...toko.values()].sort((a, b) => (a.urut || 0) - (b.urut || 0)),
    perangkat: () => keadaan,
    daftar: () => internal.untukKenali(),
    pengirim: () => alat(KODE_PENGIRIM),
    sebelumBaca: () => gudang.kuras({ paksa: true }),
    ...(panggilFonnte ? { panggil: panggilFonnte } : {}),
    ...(w.antarGrup === undefined ? {} : { tidur: () => new Promise((ya) => setTimeout(ya, w.antarGrup)) }),
    ...(fotoUji ? { foto: fotoUji } : {}),
  });
  kabarGambar = () => ({ ...laporan.gambarSiap });

  /* ---------- menulis status dan QR, berurutan per toko ---------- */
  const antreTulis = new Map();
  const tulisUrut = (kode, kerja, ket) => {
    const p = (antreTulis.get(kode) || Promise.resolve()).then(kerja).catch((e) => catat.warn({ toko: kode, err: e }, `${ket} belum tersimpan`));
    antreTulis.set(kode, p);
  };
  function aturStatus(kode, isi) {
    const lama = keadaan[kode] || {};
    const baru = { ...isi };
    // Pertanyaan "benar toko ini?" hilang begitu statusnya berubah, dijawab, atau penghubung dinyalakan ulang.
    if (lama.pastikanSampai && !isi.pastikanSampai) baru.pastikanSampai = 0;
    if (Object.entries(baru).every(([k, v]) => lama[k] === v)) return; // setiap tulisan dibaca semua layar yang terbuka
    if ((isi.status && isi.status !== lama.status) || (isi.nomor && isi.nomor !== lama.nomor)) baru.sejak = Date.now();
    keadaan[kode] = { ...lama, ...baru };
    tulisUrut(kode, () => gudang.tulisPerangkat(kode, baru), "status perangkat");
  }
  function catatChatTerakhir(kode, daftar) {
    const at = daftar.reduce((a, x) => Math.max(a, x.pesan.at), 0);
    const lama = keadaan[kode]?.terakhirPesan || 0;
    if (at < lama + (lama ? JEDA_CHAT_TERAKHIR : 0)) return;
    keadaan[kode] = { ...(keadaan[kode] || {}), terakhirPesan: at };
    gudang.simpanPerangkat(kode, { terakhirPesan: at });
  }

  /* ---------- perangkat WhatsApp ---------- */
  /** Toko lain, atau nomor pengirim, yang sudah memakai nomor ini. */
  function pemakaiNomor(kode, kunci) {
    for (const [k, q] of perangkat) if (k !== kode && q.adaTautan() && [keadaan[k]?.nomor, ...q.sendiri].some((n) => n && kunci.includes(n))) return k;
    return "";
  }
  function alat(kode) {
    if (perangkat.has(kode)) return perangkat.get(kode);
    const umum = {
      folder, catat, ...(sambungan ? { sambungan } : {}), waktu: w.perangkat,
      saatStatus: (isi) => aturStatus(kode, isi),
      saatTaut: (isi) => tulisUrut(kode, () => gudang.tulisTaut(kode, isi && { ...isi, at: Date.now() }), "kode tautan"),
    };
    const p = kode === KODE_PENGIRIM ? alatPengirim(umum) : alatToko(kode, umum);
    perangkat.set(kode, p);
    return p;
  }
  const alatPengirim = (umum) =>
    new Pengirim({
      ...umum,
      saatNomor: ({ nomor, lid }) => {
        const kunci = [nomor, lid].filter(Boolean);
        const lain = pemakaiNomor(KODE_PENGIRIM, kunci);
        if (lain) return `Nomor ini nomor WhatsApp toko ${namaToko(lain)}. Pakai nomor lain yang khusus untuk mengirim laporan.`;
        internal.aturPengirim(kunci);
        return "";
      },
      saatGrup: (daftar) => laporan.simpanGrup(daftar),
    });
  const alatToko = (kode, umum) =>
    new Perangkat(kode, {
      ...umum,
      buku: new BukuKontak({
        berkas: join(folder, `kontak-${kode}.json`), catat,
        saatGanti: (n) => alur.gantiNama(kode, n).catch((e) => catat.warn({ toko: kode, err: e }, "nama kontak belum diperbarui")),
      }),
      saatPesan: async (daftar) => {
        catatChatTerakhir(kode, daftar);
        await alur.terima(kode, daftar);
      },
      saatLama: async (nomor) => {
        for (const n of nomor) buku(kode).tandaiPernahChat(n);
        await alur.tandaiLama(kode, nomor);
      },
      saatNomor: ({ nomor, lid, sementara }) => {
        const kunci = [nomor, lid].filter(Boolean);
        const lain = pemakaiNomor(kode, kunci);
        if (lain === KODE_PENGIRIM) return "Nomor ini dipakai untuk mengirim laporan ke grup. Pakai nomor WhatsApp milik toko.";
        if (lain) return `Nomor ini sudah dipakai ${namaToko(lain)}. Satu nomor hanya untuk satu toko.`;
        if (!sementara) internal.aturNomorToko(kode, kunci);
        return "";
      },
      saatGrup: (daftar) => internal.aturGrup(kode, daftar),
    });
  /** Menyambung dan memutus satu toko dikerjakan satu per satu, walaupun perintahnya datang bersamaan. */
  const giliran = new Map();
  const bergiliran = (kode, kerja) => {
    const p = (giliran.get(kode) || Promise.resolve()).then(kerja);
    giliran.set(kode, p.catch(() => {}));
    return p;
  };
  const sebutan = (kode) => (kode === KODE_PENGIRIM ? "Nomor pengirim laporan" : "WhatsApp toko ini");
  const sambungkan = (kode) => bergiliran(kode, () => (berhenti ? undefined : alat(kode).mulai({ riwayatHari: setelan.riwayatHari })));
  async function sesuaikanToko() {
    for (const kode of toko.keys()) {
      if (!aktif(kode)) {
        // Toko dinonaktifkan: berhenti membaca, tautannya tetap disimpan.
        if (dinyalakan.delete(kode)) bergiliran(kode, () => alat(kode).berhenti()).catch((e) => catat.warn({ toko: kode, err: e }, "belum berhenti"));
      } else if (!dinyalakan.has(kode)) {
        dinyalakan.add(kode);
        if (!alat(kode).adaTautan()) continue;
        sambungkan(kode).catch((e) => catat.error({ toko: kode, err: e }, "gagal menyambung"));
        await new Promise((ya) => setTimeout(ya, w.antarToko));
      }
    }
  }
  function lepasToko(kode) {
    dinyalakan.delete(kode);
    if (!perangkat.has(kode)) return;
    bergiliran(kode, async () => {
      await perangkat.get(kode).putuskan("belum");
      perangkat.delete(kode);
      delete keadaan[kode];
      tulisUrut(kode, () => db.collection("wtPerangkat").doc(kode).delete(), "status perangkat");
    }).catch((e) => catat.warn({ toko: kode, err: e }, "toko belum dilepas"));
  }

  /* ---------- perintah dari aplikasi ---------- */
  let sedangHitung = false;
  const akun = (uid) => db.collection("wtPengguna").doc(uid);
  const tidakAda = (e) => e.code === "auth/user-not-found";
  const bersama = (uid) => pengguna.get(uid)?.peran === "penaut"; // akun toko, dipakai di banyak HP sekaligus
  async function tautkan(kode, { uid, nomor: nomorKode = "" }) {
    const p = alat(kode);
    if (p.hidup) throw new Tolak(bersama(uid) ? "WhatsApp toko ini sudah tersambung, tidak perlu ditautkan lagi." : `${sebutan(kode)} sudah tersambung. Putuskan dulu bila mau mengganti nomor.`);
    // Tautan yang masih berlaku tetapi sedang terputus tidak boleh terbuang oleh orang yang salah pilih toko.
    if (bersama(uid) && p.adaTautan() && !p.sedangTaut()) throw new Tolak("WhatsApp toko ini sudah pernah ditautkan dan sedang menyambung ulang. Pastikan HP toko menyala dan ada internet. Kalau nomornya diganti, minta admin menekan Putuskan dulu.");
    await p.mulai({ tautBaru: true, nomorKode, riwayatHari: setelan.riwayatHari, tahan: bersama(uid) ? w.pastikan : 0 });
  }
  const perintah = new Perintah({
    db, catat,
    orang: (uid) => pengguna.get(uid),
    toko: (kode) => toko.get(kode),
    kerja: {
      "taut-qr": ({ toko: k, uid }) => bergiliran(k, () => tautkan(k, { uid })),
      "taut-kode": ({ toko: k, uid, nomor }) => bergiliran(k, () => tautkan(k, { uid, nomor })),
      "taut-benar": ({ toko: k }) => bergiliran(k, () => alat(k).pastikan()),
      "taut-salah": ({ toko: k }) =>
        bergiliran(k, () => {
          if (!alat(k).perluDipastikan()) throw new Tolak("WhatsApp toko ini sudah dipastikan. Kalau nomornya salah, minta admin menekan Putuskan di menu WhatsApp Toko.");
          return alat(k).putuskan("belum");
        }),
      "batal-taut": ({ toko: k }) => bergiliran(k, () => (alat(k).sedangTaut() && !alat(k).hidup ? alat(k).lepas("belum") : undefined)),
      sambung: ({ toko: k }) =>
        bergiliran(k, () => {
          if (alat(k).hidup) return undefined;
          if (!alat(k).adaTautan()) throw new Tolak(`${sebutan(k)} belum ditautkan. Tekan Tautkan.`);
          return alat(k).mulai({ riwayatHari: setelan.riwayatHari });
        }),
      putus: ({ toko: k }) => bergiliran(k, () => alat(k).putuskan("belum")),
      "hitung-ulang": async () => {
        if (sedangHitung) throw new Tolak("Hitung ulang masih berjalan. Tunggu sampai selesai.");
        sedangHitung = true;
        try {
          return { n: await alur.hitungUlang() };
        } finally {
          sedangHitung = false;
        }
      },
      grup: async (p) => ({ n: await laporan.ambilGrup(p) }),
      "tes-laporan": (p) => laporan.tes(p),
      sandi: async ({ sasaran, sandi, nama }) => {
        if (!pengguna.has(sasaran)) throw new Tolak("Akunnya tidak ditemukan.");
        await auth.updateUser(sasaran, { password: sandi }).catch((e) => Promise.reject(tidakAda(e) ? new Tolak("Akunnya tidak ditemukan.") : e));
        await auth.revokeRefreshTokens(sasaran);
        // Akun toko langsung dipakai lagi dengan kata sandi barunya. sandiAt membuat HP yang masih masuk keluar sendiri.
        await akun(sasaran).update({ ...(bersama(sasaran) ? { sandiAt: Date.now() } : { gantiPassword: true }), diubahAt: FieldValue.serverTimestamp(), diubahOleh: nama });
      },
      "hapus-pengguna": async ({ sasaran }) => {
        if (!pengguna.has(sasaran)) throw new Tolak("Akunnya tidak ditemukan.");
        await auth.deleteUser(sasaran).catch((e) => (tidakAda(e) ? undefined : Promise.reject(e)));
        await akun(sasaran).delete();
      },
    },
  });

  /* ---------- memantau database ---------- */
  function mati(alasan, e) {
    if (berhenti) return;
    catat.error({ err: e }, alasan);
    saatMati(alasan);
  }
  /** Selesai setelah isi pertamanya diterima. Putus sebentar disambung lagi sendiri oleh pustaka Firestore. */
  const pantau = (sumber, saat) =>
    new Promise((ya, tidak) => {
      let siap = false;
      lepas.push(
        sumber.onSnapshot(
          (s) => {
            if (berhenti) return;
            try {
              saat(s);
            } catch (e) {
              catat.error({ err: e }, "perubahan data tidak bisa dipakai");
            }
            siap = true;
            ya();
          },
          (e) => (siap ? mati("pemantau database berhenti", e) : tidak(e)),
        ),
      );
    });
  let siapToko = false;
  const kol = (x) => db.collection(x);
  try {
    await Promise.all([
      internal.muat(),
      laporan.muat(),
      kol("wtPerangkat").get().then((s) => s.docs.forEach((d) => d.id !== "_penghubung" && (keadaan[d.id] = d.data()))),
      // QR yang tertinggal waktu penghubung mati sudah tidak berlaku.
      kol("wtTaut").get().then((s) => Promise.all(s.docs.map((d) => d.ref.delete()))),
      pantau(kol("wtSetelan").doc("app"), (d) => {
        setelan = { ...structuredClone(SETELAN_AWAL), ...(d.data() || {}) };
        internal.simpanNanti();
      }),
      pantau(kol("wtPengguna"), (s) => {
        for (const c of s.docChanges()) c.type === "removed" ? pengguna.delete(c.doc.id) : pengguna.set(c.doc.id, c.doc.data());
        kruToko.clear();
        for (const o of pengguna.values()) {
          if (o.aktif !== true || !["leader", "staff"].includes(o.peran) || !Array.isArray(o.toko)) continue;
          const depan = String(o.nama || "").trim().split(/\s+/)[0];
          if (/^[A-Za-z]{2,20}$/.test(depan)) for (const k of o.toko) kruToko.set(k, [...(kruToko.get(k) || []), depan]);
        }
      }),
      pantau(kol("wtInternal").doc("manual"), (d) => (internal.manual = { isi: d.data()?.isi || {}, customer: d.data()?.customer || {} })),
      pantau(kol("wtInternal").doc("pilihanGrup"), (d) => {
        internal.pilihan = d.data()?.isi || {};
        internal.simpanNanti();
      }),
      pantau(kol("wtLaporan").doc("config"), (d) => {
        const x = d.data() || {};
        laporan.config = { ...LAPORAN_AWAL, ...x, diubahAt: ms(x.diubahAt) };
      }),
      pantau(kol("wtToko"), (s) => {
        for (const c of s.docChanges()) {
          if (c.type !== "removed") toko.set(c.doc.id, { ...c.doc.data(), kode: c.doc.id });
          else if (toko.delete(c.doc.id)) lepasToko(c.doc.id);
        }
        if (siapToko) sesuaikanToko().catch((e) => catat.error({ err: e }, "daftar toko"));
      }),
    ]);
    const n = await alur.muat(terakhirHidup);
    if (existsSync(berkasGagal)) {
      try {
        alur.gagal = JSON.parse(readFileSync(berkasGagal, "utf8"));
      } catch (e) {
        catat.error({ err: e }, "berkas pesan tertunda rusak, dilewati");
      }
      rmSync(berkasGagal, { force: true });
    }
    for (const kode of [...toko.keys(), KODE_PENGIRIM]) {
      const { status } = keadaan[kode] || {};
      if (!status || alat(kode).adaTautan() || ["belum", "dikeluarkan", "kendala"].includes(status)) continue;
      const pernah = ["tersambung", "menyambung-ulang"].includes(status);
      aturStatus(kode, { status: "belum", nomor: "", nama: "", galat: pernah ? "Tautannya tidak ada di mesin penghubung yang sekarang. Tautkan lagi." : "" });
    }
    siapToko = true;
    if (alat(KODE_PENGIRIM).adaTautan()) sambungkan(KODE_PENGIRIM).catch((e) => catat.error({ toko: KODE_PENGIRIM, err: e }, "gagal menyambung"));
    await sesuaikanToko();
    await pantau(kol("wtPerintah").where("status", "==", "baru"), (s) => s.docChanges().forEach((c) => c.type === "added" && perintah.terima(c.doc.ref)));
    const tertaut = [...perangkat].filter(([k, p]) => k !== KODE_PENGIRIM && p.adaTautan()).length;
    catat.info({ toko: toko.size, tertaut, pengirim: alat(KODE_PENGIRIM).adaTautan(), sesi: n }, "penghubung siap");
  } catch (e) {
    lepas.forEach((f) => f());
    await gudang.tutup();
    throw e;
  }

  /* ---------- pekerjaan berkala ---------- */
  function berkala(jeda, nama, kerja) {
    let jalan = false;
    const t = setInterval(async () => {
      if (jalan || berhenti) return;
      jalan = true;
      try {
        await kerja();
      } catch (e) {
        catat.error({ err: e }, `gagal: ${nama}`);
      } finally {
        jalan = false;
      }
    }, jeda);
    jadwal.push(t);
  }
  berkala(w.denyut, "lapor menyala", () => lapor().catch((e) => (/Penghubung lain/.test(e.message) ? mati(e.message, e) : Promise.reject(e))));
  berkala(w.menit, "laporan grup", async () => {
    await laporan.cek();
    await laporan.ujiGambar();
  });
  let tahan = 0;
  berkala(w.ulangi, "pesan yang tertunda", async () => {
    if (!alur.gagal.length || Date.now() < tahan) return;
    const sebelum = alur.gagal.length;
    await alur.ulangi();
    // Database masih menolak: jangan dicoba terus-menerus.
    if (alur.gagal.length >= sebelum) tahan = Date.now() + 5 * MENIT;
  });
  let harian = "";
  /** Sekali sehari jam 3 pagi, dan sekali sesaat setelah menyala: hapus isi chat lama, dokumen perintah lama, dan hitung lagi nomor yang chat ke banyak toko atau sering chat. */
  async function rapikanHarian() {
    const { tanggal, jam } = wib(Date.now());
    if (harian === tanggal || (harian && jam < 3)) return;
    harian = tanggal;
    const chat = await gudang.hapusChatLama(Date.now() - (setelan.retensiHari || 90) * HARI);
    const lama = await perintah.bersihkan();
    await alur.hitungLagiNomor(internal);
    catat.info({ chat, perintah: lama }, "data lama dirapikan");
  }
  let tahanLengkap = 0;
  /**
   * Sekali sesudah versi dengan angka baru menyala: angka itu dihitung juga untuk chat lama (lihat VERSI_ANGKA dan Alur.lengkapi).
   * Sesudah selesai dicatat di dokumen penghubung, jadi tidak diulang setiap kali penghubung dinyalakan.
   */
  async function lengkapiAngka() {
    if (angka >= VERSI_ANGKA || sedangHitung || Date.now() < tahanLengkap) return null;
    sedangHitung = true;
    try {
      const h = await alur.lengkapi();
      angka = VERSI_ANGKA;
      await lapor();
      return h;
    } catch (e) {
      tahanLengkap = Date.now() + 30 * MENIT; // membaca semua chat itu berat, jangan diulang setiap menit
      throw e;
    } finally {
      sedangHitung = false;
    }
  }
  berkala(w.menit, "merapikan data lama", async () => {
    await alur.bersihkan();
    await lengkapiAngka();
    await rapikanHarian();
  });

  /* ---------- berhenti ---------- */
  function tutup() {
    berhenti ||= (async () => {
      jadwal.forEach(clearInterval);
      await Promise.race([perintah.selesai(), new Promise((ya) => setTimeout(ya, 5000))]);
      lepas.forEach((f) => f());
      await Promise.allSettled([...perangkat.values()].map((p) => p.berhenti()));
      await alur.selesai();
      if (alur.gagal.length) {
        writeFileSync(`${berkasGagal}.baru`, JSON.stringify(alur.gagal), { mode: 0o600 });
        renameSync(`${berkasGagal}.baru`, berkasGagal);
      }
      await Promise.allSettled([...antreTulis.values()]);
      await internal.simpan().catch((e) => catat.warn({ err: e }, "daftar nomor internal belum tersimpan"));
      await gudang.tutup();
      // Giliran dilepas, supaya mesin pengganti bisa langsung menyala.
      await hub.update({ mesin: "" }).catch(() => {});
      catat.info("penghubung berhenti");
    })();
    return berhenti;
  }
  return { tutup, db, auth, alur, gudang, internal, laporan, perintah, perangkat, keadaan, toko, pengguna, rapikanHarian, lengkapiAngka };
}
