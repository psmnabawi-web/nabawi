// Nomor WhatsApp khusus yang mengirim laporan ke grup. Satu-satunya bagian penghubung yang mengirim pesan, dan hanya ke grup tujuan laporan.
// Chat yang masuk ke nomor ini tidak dibaca, tidak disimpan, dan tidak dihitung. Nomor toko tidak pernah memakai bagian ini.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateWAMessageFromContent, isJidGroup, jidNormalizedUser, prepareWAMessageMedia, proto } from "baileys";
import { KODE_PENGIRIM, POLA } from "../../shared/defaults.mjs";
import { Perangkat } from "./perangkat.mjs";
import { jidDiabaikan, kunciJid } from "./pesan.mjs";

const HARI = 24 * 3600e3;
const SIMPAN = 7 * HARI;
const MAKS_SIMPAN = 100;
const MAKS_GRUP = 400;

/**
 * Laporan yang sudah dikirim, disimpan di mesin selama 7 hari. HP anggota grup yang sedang mati meminta isinya sekali lagi waktu menyala.
 * Tanpa catatan ini, laporannya tampil "Menunggu pesan ini" di HP itu.
 */
export class PesanTerkirim {
  constructor({ berkas = "", catat, jam = Date.now }) {
    Object.assign(this, { berkas, catat, jam });
    this.isiPesan = new Map(); // id -> { at, grup, teks, foto }. foto = isi pesan bergambar dalam base64, fotonya sendiri tetap di server WhatsApp
    if (berkas && existsSync(berkas))
      try {
        this.isiPesan = new Map(Object.entries(JSON.parse(readFileSync(berkas, "utf8"))));
      } catch (e) {
        catat?.warn({ err: e.message }, "catatan laporan terkirim rusak, dimulai dari kosong");
      }
  }
  /** `foto` = isi pesan bergambar (hasil prepareWAMessageMedia), hanya untuk laporan yang dikirim bersama gambar. */
  catatPesan(id, grup, teks, foto) {
    this.isiPesan.delete(id);
    this.isiPesan.set(id, { at: this.jam(), grup, teks, ...(foto ? { foto: Buffer.from(proto.Message.encode(foto).finish()).toString("base64") } : {}) });
    for (const [k, x] of this.isiPesan) if (this.isiPesan.size > MAKS_SIMPAN || x.at < this.jam() - SIMPAN) this.isiPesan.delete(k);
    this.simpan();
  }
  /** Isi pesan dalam bentuk Baileys, atau undefined bila bukan laporan kita. */
  ambil(id) {
    const x = this.isiPesan.get(id);
    if (x?.foto)
      try {
        return proto.Message.decode(Buffer.from(x.foto, "base64"));
      } catch {
        // catatannya rusak: teksnya saja yang dikirim ulang
      }
    return x && { extendedTextMessage: { text: x.teks } };
  }
  keGrup(jid) {
    for (const x of this.isiPesan.values()) if (x.grup === jid) return true;
    return false;
  }
  simpan() {
    if (!this.berkas) return;
    try {
      writeFileSync(`${this.berkas}.baru`, JSON.stringify(Object.fromEntries(this.isiPesan)), { mode: 0o600 });
      renameSync(`${this.berkas}.baru`, this.berkas);
    } catch (e) {
      this.catat?.error({ err: e.message }, "catatan laporan terkirim tidak bisa disimpan");
    }
  }
  hapus() {
    this.isiPesan.clear();
    if (this.berkas) rmSync(this.berkas, { force: true });
  }
}

const kodeGalat = (e) => Number(typeof e?.data === "number" ? e.data : e?.output?.statusCode) || 0;
/** Alasan WhatsApp menolak, dalam bahasa yang dipahami admin. semua = pasti sama untuk grup lain, jadi sisanya tidak perlu dicoba dulu. */
function alasanWa(e, saatBaca) {
  const kode = kodeGalat(e);
  if (kode === 429) return { semua: true, alasan: "WhatsApp sedang membatasi kiriman dari nomor pengirim" };
  if ([408, 409, 428].includes(kode)) return { semua: true, alasan: "WhatsApp belum menjawab" };
  if ([401, 403, 406].includes(kode)) return { alasan: "Nomor pengirim bukan anggota grup ini, atau tidak boleh mengirim ke sini" };
  if (kode === 404 || (saatBaca && kode === 400)) return { alasan: "Grupnya tidak ditemukan. Perbarui daftar grup, lalu pilih lagi" };
  return { alasan: `WhatsApp menolak${kode ? ` (kode ${kode})` : ""}` };
}

export class Pengirim extends Perangkat {
  /** Sama seperti Perangkat, tanpa saatPesan dan saatLama. saatGrup(daftar) berisi [{ id, nama, tutup }]. */
  constructor({ folder, catat, jam = Date.now, waktu, ...lain }) {
    const terkirim = new PesanTerkirim({ berkas: join(folder, "laporan-terkirim.json"), catat, jam });
    super(KODE_PENGIRIM, {
      ...lain, folder, catat, buku: terkirim, bacaChat: false, hp: "HP nomor pengirim", gunanya: "mengirim laporan lagi",
      waktu: { grup: 3e3, ...waktu }, // orangnya sedang menunggu di depan layar untuk memilih grup
      opsiSambungan: {
        // Dari grup tujuan hanya tanda terima yang dibutuhkan. Grup lain dan status tidak dibuka sama sekali.
        abaikan: (jid) => (isJidGroup(jid) ? !terkirim.keGrup(jid) : jidDiabaikan(jid)),
        riwayat: false,
        cariPesan: async (key) => terkirim.ambil(key?.id),
      },
    });
    this.terkirim = terkirim;
  }

