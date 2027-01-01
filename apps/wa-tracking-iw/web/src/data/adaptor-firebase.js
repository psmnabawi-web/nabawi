// Adaptor data versi live: login Firebase dan database Firestore milik Inti Warna.
// Fungsinya sama persis dengan adaptor-contoh.js, jadi halaman tidak perlu tahu sedang memakai yang mana.
// Hak akses dijaga aturan di firebase/firestore.rules. Pemeriksaan di sini hanya supaya pesannya jelas.
import { deleteApp, initializeApp } from "firebase/app";
import {
  EmailAuthProvider, browserLocalPersistence, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, inMemoryPersistence, indexedDBLocalPersistence, initializeAuth,
  onAuthStateChanged, reauthenticateWithCredential, signInWithEmailAndPassword, signOut, updatePassword,
} from "firebase/auth";
import {
  clearIndexedDbPersistence, collection, connectFirestoreEmulator, deleteDoc, deleteField, doc, getDoc, getDocs, initializeFirestore, limit, memoryLocalCache, onSnapshot, orderBy,
  persistentLocalCache, persistentMultipleTabManager, query, serverTimestamp, setDoc, terminate, updateDoc, where, writeBatch,
} from "firebase/firestore";
import { BAGIAN, DOMAIN_LOGIN, KODE_PENGIRIM, LAPORAN_AWAL, LUAR, SETELAN_AWAL, TOKO_AWAL, setelanDisimpan } from "../../../shared/defaults.mjs";
import { dariWib, skorReview, tambahHari } from "../../../shared/engine.mjs";

const PESAN_KELUAR = "wa-iw:pesan-keluar";
const surel = (username) => `${String(username).trim().toLowerCase()}@${DOMAIN_LOGIN}`;
const ms = (t) => (t && typeof t.toMillis === "function" ? t.toMillis() : Number(t) || 0);
const jeda = (n) => new Promise((r) => setTimeout(r, n));

/** Alamat database dibaca dari konfigurasi.json di samping index.html, atau dari Firebase Hosting. */
async function konfigurasi() {
  for (const alamat of ["./konfigurasi.json", "/__/firebase/init.json"]) {
    try {
      const r = await fetch(alamat, { cache: "no-store" });
      const isi = r.ok ? await r.json() : null;
      if (isi?.apiKey && isi?.projectId) return isi;
    } catch {
      /* coba alamat berikutnya */
    }
  }
  throw new Error("Aplikasi belum terhubung ke database Inti Warna, atau internet sedang putus.");
}

const PESAN = {
  "auth/invalid-credential": "Username atau kata sandi salah.",
  "auth/invalid-login-credentials": "Username atau kata sandi salah.",
  "auth/wrong-password": "Username atau kata sandi salah.",
  "auth/user-not-found": "Username atau kata sandi salah.",
  "auth/invalid-email": "Username tidak dikenal.",
  "auth/user-disabled": "Akun ini tidak aktif. Hubungi admin.",
  "auth/too-many-requests": "Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.",
  "auth/network-request-failed": "Tidak ada internet. Coba lagi setelah tersambung.",
  "auth/email-already-in-use": "Username sudah dipakai.",
  "auth/weak-password": "Kata sandi terlalu mudah ditebak. Pakai minimal 8 karakter.",
  "auth/requires-recent-login": "Demi keamanan, keluar dulu lalu masuk lagi sebelum mengganti kata sandi.",
  "auth/user-token-expired": "Sesi masuk sudah berakhir. Masuk lagi.",
  "auth/operation-not-allowed": "Login dengan kata sandi belum dinyalakan di Firebase.",
  "permission-denied": "Akun Anda tidak punya izin untuk ini.",
  unavailable: "Tidak ada internet. Coba lagi setelah tersambung.",
  "resource-exhausted": "Kuota gratis database hari ini sudah habis. Coba lagi besok.",
  "failed-precondition": "Database masih menyiapkan indeks. Coba lagi beberapa menit lagi.",
  "not-found": "Data tidak ditemukan. Muat ulang halaman.",
};
export const pesanGalat = (e) => PESAN[e?.code] || PESAN[String(e?.code || "").replace("firestore/", "")] || e?.message || "Terjadi kesalahan.";
const galatBersih = (e) => Object.assign(new Error(pesanGalat(e)), { code: e?.code });

