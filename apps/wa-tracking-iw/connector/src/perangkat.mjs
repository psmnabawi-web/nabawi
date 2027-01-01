// Satu sambungan WhatsApp (perangkat tertaut) untuk satu toko. HANYA MEMBACA: tidak pernah mengirim pesan, tidak menandai dibaca
// (tidak ada centang biru), dan tidak tampil online, supaya notifikasi di HP toko tetap muncul seperti biasa.
// Nomor pengirim laporan memakai cara menautkan yang sama, tetapi bagian yang mengirim ada di pengirim.mjs dan tidak pernah dipakai nomor toko.
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DisconnectReason, delay, fetchLatestBaileysVersion, jidNormalizedUser, makeWASocket, useSqliteAuthState } from "baileys";
import { bacaPesan, jidDiabaikan, kunciJid } from "./pesan.mjs";

const HARI = 24 * 3600e3;
const PERAMBAN = ["WA Tracking IW", "Chrome", "120.0.0"]; // nama yang tampil di menu Perangkat tertaut di HP toko
const TENANG = 60e3; // putus sebentar tidak perlu dilaporkan, WhatsApp memang sering menyambung ulang
const JEDA_RIWAYAT = 12e3;
const MAKS_RIWAYAT = 90e3;
const GRUP_ULANG = 12 * 3600e3;
const MAKS_DERING = 2 * 3600e3; // panggilan masuk diingat selama ini sambil menunggu kabar diangkat atau tidak
const MAKS_PANGGILAN = 200;
const MAKS_ALASAN = 8;
const TIDAK_MENJAWAB = "Server WhatsApp tidak menjawab. Coba tautkan lagi beberapa menit lagi.";
const HABIS_WAKTU = "QR atau kode sudah habis waktunya sebelum dipakai. Tautkan lagi.";

let versi = { pada: 0, isi: null };
/** Versi WhatsApp Web yang sedang berlaku. Diambil paling sering sekali per 6 jam untuk semua toko. */
function versiWa() {
  if (!versi.isi || Date.now() - versi.pada > 6 * 3600e3) versi = { pada: Date.now(), isi: fetchLatestBaileysVersion().then((x) => x.version, () => undefined) };
  return versi.isi;
}
/** Tautan sah setelah HP toko menyetujuinya. Selama kode 8 huruf belum dipakai, nomornya (creds.me) sudah terisi tetapi creds.account masih kosong. */
export const sudahTertaut = (creds) => !!(creds?.me?.id && creds.account);
/**
 * Sambungan WhatsApp yang sebenarnya. Uji memakai tiruannya.
 * Nomor pengirim laporan mengganti tiga hal: `abaikan` (chat mana yang tidak dibuka), `riwayat` (chat lama ikut diunduh atau tidak),
 * dan `cariPesan` (isi pesan yang pernah dikirim, bila ada anggota grup yang belum menerimanya). Kurir titipan juga mengganti `peramban`.
 */
export async function sambunganAsli({ berkas, catat, abaikan = jidDiabaikan, riwayat = true, cariPesan = async () => undefined, peramban = PERAMBAN }) {
  const { state, saveCreds, close } = await useSqliteAuthState({ dbPath: berkas });
  const version = await versiWa();
  const sock = makeWASocket({
    auth: state,
    ...(version ? { version } : {}),
    logger: catat.child({ bagian: "baileys" }, { level: "error" }),
    browser: peramban,
    autoConnect: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    shouldIgnoreJid: abaikan,
    ...(riwayat ? {} : { shouldSyncHistoryMessage: () => false }),
    getMessage: cariPesan,
  });
  sock.ev.on("creds.update", saveCreds);
  return { sock, tertaut: () => sudahTertaut(state.creds), tutup: close };
}

