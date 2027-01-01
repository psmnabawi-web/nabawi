// Tiruan untuk uji: database di memori, dan WhatsApp yang bisa "dipindai" serta mengirim chat tanpa internet.
import { EventEmitter } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { sudahTertaut } from "../../src/perangkat.mjs";

export const diam = { info() {}, warn() {}, error() {}, fatal() {}, child() { return diam; } };
export const tunggu = (ms) => new Promise((ya) => setTimeout(ya, ms));
/** Tunggu sampai syaratnya terpenuhi. */
export async function sampai(syarat, ket = "syarat", batas = 4000) {
  for (const awal = Date.now(); ; await tunggu(5)) {
    const x = await syarat();
    if (x) return x;
    if (Date.now() - awal > batas) throw new Error(`Tidak tercapai: ${ket}`);
  }
}

/* ---------- database kecil di memori ---------- */
export function dbTiruan(awal = {}) {
  const isi = new Map(Object.entries(awal).map(([k, v]) => [k, new Map(Object.entries(v))]));
  const tulisan = [];
  const kol = (n) => (isi.has(n) || isi.set(n, new Map()), isi.get(n));
  const cap = (n, id) => ({ id, exists: kol(n).has(id), data: () => structuredClone(kol(n).get(id)) });
  const pilih = (n, syarat) => ({
    where: (f, op, v) => pilih(n, [...syarat, [f, op, v]]),
    async get() {
      const cocok = [...kol(n).keys()].filter((id) => syarat.every(([f, op, v]) => { const x = kol(n).get(id)[f]; return op === "==" ? x === v : op === ">=" ? x >= v : op === "<=" ? x <= v : x < v; }));
      return { docs: cocok.map((id) => cap(n, id)), size: cocok.length, empty: !cocok.length };
    },
  });
  return {
    isi, tulisan,
    baca: (n, id) => kol(n).get(id),
    collection: (n) => ({
      ...pilih(n, []),
      doc: (id) => ({
        id,
        get: async () => cap(n, id),
        async set(data, { merge } = {}) {
          tulisan.push(`${n}/${id}`);
          kol(n).set(id, structuredClone(merge ? { ...(kol(n).get(id) || {}), ...data } : data));
        },
        delete: async () => void kol(n).delete(id),
      }),
    }),
  };
}