  /** "" bila siap mengirim. */
  kendala() {
    if (this.hidup) return "";
    return this.adaTautan() && !this.sedangTaut() ? "Nomor pengirim laporan sedang tidak tersambung" : "Nomor pengirim laporan belum ditautkan";
  }
  /** Grup yang hanya bisa diisi admin, sedangkan nomor ini bukan adminnya. */
  #tertutup(meta) {
    if (!meta.announce) return false;
    const saya = (meta.participants || []).find((p) => [p.id, p.phoneNumber, p.lid].filter(Boolean).some((j) => this.sendiri.includes(kunciJid(jidNormalizedUser(j)))));
    return !saya?.admin;
  }
  /** Nama grup yang diikuti nomor ini, untuk pilihan grup tujuan. Isi chat dan anggotanya tidak disimpan. */
  async ambilGrup() {
    const semua = Object.values(await this.sock.groupFetchAllParticipating());
    const daftar = semua
      .filter((g) => POLA.grup.test(g?.id || "") && !g.isCommunity)
      .map((g) => ({ id: g.id, nama: String(g.subject || "").replace(/\s+/g, " ").trim().slice(0, 80) || "Tanpa nama", ...(this.#tertutup(g) ? { tutup: true } : {}) }))
      .sort((a, b) => a.nama.localeCompare(b.nama))
      .slice(0, MAKS_GRUP);
    await this.saatGrup(daftar);
    this.catat.info({ grup: daftar.length }, "daftar grup pengirim dibaca");
    return daftar.length;
  }
  /**
   * Kirim satu pesan teks ke satu grup. Tidak pernah melempar galat: { ok } atau { ok: false, alasan, semua }.
   * Baru dianggap terkirim setelah server WhatsApp menerimanya. id yang sama boleh dikirim ulang, di grup tetap tampil sekali.
   */
  async kirim(grup, teks, id) {
    return this.#kirimIsi(grup, teks, id, () => ({ extendedTextMessage: { text: teks } }));
  }
  /**
   * Kirim satu foto dengan keterangan ke satu grup. foto = { jpeg, lebar, tinggi, kecil } dari gambar.mjs.
   * Bila fotonya tidak bisa diunggah, hasilnya { ok: false, gambar: true }: pemanggilnya lalu mengirim teks saja, supaya laporannya tetap sampai.
   */
  async kirimGambar(grup, { jpeg, lebar, tinggi, kecil, teks }, id) {
    return this.#kirimIsi(grup, teks, id, async () => {
      try {
        return await this.#unggah({ jpeg, lebar, tinggi, kecil, teks });
      } catch (e) {
        this.catat.warn({ kode: kodeGalat(e), err: e.message }, "gambar laporan tidak bisa diunggah");
        throw Object.assign(new Error("gambar"), { gambar: true });
      }
    });
  }
  /** Mengunggah foto ke server WhatsApp tanpa mengirim pesan apa pun. Hasilnya isi pesan bergambar yang siap dikirim. */
  #unggah({ jpeg, lebar, tinggi, kecil, teks = "" }) {
    return prepareWAMessageMedia({ image: jpeg, mimetype: "image/jpeg", caption: teks, width: lebar, height: tinggi, jpegThumbnail: kecil }, { upload: this.sock.waUploadToServer, mediaUploadTimeoutMs: 60e3 });
  }
  /** Mencoba mengunggah satu foto, tanpa mengirim apa pun ke siapa pun. true = server WhatsApp menerimanya. Tidak pernah melempar galat. */
  async ujiUnggah(foto) {
    if (this.kendala()) return false;
    try {
      return !!(await this.#unggah(foto)).imageMessage?.url;
    } catch (e) {
      this.catat.warn({ kode: kodeGalat(e), err: e.message }, "uji unggah gambar gagal");
      return false;
    }
  }
  async #kirimIsi(grup, teks, id, isi) {
    const kendala = this.kendala();
    if (kendala) return { ok: false, semua: true, alasan: kendala };
    const { sock } = this;
    let meta;
    try {
      meta = await sock.groupMetadata(grup);
    } catch (e) {
      this.catat.warn({ kode: kodeGalat(e) }, "grup tujuan tidak terbaca");
      return { ok: false, ...alasanWa(e, true) };
    }
    if (this.#tertutup(meta)) return { ok: false, alasan: "Hanya admin grup yang bisa mengirim di grup ini. Jadikan nomor pengirim admin grupnya" };
    let pesan;
    try {
      pesan = await isi();
    } catch (e) {
      if (e?.gambar) return { ok: false, gambar: true, alasan: "Gambar grafik tidak bisa diunggah ke WhatsApp" };
      throw e;
    }
    this.terkirim.catatPesan(id, grup, teks, pesan.imageMessage ? pesan : undefined);
    try {
      const { message } = generateWAMessageFromContent(grup, pesan, { userJid: sock.user.id, messageId: id, ephemeralExpiration: meta.ephemeralDuration || undefined });
      await sock.relayMessage(grup, message, { messageId: id, awaitServerAck: true });
      return { ok: true };
    } catch (e) {
      this.catat.warn({ kode: kodeGalat(e), err: e.message }, "laporan belum diterima WhatsApp");
      return { ok: false, ...alasanWa(e, false) };
    }
  }
}