export class Perangkat {
  /**
   * saatPesan(daftar), saatLama(kumpulan nomor)   chat baru dan riwayat
   * saatStatus({ status, galat, … })              ditulis ke wtPerangkat
   * saatTaut({ qr } | { kode } | null)            ditulis ke wtTaut, hanya bisa dibuka admin dan kepala toko itu
   * saatNomor({ nomor, lid, sementara }) → pesan galat bila nomornya tidak boleh dipakai, saatGrup(daftar)
   *                                       sementara = tokonya belum dipastikan, jadi baru diperiksa, belum dicatat sebagai nomor toko ini
   * bacaChat = false hanya untuk nomor pengirim laporan: chat dan kontaknya tidak diproses. opsiSambungan diteruskan ke sambunganAsli
   */
  constructor(kode, { folder, catat, buku, saatPesan, saatLama, saatStatus, saatTaut, saatNomor, saatGrup, sambungan = sambunganAsli, opsiSambungan = {}, bacaChat = true, hp = "HP toko", gunanya = "mulai mencatat chat", waktu = {} }) {
    Object.assign(this, { kode, buku, saatPesan, saatLama, saatStatus, saatTaut, saatNomor, saatGrup, sambungan, opsiSambungan, bacaChat, hp, gunanya });
    this.berkas = join(folder, `sesi-${kode}.db`);
    this.catat = catat.child({ toko: kode });
    this.waktu = { tenang: TENANG, riwayat: JEDA_RIWAYAT, maksRiwayat: MAKS_RIWAYAT, grup: 20e3, kode: 1500, ...waktu };
    this.status = "belum"; // yang dilaporkan ke aplikasi
    this.hidup = false; // sambungannya sedang terbuka
    this.sendiri = []; // nomor toko ini, termasuk alamat tersembunyinya
    this.urut = 0; // naik setiap kali mulai atau berhenti: kabar dari sambungan lama diabaikan
    this.jam = {};
    this.berjalan = new Set(); // chat yang sedang diproses, ditunggu sebelum benar-benar berhenti
    this.riwayat = { isi: [], lama: new Set(), sejak: 0 };
    this.tahan = null; // chat dari nomor yang tokonya belum dipastikan
    this.panggilan = new Map(); // panggilan masuk yang sedang berdering: id -> { jid, alt, video, sejak }
    this.telepon = { masuk: 0, diangkat: 0, catatan: 0 }; // hanya hitungan, untuk pemeriksaan
    this.akhirPanggilan = new Map(); // id panggilan -> alasan berakhirnya, dibaca dari kiriman asli
    this.alasanSelesai = new Set(); // alasan panggilan berakhir yang pernah terbaca (kata dari WhatsApp, bukan data orang), untuk pemeriksaan
  }