/** Pengganti Gudang untuk menguji alur chat tanpa database. `rusak` = true membuat semua bacaan gagal. */
export class GudangTiruan {
  constructor() {
    this.sesi = new Map();
    this.isiChat = new Map();
    this.kontak = new Map();
    this.tulisSesi = 0;
    this.rusak = false;
  }
  #cek() {
    if (this.rusak) throw new Error("database tidak menjawab");
  }
  simpanSesi(id, x) {
    this.tulisSesi++;
    this.sesi.set(id, { ...(this.sesi.get(id) || {}), ...structuredClone(x) });
  }
  simpanChat(id, x) {
    this.isiChat.set(id, structuredClone(x));
  }
  simpanKontak(id, x) {
    const lama = this.kontak.get(id) || {};
    this.kontak.set(id, { ...lama, ...x, sesi: (lama.sesi || 0) + (x.sesi || 0) });
  }
  #ringkas = ([id, x]) => ({ id, toko: x.toko, nomor: x.nomor, kontak: x.kontak, mulai: x.mulai, akhir: x.akhir, nama: x.nama || "", namaWa: x.namaWa || "", kontakBaru: !!x.kontakBaru, menunggu: !!x.menunggu });
  async sesiTerbuka(sejak) {
    this.#cek();
    return [...this.sesi].filter(([, x]) => x.akhir >= sejak).map(this.#ringkas);
  }
  async sesiKontak(toko, kontak, batas) {
    this.#cek();
    const semua = [...this.sesi].filter(([, x]) => x.kontak === kontak).map(this.#ringkas).sort((a, b) => a.mulai - b.mulai);
    return { sesi: semua.slice(-batas), penuh: semua.length >= batas };
  }
  async chat(id) {
    this.#cek();
    return this.isiChat.has(id) ? structuredClone(this.isiChat.get(id).pesan) : null;
  }
  async kontakNomor(nomor) {
    this.#cek();
    return [...this.kontak.values()].filter((x) => x.nomor === nomor);
  }
  async *semuaChat() {
    for (const [id, x] of this.isiChat) yield { id, ...structuredClone(x), lama: structuredClone(this.sesi.get(id)) || null };
  }
  async kuras() {}
}

/* ---------- WhatsApp tiruan ---------- */
const galat = (kode) => Object.assign(new Error(`kode ${kode}`), { output: { statusCode: kode } });
const jeda = () => tunggu(1);

/**
 * Satu "HP toko". Kelakuannya meniru Baileys dengan autoConnect: false: tidak tertaut → QR, dipindai → ditutup kode 515 → menyambung sendiri → terbuka.
 * Seperti aslinya, minta kode sudah mengisi creds.me, sedangkan creds.account baru terisi setelah HP menyetujui,
 * dan connect() baru selesai setelah terbuka, atau gagal bila diputus sebelum itu.
 * hp.sambungan dipasang sebagai pengganti sambungan asli.
 * Pesan yang dikirim ke grup masuk ke hp.terkirim. hp.tolakKirim = kode balasan server WhatsApp bila kirimannya harus gagal.
 */
export class HpTiruan {
  constructor({ nomor, lid = "", nama = "IW Uji", grup = [], lidKeNomor = {}, kodeTaut = "ABCD2345" } = {}) {
    Object.assign(this, { nomor, lid, nama, grup, lidKeNomor, kodeTaut });
    this.sock = null;
    this.keluar = 0;
    this.terkirim = [];
    this.unggahan = [];
    this.sambungan = async ({ berkas, abaikan, riwayat, cariPesan, peramban }) => {
      const hp = this;
      hp.opsi = { abaikan, riwayat, cariPesan, peramban };
      const simpan = (isi) => writeFileSync(berkas, JSON.stringify(isi));
      const creds = () => JSON.parse(readFileSync(berkas, "utf8"));
      if (!existsSync(berkas)) simpan({});
      const ev = new EventEmitter();
      const kabar = (x) => ev.emit("connection.update", x);
      let menunggu; // janji connect() yang belum selesai
      const gagalkan = (e) => menunggu?.tidak(e);
      const sock = {
        ev,
        ws: new EventEmitter(), // kiriman asli dari server WhatsApp, sebelum diolah pustakanya
        user: undefined,
        signalRepository: { lidMapping: { getPNForLID: async (l) => hp.lidKeNomor[l] || null, getPNsForLIDs: async (d) => d.filter((l) => hp.lidKeNomor[l]).map((l) => ({ lid: l, pn: hp.lidKeNomor[l] })) } },
        async connect() {
          kabar({ connection: "connecting" });
          await jeda();
          if (hp.offline) {
            kabar({ connection: "close", lastDisconnect: { error: galat(408) } });
            throw galat(408);
          }
          if (creds().account) return buka();
          kabar({ qr: "QR-1" });
          return new Promise((ya, tidak) => (menunggu = { ya, tidak }));
        },
        async requestPairingCode(n) {
          if (hp.tolakKode) throw new Error("not-authorized");
          hp.kodeUntuk = n;
          simpan({ me: { id: n } });
          return hp.kodeTaut;
        },
        async groupFetchAllParticipating() {
          return Object.fromEntries(hp.grup.map((g) => [g.id, g]));
        },
        async groupMetadata(id) {
          const g = hp.grup.find((x) => x.id === id);
          if (!g) throw Object.assign(new Error("forbidden"), { data: 403, output: { statusCode: 500 } });
          return g;
        },
        // Semua nomor dianggap terdaftar di WhatsApp, kecuali yang ada di hp.bukanWa.
        async onWhatsApp(nomor) {
          return hp.bukanWa?.includes(nomor) ? [] : [{ jid: `${nomor}@s.whatsapp.net`, exists: true }];
        },
        async relayMessage(jid, message, { messageId, awaitServerAck }) {
          await jeda();
          if (hp.tolakKirim) throw galat(hp.tolakKirim);
          const foto = message.imageMessage;
          hp.terkirim.push({ jid, id: messageId, teks: foto ? foto.caption : message.extendedTextMessage.text, dipastikan: awaitServerAck === true, ...(foto ? { foto: { lebar: foto.width, tinggi: foto.height, jenis: foto.mimetype, kecil: foto.jpegThumbnail?.length || 0, alamat: foto.url } } : {}) });
          return messageId;
        },
        // Unggahan foto ke server WhatsApp. hp.tolakUnggah = true bila unggahannya harus gagal.
        async waUploadToServer(berkas, { mediaType }) {
          await jeda();
          if (hp.tolakUnggah) throw galat(503);
          hp.unggahan.push(mediaType);
          return { mediaUrl: `https://mmg.whatsapp.net/uji/${hp.unggahan.length}`, directPath: `/uji/${hp.unggahan.length}` };
        },
        async disconnect() {
          if (sock.ditutup) return;
          kabar({ connection: "close", lastDisconnect: { error: galat(428) } });
          gagalkan(new Error("Disconnected"));
        },
        async logout() {
          hp.keluar++;
          simpan({});
          kabar({ connection: "close", lastDisconnect: { error: galat(401) } });
        },
        async end() {
          sock.ditutup = true;
        },
      };
      function buka() {
        sock.user = { id: `${hp.nomor}:7@s.whatsapp.net`, lid: hp.lid ? `${hp.lid}:7@lid` : undefined, name: hp.nama };
        kabar({ connection: "open" });
        menunggu?.ya();
      }
      hp.sock = sock;
      hp.pindai = async () => {
        simpan({ me: { id: hp.nomor }, account: {} });
        kabar({ connection: "close", lastDisconnect: { error: galat(515) } });
        await jeda();
        kabar({ connection: "connecting" });
        await jeda();
        buka();
      };
      hp.putus = (kode) => {
        kabar({ connection: "close", lastDisconnect: { error: galat(kode) } });
        if (!creds().account) gagalkan(galat(kode));
      };
      hp.nyambungLagi = buka;
      hp.gantiQr = (qr) => kabar({ qr });
      return { sock, tertaut: () => sudahTertaut(creds()), tutup: () => {} };
    };
  }
  terima(...pesan) {
    this.sock.ev.emit("messages.upsert", { type: "notify", messages: pesan });
  }
  /** Kabar panggilan, seperti yang dikirim pustaka WhatsApp: tawaran, diangkat, ditolak, tidak terjawab, selesai. */
  panggilan(...kabar) {
    // Alasan panggilan berakhir hanya ada di kiriman aslinya, tidak ikut di kabar "call".
    for (const k of kabar) if (k.alasan) this.sock.ws.emit("CB:call", { tag: "call", attrs: {}, content: [{ tag: "terminate", attrs: { "call-id": k.id, reason: k.alasan } }] });
    this.sock.ev.emit("call", kabar.map(({ alasan, ...k }) => k));
  }
  riwayat(messages, contacts = []) {
    this.sock.ev.emit("messaging-history.set", { messages, contacts, chats: [] });
  }
}

let n = 0;
/** Pesan dalam bentuk Baileys. dari = "masuk" atau "keluar". */
export function waPesan(jid, teks, at, { dari = "masuk", nama = "", id = `WA${++n}`, alt, isi } = {}) {
  return { key: { remoteJid: jid.includes("@") ? jid : `${jid}@s.whatsapp.net`, remoteJidAlt: alt, fromMe: dari === "keluar", id }, message: isi === undefined ? { conversation: teks } : isi, messageTimestamp: Math.floor(at / 1000), pushName: nama || undefined };
}