export async function adaptorFirebase() {
  const { emulator, ...cfg } = await konfigurasi();
  const lokal = emulator && ["127.0.0.1", "localhost"].includes(location.hostname) ? emulator : null;
  const app = initializeApp(cfg);
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  let db;
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch {
    db = initializeFirestore(app, { localCache: memoryLocalCache() });
  }
  if (lokal) {
    connectAuthEmulator(auth, lokal.auth, { disableWarnings: true });
    connectFirestoreEmulator(db, lokal.firestore[0], lokal.firestore[1]);
  }

  let profil = null;
  let setelanKini = SETELAN_AWAL;
  let lepasProfil = null;
  let kait = { masuk() {}, keluar() {}, sandiAwal() {}, galat() {} };
  let lewatFormulir = false; // masuk lewat formulir login, bukan sesi yang masih tersimpan
  let sedangBuatAdmin = false;
  let sedangKeluar = false;

  const kol = (n) => collection(db, n);
  const dok = (n, id) => (id ? doc(db, n, id) : doc(kol(n)));
  const catatan = (aksi, toko, ringkas) => ({
    at: serverTimestamp(), uid: auth.currentUser.uid, nama: profil.nama, peran: profil.peran, aksi: String(aksi).slice(0, 40), toko: toko || "", ringkas: String(ringkas || "").slice(0, 300),
  });

  /* ---------- keluar ---------- */
  /** Keluar, lalu hapus salinan chat di perangkat ini supaya tidak terbaca orang berikutnya. */
  async function keluarkan(pesan = "") {
    if (sedangKeluar) return;
    sedangKeluar = true;
    lepasProfil?.();
    lepasProfil = null;
    profil = null;
    if (pesan)
      try {
        sessionStorage.setItem(PESAN_KELUAR, pesan);
      } catch {
        /* penyimpanan perangkat dimatikan */
      }
    await signOut(auth).catch(() => {});
    await Promise.race([terminate(db).then(() => clearIndexedDbPersistence(db)), jeda(3000)]).catch(() => {});
    location.reload();
  }

  /* ---------- profil ---------- */
  const kePengguna = (d) => {
    const x = d.data({ serverTimestamps: "estimate" });
    return { area: "", ...x, uid: d.id, masukTerakhir: ms(x.masukTerakhir) };
  };
  function ikutiProfil(u) {
    lepasProfil?.();
    profil = null;
    let isiLama = "";
    lepasProfil = onSnapshot(
      dok("wtPengguna", u.uid),
      { includeMetadataChanges: true },
      (d) => {
        if (sedangKeluar) return;
        // Tunggu sampai tersimpan di server. Aturan akses membaca profil di server, bukan salinan di perangkat ini.
        if (d.metadata.hasPendingWrites) return;
        if (!d.exists()) return d.metadata.fromCache ? undefined : void keluarkan("Akun ini belum terdaftar di aplikasi. Minta admin menambahkannya.");
        const isi = JSON.stringify(d.data());
        if (isi === isiLama) return;
        isiLama = isi;
        const x = kePengguna(d);
        if (x.aktif === false) return void keluarkan("Akun Anda tidak aktif. Hubungi admin.");
        // Akun toko tidak pernah diminta mengganti kata sandi. HP yang masuk sebelum kata sandinya diganti admin harus masuk lagi.
        if (x.sandiAt && Date.parse(u.metadata.lastSignInTime) + 1000 < x.sandiAt) return void keluarkan("Kata sandi akun ini sudah diganti admin. Masuk lagi dengan yang baru.");
        const lama = profil;
        profil = x;
        if (x.gantiPassword) {
          if (lama?.gantiPassword) return;
          if (lama) return void keluarkan("Kata sandi Anda direset admin. Masuk lagi dengan kata sandi awal yang baru.");
          return kait.sandiAwal(x);
        }
        kait.masuk(x);
        if (!lama || lama.gantiPassword) tandaiMasuk(x);
      },
      (e) => {
        if (!sedangKeluar) keluarkan(pesanGalat(e));
      },
    );
  }
  function tandaiMasuk(x) {
    if (lewatFormulir) setDoc(dok("wtAudit"), catatan("Masuk", "", "Lewat halaman login")).catch(() => {});
    if (lewatFormulir || Date.now() - x.masukTerakhir > 3600e3) updateDoc(dok("wtPengguna", x.uid), { masukTerakhir: serverTimestamp() }).catch(() => {});
    lewatFormulir = false;
  }

  /* ---------- menulis ---------- */
  /** Semua perubahan ditulis bersama catatan aktivitasnya: keduanya tersimpan atau keduanya batal. */
  async function tulis(isi, aksi, toko, ringkas) {
    if (navigator.onLine === false) throw new Error(PESAN.unavailable);
    const b = writeBatch(db);
    isi(b);
    if (aksi) b.set(dok("wtAudit"), catatan(aksi, toko, ringkas));
    const lambat = Symbol("lambat");
    try {
      const hasil = await Promise.race([b.commit(), jeda(20e3).then(() => lambat)]);
      if (hasil === lambat) throw new Error("Koneksi lambat. Perubahan ini tersimpan sendiri begitu tersambung lagi.");
    } catch (e) {
      throw galatBersih(e);
    }
  }
  const olehku = () => ({ diubahAt: serverTimestamp(), diubahOleh: profil.nama });

  /* ---------- membaca ---------- */
  const keSesi = (d) => {
    const x = d.data({ serverTimestamps: "estimate" });
    return {
      hasil: "", alasan: "", nilai: 0, catatan: "", kru: "", suhuManual: "", ditandaiOleh: "", luar: "", luarOleh: "", kontakBaru: false, nama: "", namaWa: "", nomor: "", teksAkhir: "", alasanSuhu: [], nota: false, notaNilai: 0, telepon: false,
      ...x, id: d.id, ditandaiAt: ms(x.ditandaiAt), luarAt: ms(x.luarAt), review: x.review ? { ...x.review, at: ms(x.review.at) } : null,
    };
  };
  /** Akun yang melihat semua toko cukup satu permintaan. Akun terbatas satu permintaan per toko, sesuai aturan akses. */
  const kueriSesi = ({ toko, dari, sampai }) => {
    const batas = [where("tanggal", ">=", dari), where("tanggal", "<=", sampai)];
    return profil.toko === "ALL" ? [query(kol("wtSesi"), ...batas)] : toko.map((k) => query(kol("wtSesi"), where("toko", "==", k), ...batas));
  };
  /** Pantau beberapa permintaan sekaligus dan gabungkan hasilnya. Pertama kali dikirim setelah semuanya sudah dari server. */
  function tontonGabung(kueri, ubah, fn) {
    const isi = kueri.map(() => null);
    let jadwal = 0;
    const kirim = () => {
      if (isi.some((x) => x === null)) return;
      clearTimeout(jadwal);
      jadwal = setTimeout(() => fn([...new Map(isi.flat().map((x) => [x.id, x])).values()]), 60);
    };
    const lepas = kueri.map((q, i) => {
      let siap = false;
      let terakhir = null;
      const pakai = () => {
        siap = true;
        isi[i] = terakhir.docs.map(ubah);
        kirim();
      };
      // Internet putus atau lambat: tampilkan salinan di perangkat ini daripada layar kosong.
      const menyerah = setTimeout(() => !siap && terakhir && pakai(), 4000);
      const stop = onSnapshot(
        q,
        { includeMetadataChanges: true },
        (s) => {
          terakhir = s;
          if (!siap) {
            if (s.metadata.fromCache && navigator.onLine !== false) return;
            return pakai();
          }
          if (s.docChanges().length) pakai();
        },
        (e) => {
          if (sedangKeluar) return;
          console.error(e);
          kait.galat(`Data tidak bisa dibuka: ${pesanGalat(e)}`);
          terakhir ||= { docs: [] };
          pakai();
        },
      );
      return () => {
        clearTimeout(menyerah);
        stop();
      };
    });
    if (!kueri.length) setTimeout(() => fn([]), 0);
    return () => {
      clearTimeout(jadwal);
      lepas.forEach((f) => f());
    };
  }
  const pantau = (ref, fn) =>
    onSnapshot(ref, fn, (e) => {
      if (sedangKeluar) return;
      console.error(e);
      kait.galat(`Data tidak bisa dibuka: ${pesanGalat(e)}`);
    });
  /**
   * Pantau satu dokumen yang wajib ada kabarnya sebelum halaman dibuka. fn menerima isinya, atau null bila dokumennya memang belum ada.
   * "Belum ada" menurut salinan di perangkat ini bisa ketinggalan, jadi dipastikan dulu ke server. includeMetadataChanges wajib:
   * tanpa itu Firestore tidak mengabari lagi saat server memastikan dokumennya tidak ada, dan halamannya menunggu selamanya.
   */
  function pantauDok(ref, fn, ket) {
    let siap = false;
    let isiLama = null;
    let terakhir = null;
    const pakai = () => {
      clearTimeout(menyerah);
      const isi = terakhir ? terakhir.data({ serverTimestamps: "estimate" }) || null : null;
      const teks = JSON.stringify(isi);
      if (siap && teks === isiLama) return;
      siap = true;
      isiLama = teks;
      fn(isi);
    };
    // Internet lambat: lebih baik dibuka dengan salinan di perangkat ini daripada layar kosong.
    const menyerah = setTimeout(() => !siap && terakhir && pakai(), 4000);
    const stop = onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (d) => {
        terakhir = d;
        if (!siap && !d.exists() && d.metadata.fromCache && navigator.onLine !== false) return;
        pakai();
      },
      (e) => {
        if (sedangKeluar) return;
        console.error(e);
        kait.galat(`${ket} tidak bisa dibuka: ${pesanGalat(e)}`);
        pakai();
      },
    );
    return () => {
      clearTimeout(menyerah);
      stop();
    };
  }
  async function baca(kerja) {
    try {
      return await kerja();
    } catch (e) {
      throw galatBersih(e);
    }
  }

  /* ---------- perintah ke penghubung ---------- */
  async function suruh(jenis, isi = {}, batas = 30e3) {
    const ref = dok("wtPerintah");
    try {
      await setDoc(ref, { jenis, toko: "", ...isi, status: "baru", uid: auth.currentUser.uid, nama: profil.nama, at: serverTimestamp() });
    } catch (e) {
      throw galatBersih(e);
    }
    return new Promise((ya, tidak) => {
      let lepas = () => {};
      const selesai = (fn, x) => {
        clearTimeout(waktu);
        lepas();
        fn(x);
      };
      const waktu = setTimeout(() => {
        // Perintah dicabut supaya tidak dijalankan tiba-tiba saat penghubung menyala lagi.
        deleteDoc(ref).catch(() => {});
        selesai(tidak, new Error("Penghubung belum menjawab. Pastikan penghubung menyala, lalu coba lagi."));
      }, batas);
      lepas = onSnapshot(
        ref,
        (s) => {
          const x = s.data();
          if (x?.status === "selesai") selesai(ya, x.hasil || { ok: true });
          else if (x?.status === "gagal") selesai(tidak, new Error(x.galat || "Perintah gagal dijalankan."));
        },
        (e) => selesai(tidak, galatBersih(e)),
      );
    });
  }

  const api = {
    mode: "firebase",
    sekarang: () => Date.now(),
    tutup() {},

    mulai(k) {
      kait = { ...kait, ...k };
      onAuthStateChanged(auth, (u) => {
        if (sedangBuatAdmin || sedangKeluar) return;
        if (u) return ikutiProfil(u);
        lepasProfil?.();
        lepasProfil = null;
        profil = null;
        let pesan = "";
        try {
          pesan = sessionStorage.getItem(PESAN_KELUAR) || "";
          sessionStorage.removeItem(PESAN_KELUAR);
        } catch {
          /* penyimpanan perangkat dimatikan */
        }
        kait.keluar(pesan);
      });
    },

    /* ---------- akun sendiri ---------- */
    async masuk(username, sandi) {
      lewatFormulir = true;
      try {
        await signInWithEmailAndPassword(auth, surel(username), sandi);
      } catch (e) {
        lewatFormulir = false;
        throw galatBersih(e);
      }
    },
    keluar: () => keluarkan(),
    async gantiSandi(lama, baru) {
      try {
        await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, lama));
      } catch (e) {
        throw new Error(PESAN[e.code] === PESAN["auth/invalid-credential"] ? "Kata sandi sekarang salah." : pesanGalat(e));
      }
      await baca(() => updatePassword(auth.currentUser, baru));
      await setDoc(dok("wtAudit"), catatan("Ganti kata sandi", "", "Kata sandi sendiri")).catch(() => {});
    },
    async gantiSandiAwal(baru) {
      await baca(async () => {
        await updatePassword(auth.currentUser, baru);
        await updateDoc(dok("wtPengguna", auth.currentUser.uid), { gantiPassword: false });
      });
      setDoc(dok("wtAudit"), catatan("Ganti kata sandi", "", "Kata sandi awal")).catch(() => {});
    },
    /** Admin pertama dibuat sendiri oleh orangnya lewat tautan sekali pakai. Sekaligus mengisi daftar toko awal. */
    async buatAdminPertama({ nama, username, sandi, kode }) {
      sedangBuatAdmin = true;
      let u = null;
      let baru = true;
      try {
        try {
          u = (await createUserWithEmailAndPassword(auth, surel(username), sandi)).user;
        } catch (e) {
          // Percobaan sebelumnya bisa terputus di tengah jalan: akunnya sudah ada tapi belum jadi admin.
          if (e.code !== "auth/email-already-in-use") throw e;
          baru = false;
          u = (await signInWithEmailAndPassword(auth, surel(username), sandi).catch(() => { throw e; })).user;
        }
        const jadikanAdmin = (kode) => {
          const b = writeBatch(db);
          b.update(dok("wtAwal", "admin"), { kode, uid: u.uid, dipakai: true, at: serverTimestamp() });
          b.set(dok("wtPengguna", u.uid), {
            nama, username, peran: "admin", toko: "ALL", area: "", aktif: true, gantiPassword: false, masukTerakhir: serverTimestamp(), dibuatAt: serverTimestamp(), dibuatOleh: nama,
          });
          return b.commit();
        };
        // Aplikasi chat sering memotong garis bawah di ujung tautan, jadi kodenya dicoba sekali lagi dengan garis bawah.
        await jadikanAdmin(kode).catch((e) => (e.code === "permission-denied" ? jadikanAdmin(`${kode}_`) : Promise.reject(e)));
      } catch (e) {
        if (u && baru) await deleteUser(u).catch(() => {});
        else if (u) await signOut(auth).catch(() => {});
        sedangBuatAdmin = false;
        if (e.code === "auth/email-already-in-use") throw new Error("Username sudah dipakai. Kalau itu akun Anda, buka alamat aplikasi tanpa tautan ini lalu masuk.");
        throw new Error(["permission-denied", "not-found"].includes(e.code) ? "Tautan ini sudah pernah dipakai atau tidak berlaku." : pesanGalat(e));
      }
      profil = { nama, peran: "admin" };
      try {
        if ((await getDocs(query(kol("wtToko"), limit(1)))).empty) {
          const b = writeBatch(db);
          for (const t of TOKO_AWAL) b.set(dok("wtToko", t.kode), { ...t, ...olehku() });
          b.set(dok("wtSetelan", "app"), { ...setelanDisimpan(SETELAN_AWAL), ...olehku() });
          b.set(dok("wtAudit"), catatan("Buat admin pertama", "", `${nama} (${username}), ${TOKO_AWAL.length} toko awal diisi`));
          await b.commit();
        }
      } finally {
        sedangBuatAdmin = false;
        history.replaceState(null, "", "#beranda");
        ikutiProfil(u);
      }
    },

    /* ---------- toko dan pengaturan ---------- */
    /** Toko, pengaturan, dan daftar nomor internal. Halaman baru dibuka setelah ketiganya ada, supaya customer dan internal tidak sempat tertukar. */
    tontonDasar(fn) {
      let toko = null;
      let setelan = null;
      let manual = null;
      let otomatis = null;
      const bercap = (x) => Object.fromEntries(Object.entries(x || {}).map(([n, v]) => [n, { ...v, at: ms(v.at) }]));
      const kirim = () =>
        toko && setelan && manual && otomatis &&
        fn({ toko, setelan, internal: { isi: manual.isi, customer: manual.customer, tokoIw: otomatis.tokoIw || {}, pengirim: otomatis.pengirim || [], grup: otomatis.grup || {}, multi: otomatis.multi || {}, sering: otomatis.sering || {} } });
      const a = tontonGabung([query(kol("wtToko"))], (d) => ({ area: "", pendek: "", jamBuka: "", jamTutup: "", ...d.data(), id: d.id, kode: d.id }), (x) => {
        toko = x;
        kirim();
      });
      if (profil.peran === "penaut") {
        // Akun toko hanya boleh membaca daftar toko.
        setelan = {};
        manual = { isi: {}, customer: {} };
        otomatis = {};
        return a;
      }
      const b = pantauDok(dok("wtSetelan", "app"), (x) => {
        const { diubahAt, diubahOleh, ...isi } = x || {};
        void diubahAt;
        void diubahOleh;
        setelan = isi;
        setelanKini = { ...SETELAN_AWAL, ...isi };
        kirim();
      }, "Pengaturan");
      const nomor = (id, simpan) =>
        pantauDok(dok("wtInternal", id), (x) => {
          simpan(x || {});
          kirim();
        }, "Daftar nomor internal");
      const c = nomor("manual", (x) => (manual = { isi: bercap(x.isi), customer: bercap(x.customer) }));
      const e = nomor("otomatis", (x) => (otomatis = x));
      return () => [a, b, c, e].forEach((f) => f());
    },
    simpanSetelan: (setelan, ringkas) => tulis((b) => b.set(dok("wtSetelan", "app"), { ...setelanDisimpan(setelan), ...olehku() }), "Ubah pengaturan", "", ringkas),
    async simpanToko(t, baru) {
      const { id, ...isi } = t;
      void id;
      if (baru && (await baca(() => getDoc(dok("wtToko", t.kode)))).exists()) throw new Error(`Kode ${t.kode} sudah dipakai.`);
      await tulis((b) => b.set(dok("wtToko", t.kode), { ...isi, ...olehku() }), baru ? "Tambah toko" : "Ubah toko", t.kode, t.nama);
    },
    async hapusToko(t) {
      const ada = await baca(() => getDocs(query(kol("wtSesi"), where("toko", "==", t.kode), limit(1))));
      if (!ada.empty) throw new Error("Toko ini sudah punya data chat. Nonaktifkan saja supaya riwayatnya tetap ada.");
      await tulis((b) => b.delete(dok("wtToko", t.kode)), "Hapus toko", t.kode, t.nama);
    },

    /* ---------- chat ---------- */
    tontonSesi(q, fn) {
      const kode = new Set(q.toko);
      return tontonGabung(kueriSesi(q), keSesi, (x) => fn(x.filter((s) => kode.has(s.toko))));
    },
    ambilSesi: (q) =>
      baca(async () => {
        const kode = new Set(q.toko);
        const hasil = await Promise.all(kueriSesi(q).map((x) => getDocs(x)));
        return hasil.flatMap((s) => s.docs.map(keSesi)).filter((s) => kode.has(s.toko));
      }),
    riwayatKontak: (s) =>
      baca(async () => {
        const hasil = await getDocs(query(kol("wtSesi"), where("toko", "==", s.toko), where("kontak", "==", s.kontak), orderBy("mulai", "desc"), limit(11)));
        return hasil.docs.map(keSesi).filter((x) => x.id !== s.id).slice(0, 10);
      }),
    ambilChat: (s) =>
      baca(async () => {
        const d = await getDoc(dok("wtChat", s.id));
        return d.exists() ? [...(d.data().pesan || [])].sort((a, b) => a.at - b.at) : [];
      }),
    async simpanHasil(s, d) {
      const isi = { hasil: d.hasil, alasan: d.alasan, nilai: d.nilai, catatan: d.catatan, kru: d.kru, suhuManual: d.suhuManual, ditandaiOleh: d.hasil ? profil.nama : "", ditandaiUid: auth.currentUser.uid };
      await tulis((b) => b.update(dok("wtSesi", s.id), { ...isi, ditandaiAt: serverTimestamp() }), "Tandai hasil", s.toko, `${s.nama || "Tanpa nama"}: ${d.ringkas}`);
      return { ...s, ...isi, ditandaiAt: Date.now() };
    },
    /** luar = kode di LUAR, atau "" untuk membatalkan tanda. */
    async simpanLuar(s, luar) {
      const isi = { luar, luarOleh: luar ? profil.nama : "", luarUid: auth.currentUser.uid };
      await tulis((b) => b.update(dok("wtSesi", s.id), { ...isi, luarAt: serverTimestamp() }), luar ? "Tandai tidak perlu dibalas" : "Batalkan tanda tidak perlu dibalas", s.toko, `${s.nama || "Tanpa nama"}${luar ? `: ${LUAR[luar]}` : ""}`);
      return { ...s, ...isi, luarAt: Date.now() };
    },
    async simpanReview(s, d) {
      const review = { item: d.item, skor: skorReview(d.item, setelanKini), catatan: d.catatan, oleh: profil.nama, uid: auth.currentUser.uid };
      await tulis((b) => b.update(dok("wtSesi", s.id), { review: { ...review, at: serverTimestamp() }, kru: d.kru }), "Review chat", s.toko, `${s.nama || "Tanpa nama"}: skor ${review.skor}`);
      return { ...s, kru: d.kru, review: { ...review, at: Date.now() } };
    },

    /* ---------- customer atau internal ---------- */
    /** Satu tanda berlaku untuk nomor itu di semua toko. jenis: "internal", "customer", atau "" untuk menghapus tanda. */
    async tandaiNomor({ nomor, nama = "", toko = "" }, { jenis, bagian = "lain", tokoAsal = "" }) {
      const cap = { nama: String(nama).slice(0, 60), oleh: profil.nama, at: serverTimestamp() };
      const isi = {
        isi: { [nomor]: jenis === "internal" ? { ...cap, bagian, toko: tokoAsal } : deleteField() },
        customer: { [nomor]: jenis === "customer" ? cap : deleteField() },
        terakhir: nomor, ...olehku(), diubahUid: auth.currentUser.uid,
      };
      await tulis(
        (b) => b.set(dok("wtInternal", "manual"), isi, { merge: true }),
        { internal: "Tandai internal", customer: "Tandai customer" }[jenis] || "Hapus tanda nomor", toko,
        `${nama || "Tanpa nama"} (…${String(nomor).slice(-4)})${jenis === "internal" ? `: ${BAGIAN[bagian]}` : ""}`,
      );
    },
    /** Dari file Excel. Nomor yang sudah ada diperbarui, nomor lain tidak disentuh. */
    async imporInternal(daftar) {
      const isi = {
        isi: Object.fromEntries(daftar.map((x) => [x.nomor, { nama: x.nama.slice(0, 60), bagian: x.bagian, toko: x.toko, oleh: profil.nama, at: serverTimestamp() }])),
        customer: Object.fromEntries(daftar.map((x) => [x.nomor, deleteField()])),
        terakhir: "impor", ...olehku(), diubahUid: auth.currentUser.uid,
      };
      await tulis((b) => b.set(dok("wtInternal", "manual"), isi, { merge: true }), "Impor nomor internal", "", `${daftar.length} nomor`);
    },
    /** Grup WhatsApp yang ditemukan penghubung di HP toko, dan pilihan admin untuk setiap grup. */
    tontonGrupInternal(fn) {
      const isi = { grup: null, pilihanGrup: null };
      const kirim = () => isi.grup && isi.pilihanGrup && fn({ daftar: isi.grup.daftar || [], pilihan: isi.pilihanGrup.isi || {} });
      const lepas = Object.keys(isi).map((k) => pantau(dok("wtInternal", k), (d) => { isi[k] = d.data() || {}; kirim(); }));
      return () => lepas.forEach((f) => f());
    },
    pilihGrup: (g, ya) => tulis((b) => b.set(dok("wtInternal", "pilihanGrup"), { isi: { [g.id]: ya }, ...olehku() }, { merge: true }), "Ubah grup internal", "", `${g.nama}: ${ya ? "internal" : "bukan internal"}`),

    /* ---------- perangkat WhatsApp ---------- */
    tontonPerangkat(kode, fn) {
      const perangkat = {};
      let penghubung = null;
      const terima = (d) => {
        if (d.id === "_penghubung") penghubung = d.data() || null;
        else if (d.exists()) perangkat[d.id] = d.data();
        else delete perangkat[d.id];
      };
      const semua = profil.toko === "ALL";
      const tampil = semua ? [...kode, KODE_PENGIRIM] : kode;
      const kirim = () => fn({ perangkat: Object.fromEntries(tampil.filter((k) => perangkat[k]).map((k) => [k, perangkat[k]])), penghubung });
      if (semua)
        return pantau(query(kol("wtPerangkat")), (s) => {
          s.docChanges().forEach((c) => (c.type === "removed" ? delete perangkat[c.doc.id] : terima(c.doc)));
          kirim();
        });
      const lepas = [...kode, "_penghubung"].map((k) => pantau(dok("wtPerangkat", k), (d) => { terima(d); kirim(); }));
      return () => lepas.forEach((f) => f());
    },
    tontonTaut: (kode, fn) => pantau(dok("wtTaut", kode), (d) => fn(d.data() || null)),
    async perintah(jenis, { toko = "", nomor = "" } = {}) {
      const hasil = await suruh(jenis, { toko, ...(nomor ? { nomor } : {}) }, jenis === "hitung-ulang" ? 9 * 60e3 : 30e3);
      const catat = {
        "taut-qr": ["Tautkan WhatsApp", "Lewat QR"], "taut-kode": ["Tautkan WhatsApp", "Lewat kode"], sambung: ["Sambung ulang WhatsApp", "Diminta dari aplikasi"], putus: ["Putuskan WhatsApp", "Perangkat dilepas"],
        "taut-benar": ["Pastikan nomor toko", "Nomornya benar"], "taut-salah": ["Lepas tautan WhatsApp", "Salah pilih toko"], "hitung-ulang": ["Hitung ulang", `${hasil.n || 0} sesi`],
      }[jenis];
      const pengirim = toko === KODE_PENGIRIM;
      if (catat) setDoc(dok("wtAudit"), catatan(catat[0], pengirim ? "" : toko, pengirim ? `Nomor pengirim laporan. ${catat[1]}` : catat[1])).catch(() => {});
      return hasil;
    },

    /* ---------- pengguna ---------- */
    tontonPengguna: (fn) => tontonGabung([query(kol("wtPengguna"))], kePenggunaId, fn),
    async tambahPengguna({ nama, username, sandi, peran, toko, area }) {
      // Akun dibuat lewat aplikasi kedua di memori, supaya admin tidak ikut keluar dari akunnya sendiri.
      const kedua = initializeApp(cfg, `tambah-${Date.now()}`);
      const auth2 = initializeAuth(kedua, { persistence: inMemoryPersistence });
      if (lokal) connectAuthEmulator(auth2, lokal.auth, { disableWarnings: true });
      let u = null;
      try {
        u = (await createUserWithEmailAndPassword(auth2, surel(username), sandi)).user;
        await tulis(
          (b) => b.set(dok("wtPengguna", u.uid), { nama, username, peran, toko, area: area || "", aktif: true, gantiPassword: peran !== "penaut", masukTerakhir: 0, dibuatAt: serverTimestamp(), dibuatOleh: profil.nama }),
          "Tambah pengguna", "", `${nama} (${username})`,
        );
      } catch (e) {
        if (u) await deleteUser(u).catch(() => {});
        throw e.code === "auth/email-already-in-use" ? new Error(`Username ${username} sudah dipakai.`) : galatBersih(e);
      } finally {
        await signOut(auth2).catch(() => {});
        await deleteApp(kedua).catch(() => {});
      }
    },
    ubahPengguna: (uid, { nama, peran, toko, area, aktif }, ringkas) => tulis((b) => b.update(dok("wtPengguna", uid), { nama, peran, toko, area: area || "", aktif, ...olehku() }), "Ubah pengguna", "", ringkas),
    async hapusPengguna(u) {
      await suruh("hapus-pengguna", { sasaran: u.uid });
      await setDoc(dok("wtAudit"), catatan("Hapus pengguna", "", `${u.nama} (${u.username})`)).catch(() => {});
    },
    async resetSandi(u, sandi) {
      await suruh("sandi", { sasaran: u.uid, sandi });
      await setDoc(dok("wtAudit"), catatan("Reset kata sandi", "", `${u.nama} (${u.username})`)).catch(() => {});
    },

    /* ---------- catatan aktivitas ---------- */
    ambilAudit: ({ toko, dari, sampai }) =>
      baca(async () => {
        const batas = [where("at", ">=", new Date(dariWib(dari))), where("at", "<", new Date(dariWib(tambahHari(sampai, 1)))), orderBy("at", "desc"), limit(2000)];
        const kode = toko || (profil.toko === "ALL" ? null : profil.toko);
        const hasil = await Promise.all((kode ? kode.map((k) => [where("toko", "==", k), ...batas]) : [batas]).map((q) => getDocs(query(kol("wtAudit"), ...q))));
        return hasil.flatMap((s) => s.docs.map((d) => ({ ...d.data(), id: d.id, at: ms(d.data().at) }))).sort((a, b) => b.at - a.at);
      }),
    catat: (aksi, toko, ringkas) => setDoc(dok("wtAudit"), catatan(aksi, toko, ringkas)),

    /* ---------- laporan grup ---------- */
    tontonLaporan(fn) {
      const isi = { config: null, status: null, grup: null, kunci: null };
      const kirim = () => {
        if (Object.values(isi).some((x) => x === null)) return;
        const { diubahAt, diubahOleh, ...cfgLaporan } = isi.config;
        // Kunci dipasang pemilik lewat alat di folder atur/. Selama ada, hanya akun pemegangnya yang bisa menyimpan (dijaga aturan database).
        // uid "tertutup" bukan akun mana pun: dipasang pemilik lewat alat di folder atur/ supaya tidak ada akun yang bisa mengubah dari aplikasi.
        const kunci = isi.kunci.uid ? { nama: String(isi.kunci.nama || ""), milikku: isi.kunci.uid === auth.currentUser?.uid, tutup: isi.kunci.uid === "tertutup" } : null;
        fn({ ...structuredClone(LAPORAN_AWAL), ...cfgLaporan, pernahDisimpan: diubahAt !== undefined, diubahAt: ms(diubahAt), diubahOleh: String(diubahOleh || ""), kunci, log: isi.status.log || [], grup: isi.grup.daftar || [] });
      };
      const lepas = Object.keys(isi).map((k) => pantau(dok("wtLaporan", k), (d) => { isi[k] = d.data() || {}; kirim(); }));
      return () => lepas.forEach((f) => f());
    },
    simpanLaporan(c) {
      const isi = { aktif: c.aktif, lewat: c.lewat, jadwal: c.jadwal, jam: c.jam, jamPagi: c.jamPagi || "", grupManajemen: c.grupManajemen, grupTambahan: c.grupTambahan || [], grupToko: c.grupToko, nilai: c.nilai, ...olehku() };
      // mergeFields: daftar grup diganti seluruhnya, jadi grup yang dilepas benar-benar hilang.
      return tulis((b) => b.set(dok("wtLaporan", "config"), isi, { mergeFields: Object.keys(isi) }), "Ubah laporan grup", "", c.ringkas);
    },
    simpanToken: (token) =>
      tulis(
        (b) => {
          b.set(dok("wtRahasia", "fonnte"), { token, uid: auth.currentUser.uid, at: serverTimestamp() });
          b.set(dok("wtLaporan", "config"), { tokenAda: true }, { merge: true });
        },
        "Ganti token Fonnte", "", "Token baru disimpan",
      ),
    async ambilGrup(lewat) {
      return (await suruh("grup", { lewat }, 60e3)).n || 0;
    },
    async tesLaporan({ ke, grup, nama, lewat, nilai }) {
      await suruh("tes-laporan", { ke, grup, lewat, nilai }, 2 * 60e3);
      await setDoc(dok("wtAudit"), catatan("Tes laporan grup", ["manajemen", "pagi"].includes(ke) ? "" : ke, `${ke === "pagi" ? "Rekap pagi dikirim" : "Dikirim"} ke ${nama || grup}`)).catch(() => {});
    },
  };
  function kePenggunaId(d) {
    return { ...kePengguna(d), id: d.id };
  }
  return api;
}