  adaTautan() {
    return existsSync(this.berkas);
  }
  sedangTaut() {
    return !!this.sock && ["tunggu-qr", "tunggu-kode", "menyambung"].includes(this.status);
  }
  #lapor(status, isi = {}) {
    clearTimeout(this.jam.putus);
    this.jagaPutus = false;
    this.status = status;
    this.saatStatus({ status, galat: "", ...isi });
  }
  #tunda(nama, ms, kerja) {
    clearTimeout(this.jam[nama]);
    this.jam[nama] = setTimeout(() => Promise.resolve().then(kerja).catch((e) => this.catat.error({ err: e.message }, `gagal: ${nama}`)), ms);
    this.jam[nama].unref?.();
  }

  /**
   * Mulai sambungan. Tidak menunggu sampai tersambung, karena QR bisa menunggu beberapa menit. Hasilnya dilaporkan lewat saatStatus.
   * nomorKode diisi bila tautannya memakai kode 8 huruf, bukan QR.
   * tautBaru = buang tautan lama dan mulai dari awal. Tanpa itu hanya melanjutkan tautan yang sudah ada, tidak pernah membuat QR sendiri.
   * tahan = selama sekian milidetik setelah tersambung, chatnya ditahan di memori sampai ada yang memastikan tokonya benar. Lihat pastikan().
   */
  async mulai({ tautBaru = false, nomorKode = "", riwayatHari = 30, tahan = 0 } = {}) {
    await this.berhenti();
    this.tahan = tautBaru && tahan ? { ms: tahan, sampai: 0, isi: [], lama: new Set() } : null;
    if (tautBaru) this.#hapusBerkas();
    else if (!this.adaTautan()) return;
    const urut = ++this.urut;
    const s = await this.sambungan({ berkas: this.berkas, catat: this.catat, kode: this.kode, ...this.opsiSambungan });
    if (urut !== this.urut) return void s.tutup?.();
    this.sock = s.sock;
    this.tutupAuth = s.tutup;
    // Penghubung mati di tengah menautkan: sisanya dibuang, orangnya menautkan lagi.
    if (!tautBaru && !s.tertaut()) return this.lepas("belum");
    this.batasRiwayat = Date.now() - Math.max(0, riwayatHari) * HARI;
    const baru = !s.tertaut();
    this.pernahQr = false;
    let kodeDiminta = false;
    const { sock } = s;
    this.menutup = false;
    const jalankan = (kerja, x) => Promise.resolve().then(() => kerja(x)).catch((e) => this.catat.error({ err: e.message }, "kabar WhatsApp gagal diproses"));
    /** Kabar yang berisi chat atau kontak. Tetap diterima sampai sambungannya benar-benar ditutup. */
    const isi = (kerja) => (x) => {
      if (urut !== this.urut) return;
      const p = jalankan(kerja, x);
      this.berjalan.add(p);
      p.finally(() => this.berjalan.delete(p));
    };

    sock.ev.on("connection.update", (kabar) => void (urut === this.urut && !this.menutup && jalankan(async ({ connection, lastDisconnect, qr }) => {
      if (qr) {
        this.pernahQr = true;
        if (!nomorKode) {
          this.saatTaut({ qr });
          if (this.status !== "tunggu-qr") this.#lapor("tunggu-qr");
        } else if (!kodeDiminta) {
          kodeDiminta = true;
          try {
            await delay(this.waktu.kode);
            const kode = await sock.requestPairingCode(nomorKode);
            if (urut !== this.urut) return;
            this.saatTaut({ kode });
            this.#lapor("tunggu-kode");
          } catch (e) {
            if (urut !== this.urut) return;
            this.catat.warn({ err: e.message }, "kode tautan ditolak WhatsApp");
            await this.lepas("belum", "WhatsApp menolak membuat kode untuk nomor ini. Periksa nomornya, atau pakai cara Scan QR.");
          }
        }
      }
      if (connection === "open") return this.#terbuka(sock, urut);
      if (connection === "close") return this.#tertutup(lastDisconnect?.error, s.tertaut());
    }, kabar)));

    if (this.bacaChat) {
      sock.ev.on("messages.upsert", isi(({ messages = [], type }) => {
        if (type === "notify" || type === "append") return this.#terimaPesan(messages);
      }));
      sock.ev.on("messaging-history.set", isi(({ messages = [], contacts = [] }) => {
        this.#catatKontak(contacts);
        return this.#terimaRiwayat(messages);
      }));
      sock.ev.on("call", isi((x) => this.#terimaPanggilan(x)));
      // Kabar "call" tidak membawa alasan panggilan berakhir, jadi alasannya dibaca dari kiriman aslinya. Pendengar ini jalan lebih dulu daripada kabar "call".
      sock.ws?.on?.("CB:call", (node) => {
        try {
          const anak = Array.isArray(node?.content) ? node.content[0] : null;
          if (anak?.tag !== "terminate") return;
          const alasan = String(anak.attrs?.reason || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
          if (!alasan) return;
          const id = anak.attrs?.["call-id"];
          if (id) {
            if (this.akhirPanggilan.size >= MAKS_PANGGILAN) this.akhirPanggilan.delete(this.akhirPanggilan.keys().next().value);
            this.akhirPanggilan.set(id, alasan);
          }
          if (this.alasanSelesai.size < MAKS_ALASAN) this.alasanSelesai.add(alasan);
        } catch {
          /* pemeriksaan tambahan saja, tidak boleh mengganggu sambungan */
        }
      });
      sock.ev.on("contacts.upsert", isi((x) => this.#catatKontak(x)));
      sock.ev.on("contacts.update", isi((x) => this.#catatKontak(x)));
    }

    if (baru) this.#lapor("menyambung");
    else this.#laporkanBilaLama();
    Promise.resolve(sock.connect()).catch((e) => {
      if (urut !== this.urut || this.menutup) return; // dibatalkan orang, atau sudah ditangani kabar "tertutup"
      this.catat.warn({ err: e?.message }, "sambungan berhenti");
      if (!s.tertaut()) return this.#gagalTaut();
    });
  }
  #gagalTaut() {
    return this.lepas("belum", this.pernahQr ? HABIS_WAKTU : TIDAK_MENJAWAB);
  }
  /** Putus sebentar tidak dilaporkan. Lewat satu menit baru tampil di aplikasi. */
  #laporkanBilaLama() {
    if (this.jagaPutus) return; // percobaan sambung ulang berikutnya tidak memulai hitungan satu menit dari awal
    this.jagaPutus = true;
    this.#tunda("putus", this.waktu.tenang, () => {
      this.jagaPutus = false;
      if (this.sock && !this.hidup) this.#lapor("menyambung-ulang", { galat: `Sambungan ke WhatsApp terputus. Periksa ${this.hp} masih online.` });
    });
  }

  async #terbuka(sock, urut) {
    const saya = sock.user || {};
    const nomor = kunciJid(jidNormalizedUser(saya.id || ""));
    const lid = saya.lid ? kunciJid(jidNormalizedUser(saya.lid)) : "";
    this.sendiri = [nomor, lid].filter(Boolean);
    this.saatTaut(null);
    const tolak = this.saatNomor({ nomor, lid, sementara: !!this.tahan });
    if (tolak) {
      this.catat.warn("nomor ini tidak boleh dipakai di sini, tautannya dilepas");
      return this.putuskan("belum", tolak);
    }
    this.catat.info("tersambung");
    this.hidup = true;
    if (this.tahan && !this.tahan.sampai) {
      this.tahan.sampai = Date.now() + this.tahan.ms;
      this.#tunda("tahan", this.tahan.ms, () => this.pastikan());
    }
    this.#lapor("tersambung", { nomor, nama: String(saya.name || saya.verifiedName || "").slice(0, 60), ...(this.tahan ? { pastikanSampai: this.tahan.sampai } : {}) });
    if (!this.tahan) this.#jadwalGrup(this.waktu.grup, urut);
  }
  /** Sudah tersambung, tetapi belum ada yang memastikan ini nomor toko yang benar. */
  perluDipastikan() {
    return !!this.tahan?.sampai;
  }
  /** Tokonya benar, atau waktunya habis tanpa ada yang keberatan: chat yang ditahan mulai dicatat. Tidak menunggu sampai semuanya tercatat. */
  pastikan() {
    const { tahan } = this;
    if (!tahan?.sampai) return;
    clearTimeout(this.jam.tahan);
    this.tahan = null;
    this.saatNomor({ nomor: this.sendiri[0], lid: this.sendiri[1] || "" });
    this.saatStatus({ pastikanSampai: 0 });
    const p = this.#serahkan(tahan.isi, tahan.lama).catch((e) => this.catat.error({ err: e.message }, "chat yang ditahan gagal dicatat"));
    this.berjalan.add(p);
    p.finally(() => this.berjalan.delete(p));
    if (this.hidup) this.#jadwalGrup(this.waktu.grup, this.urut);
  }

  async #tertutup(galat, tertaut) {
    const kode = galat?.output?.statusCode;
    this.hidup = false;
    this.catat.info({ kode, tertaut }, "sambungan tertutup");
    // Selalu terjadi setelah QR atau kode dipindai: WhatsApp minta disambung ulang, dan Baileys melakukannya sendiri.
    if (kode === DisconnectReason.restartRequired) {
      this.saatTaut(null);
      if (this.status !== "tersambung") this.#lapor("menyambung");
      return;
    }
    if ([DisconnectReason.loggedOut, DisconnectReason.forbidden, DisconnectReason.multideviceMismatch].includes(kode))
      return this.lepas("dikeluarkan", `Tautan dilepas dari ${this.hp} atau oleh WhatsApp. Tautkan lagi untuk ${this.gunanya}.`);
    if (kode === DisconnectReason.connectionReplaced) {
      await this.berhenti();
      return this.#lapor("kendala", { galat: "Sambungan ini diambil alih program lain. Tekan Sambung ulang." });
    }
    if (!tertaut) return this.#gagalTaut();
    // Sudah tertaut: Baileys menyambung ulang sendiri.
    if (this.status === "tersambung") this.#laporkanBilaLama();
  }

  /* ---------- pesan ---------- */
  #pilihan(sock = this.sock) {
    return { sendiri: this.sendiri, cariNomor: (lid) => sock?.signalRepository?.lidMapping?.getPNForLID?.(lid) ?? null };
  }
  async #baca(mentah) {
    const pilihan = this.#pilihan();
    const hasil = [];
    for (const m of mentah) {
      try {
        const x = await bacaPesan(m, pilihan);
        if (!x) continue;
        if (x.lid && x.lid !== x.nomor) this.buku.pindah(x.lid, x.nomor);
        if (x.namaWa) this.buku.catatNama(x.nomor, { wa: x.namaWa });
        if (x.pesan.tipe === "telepon" && !x.pesan.id.startsWith("telepon-")) this.telepon.catatan++; // catatan panggilan yang ikut di chat
        hasil.push(x);
      } catch (e) {
        this.catat.warn({ err: e.message }, "satu pesan tidak terbaca, dilewati");
      }
    }
    return hasil;
  }
  /** lama = nomor yang chatnya lebih tua dari masa baca. */
  async #serahkan(daftar, lama = new Set()) {
    if (this.tahan) {
      this.tahan.isi = this.tahan.isi.concat(daftar);
      for (const n of lama) this.tahan.lama.add(n);
      return;
    }
    if (lama.size) await this.saatLama(lama);
    if (!daftar.length) return;
    await this.saatPesan(daftar);
    for (const n of new Set(daftar.map((x) => x.nomor))) this.buku.tandaiPernahChat(n);
  }
  async #terimaPesan(mentah) {
    await this.#serahkan(await this.#baca(mentah));
  }
  /**
   * Kabar panggilan WhatsApp ke nomor toko. Yang dicatat hanya panggilan 1 lawan 1 yang diangkat (di HP toko): itu balasan toko lewat suara.
   * Tawaran panggilan diingat sebentar, karena kabar "diangkat" tidak selalu membawa nomor penelepon. Panggilan tidak terjawab tidak dicatat.
   * Diangkat terbaca dari kabar "accept", atau dari kabar selesai yang alasannya memuat kata accept (diangkat di perangkat lain, yaitu HP toko).
   */
  async #terimaPanggilan(daftar = []) {
    const kini = Date.now();
    const mentah = [];
    for (const c of [daftar].flat()) {
      if (!c?.id || c.isGroup || c.groupJid) continue;
      if (c.status === "offer") {
        const jid = [c.callerPn, c.from, c.chatId].find((j) => j && !jidDiabaikan(j));
        if (!jid || this.panggilan.has(c.id)) continue;
        if (this.panggilan.size >= MAKS_PANGGILAN) this.panggilan.delete(this.panggilan.keys().next().value);
        this.panggilan.set(c.id, { jid: jidNormalizedUser(jid), alt: c.callerPn && c.from ? jidNormalizedUser(c.from) : undefined, video: !!c.isVideo, sejak: kini });
        this.telepon.masuk++;
        continue;
      }
      const selesai = ["reject", "timeout", "terminate"].includes(c.status);
      const alasan = selesai ? this.akhirPanggilan.get(c.id) || "" : "";
      if (selesai) this.akhirPanggilan.delete(c.id);
      const p = this.panggilan.get(c.id);
      if (!p) continue;
      if (!p.diangkat && (c.status === "accept" || (c.status === "terminate" && /accept/.test(alasan)))) {
        p.diangkat = true;
        this.telepon.diangkat++;
        const t = c.date instanceof Date && Number.isFinite(c.date.getTime()) ? c.date.getTime() : kini;
        mentah.push({
          key: { id: `telepon-${c.id}`, remoteJid: p.jid, remoteJidAlt: p.alt, fromMe: false },
          messageTimestamp: Math.floor(Math.min(t, kini) / 1000),
          message: { callLogMesssage: { isVideo: p.video, callOutcome: 0 } },
        });
      }
      if (selesai) this.panggilan.delete(c.id);
    }
    for (const [id, p] of this.panggilan) if (kini - p.sejak > MAKS_DERING) this.panggilan.delete(id);
    if (mentah.length) await this.#serahkan(await this.#baca(mentah));
  }
  /** Riwayat dari HP datang bertahap. Dikumpulkan sebentar, lalu diproses per rombongan supaya tidak hilang bila mesin mati di tengah jalan. */
  async #terimaRiwayat(mentah) {
    const r = this.riwayat;
    const hasil = await this.#baca(mentah);
    for (const x of hasil) {
      if (x.pesan.at >= this.batasRiwayat) r.isi.push(x);
      else r.lama.add(x.nomor);
    }
    if (!r.isi.length && !r.lama.size) return;
    r.sejak ||= Date.now();
    const sisa = Math.max(0, r.sejak + this.waktu.maksRiwayat - Date.now());
    this.#tunda("riwayat", Math.min(this.waktu.riwayat, sisa), () => this.#prosesRiwayat());
  }
  async #prosesRiwayat() {
    const { isi, lama } = this.riwayat;
    this.riwayat = { isi: [], lama: new Set(), sejak: 0 };
    await this.#serahkan(isi, lama);
    this.catat.info({ pesan: isi.length, ...(this.tahan ? { ditahan: true } : {}) }, "riwayat chat diproses");
  }

  /* ---------- kontak dan grup ---------- */
  #catatKontak(daftar) {
    for (const c of daftar || []) {
      if (!c?.id || jidDiabaikan(c.id)) continue;
      const kunci = new Set([c.id, c.phoneNumber, c.lid].filter(Boolean).map((j) => kunciJid(jidNormalizedUser(j))).filter(Boolean));
      for (const k of kunci) this.buku.catatNama(k, { disimpan: c.name, wa: c.notify || c.verifiedName });
    }
  }
  #jadwalGrup(ms, urut) {
    this.#tunda("grup", ms, async () => {
      if (urut !== this.urut || !this.sock) return;
      try {
        await this.ambilGrup();
        this.#jadwalGrup(GRUP_ULANG, urut);
      } catch (e) {
        this.catat.warn({ err: e.message }, "daftar grup belum terbaca, dicoba lagi 10 menit lagi");
        this.#jadwalGrup(10 * 60e3, urut);
      }
    });
  }
  /** Hanya nama grup dan anggotanya. Isi chat grup tidak pernah dibaca. */
  async ambilGrup() {
    const { sock } = this;
    const semua = Object.values(await sock.groupFetchAllParticipating());
    const daftar = [];
    for (const g of semua) {
      const anggota = [];
      const tanpaNomor = [];
      for (const p of g.participants || []) {
        const kunci = [p.id, p.phoneNumber, p.lid].filter(Boolean).map((j) => kunciJid(jidNormalizedUser(j))).filter(Boolean);
        if (!kunci.length) continue;
        const orang = [...new Set(kunci)];
        anggota.push(orang);
        if (orang.every((k) => k.startsWith("lid"))) tanpaNomor.push([orang, p.id]);
      }
      const peta = tanpaNomor.length ? await Promise.resolve(sock.signalRepository?.lidMapping?.getPNsForLIDs?.(tanpaNomor.map(([, id]) => id))).catch(() => null) : null;
      for (const { lid, pn } of peta || []) {
        const kena = tanpaNomor.find(([orang]) => orang.includes(kunciJid(jidNormalizedUser(lid))));
        const nomor = kunciJid(jidNormalizedUser(pn));
        if (kena && nomor) kena[0].push(nomor);
      }
      daftar.push({ id: g.id, nama: g.subject || "", anggota });
    }
    this.saatGrup(daftar);
    this.catat.info({ grup: daftar.length }, "daftar grup dibaca");
    return daftar.length;
  }

  /* ---------- berhenti ---------- */
  /** buang = nomor yang belum dipastikan dilepas lagi: chatnya tidak pernah dicatat. */
  async berhenti({ buang = false } = {}) {
    const { sock, tutupAuth } = this;
    this.menutup = true;
    if (sock) {
      // Chat yang sudah diterima tetapi belum diserahkan Baileys keluar dulu, lalu ditunggu sampai selesai dicatat.
      await Promise.race([Promise.resolve(sock.disconnect?.()), delay(5000)]).catch(() => {});
      await Promise.race([Promise.allSettled([...this.berjalan]), delay(10e3)]);
    }
    this.urut++;
    if (this.tahan && buang) {
      this.tahan = null;
      this.riwayat = { isi: [], lama: new Set(), sejak: 0 };
    }
    if (this.riwayat.isi.length || this.riwayat.lama.size) await this.#prosesRiwayat().catch((e) => this.catat.error({ err: e.message }, "riwayat"));
    if (this.tahan) {
      // Penghubung dimatikan sebelum ada jawaban. WhatsApp hanya sekali mengirim riwayat, jadi dicatat sekarang.
      const { isi, lama } = this.tahan;
      this.tahan = null;
      await this.#serahkan(isi, lama).catch((e) => this.catat.error({ err: e.message }, "chat yang ditahan gagal dicatat"));
    }
    for (const j of Object.values(this.jam)) clearTimeout(j);
    this.jagaPutus = false;
    this.sock = null;
    this.tutupAuth = null;
    this.hidup = false;
    if (sock) {
      try {
        sock.ev.removeAllListeners?.();
        await Promise.race([Promise.resolve(sock.end?.(undefined)), delay(5000)]);
      } catch {
        /* sudah tertutup */
      }
    }
    try {
      tutupAuth?.();
    } catch {
      /* sudah tertutup */
    }
    this.buku.simpan();
  }
  #hapusBerkas() {
    for (const f of [this.berkas, `${this.berkas}-wal`, `${this.berkas}-shm`]) rmSync(f, { force: true });
  }
  /** Buang tautan di mesin ini. Dipakai bila tautannya sudah tidak berlaku atau dibatalkan. */
  async lepas(status = "belum", galat = "") {
    await this.berhenti({ buang: true });
    this.#hapusBerkas();
    this.sendiri = [];
    this.saatTaut(null);
    this.#lapor(status, { galat, ...(status === "belum" ? { nomor: "", nama: "" } : {}) });
  }
  /** Keluar dari WhatsApp nomor ini: hilang juga dari menu Perangkat tertaut di HP. */
  async putuskan(status = "belum", galat = "") {
    const { sock } = this;
    this.menutup = true; // kabar "keluar" dari WhatsApp tidak perlu diproses lagi
    if (sock) await Promise.race([Promise.resolve(sock.logout?.()), delay(5000)]).catch((e) => this.catat.warn({ err: e.message }, "keluar dari WhatsApp"));
    await this.lepas(status, galat);
    this.buku.hapus();
  }
}
