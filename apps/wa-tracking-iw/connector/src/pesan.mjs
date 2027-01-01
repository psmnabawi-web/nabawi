// Mengubah pesan WhatsApp (bentuk Baileys) menjadi pesan ringkas untuk mesin hitung: { id, arah, tipe, teks, at }.
import {
  getContentType, isHostedLidUser, isHostedPnUser, isJidBot, isJidBroadcast, isJidGroup, isJidMetaAI, isJidNewsletter, isJidStatusBroadcast, isLidUser, isPnUser, jidDecode,
  normalizeMessageContent,
} from "baileys";
import { nomorSah } from "../../shared/engine.mjs";

export const MAKS_TEKS = 1500;

// Bukan isi percakapan: reaksi, edit, hapus, polling, dan penanda album (fotonya datang sendiri-sendiri).
// Catatan panggilan dibaca sendiri di bacaPanggilan: yang tersambung dihitung sebagai balasan toko lewat suara.
const LEWATI = new Set([
  "protocolMessage", "reactionMessage", "encReactionMessage", "senderKeyDistributionMessage", "messageContextInfo", "pollUpdateMessage", "keepInChatMessage", "pinInChatMessage",
  "encEventResponseMessage", "botInvokeMessage", "requestPhoneNumberMessage", "albumMessage", "placeholderMessage", "secretEncryptedMessage",
  "encCommentMessage", "commentMessage", "statusMentionMessage",
]);

const nomorPn = (jid) => isPnUser(jid) || isHostedPnUser(jid);
const nomorLid = (jid) => isLidUser(jid) || isHostedLidUser(jid);

/** Yang dibaca hanya chat 1 lawan 1. Grup, status, saluran, dan bot tidak dibuka sama sekali. */
export function jidDiabaikan(jid) {
  if (!jid) return true;
  return !!(isJidGroup(jid) || isJidBroadcast(jid) || isJidStatusBroadcast(jid) || isJidNewsletter(jid) || isJidBot(jid) || isJidMetaAI(jid) || jid.endsWith("@call"));
}

/** Kunci nomor di database: "62812…" atau "lid…" bila WhatsApp menyembunyikan nomornya. "" bila bukan nomor orang. */
export function kunciJid(jid) {
  const angka = String(jidDecode(jid)?.user || "").replace(/\D/g, "");
  if (nomorPn(jid)) return nomorSah(angka) ? angka : "";
  if (nomorLid(jid)) return /^[0-9]{5,20}$/.test(angka) ? `lid${angka}` : "";
  return "";
}

/** Nomor lawan bicara. WhatsApp bisa memakai alamat tersembunyi (LID), jadi dicari dulu nomor aslinya. */
export async function kenaliNomor(key, cariNomor) {
  const jid = key.remoteJid;
  if (nomorPn(jid)) return { nomor: kunciJid(jid), lid: nomorLid(key.remoteJidAlt || "") ? kunciJid(key.remoteJidAlt) : "" };
  if (!nomorLid(jid)) return { nomor: "", lid: "" };
  const lid = kunciJid(jid);
  let pn = key.remoteJidAlt && nomorPn(key.remoteJidAlt) ? key.remoteJidAlt : null;
  if (!pn && cariNomor) pn = await Promise.resolve(cariNomor(jid)).catch(() => null);
  return { nomor: (pn && kunciJid(pn)) || lid, lid };
}

const gabung = (...x) => x.filter(Boolean).join(", ");

const bilangan = (x) => (x && typeof x === "object" && typeof x.toNumber === "function" ? x.toNumber() : Number(x) || 0);
const TERSAMBUNG = new Set([0, "CONNECTED", 4, "ACCEPTED_ELSEWHERE"]); // 4 = diangkat di perangkat lain milik nomor ini, yaitu HP toko

/**
 * Catatan panggilan WhatsApp (suara atau video). Hanya panggilan yang tersambung yang dihitung: toko sudah melayani lewat suara.
 * Panggilan tidak terjawab, ditolak, atau gagal menghasilkan null. dariSaya = toko yang menelepon.
 */
export function bacaPanggilan(catatan, dariSaya = false) {
  const detik = Math.max(0, Math.round(bilangan(catatan?.durationSecs)));
  const hasil = catatan?.callOutcome;
  if (!(TERSAMBUNG.has(hasil) || ((hasil === null || hasil === undefined) && detik > 0))) return null;
  const lama = detik >= 60 ? `tersambung ${Math.round(detik / 60)} mnt` : detik > 0 ? `tersambung ${detik} dtk` : dariSaya ? "tersambung" : "diangkat toko";
  return ["telepon", `${catatan.isVideo ? "Video dari" : "Dari"} ${dariSaya ? "toko" : "customer"}, ${lama}`];
}

/** Tipe dan teks dari isi pesan, atau null bila bukan isi percakapan. */
export function bacaIsi(message, { dariSaya = false } = {}) {
  const isi = normalizeMessageContent(message);
  // Nama isian ini di WhatsApp memang salah eja, jadi tidak dikenali sebagai jenis pesan oleh pustakanya.
  if (isi?.callLogMesssage) return bacaPanggilan(isi.callLogMesssage, dariSaya);
  const jenis = isi && getContentType(isi);
  if (!jenis || LEWATI.has(jenis)) return null;
  const c = isi[jenis] || {};
  switch (jenis) {
    case "conversation":
      return ["teks", isi.conversation];
    case "extendedTextMessage":
      return ["teks", c.text];
    case "imageMessage":
      return ["foto", c.caption];
    case "videoMessage":
    case "ptvMessage":
      return ["video", c.caption];
    case "audioMessage":
      return ["suara", ""];
    case "documentMessage":
      return ["dokumen", c.caption || c.fileName || c.title];
    case "stickerMessage":
    case "lottieStickerMessage":
    case "stickerPackMessage":
      return ["stiker", ""];
    case "locationMessage":
    case "liveLocationMessage":
      return ["lokasi", gabung(c.name, c.address)];
    case "contactMessage":
    case "contactsArrayMessage":
      return ["kontak", c.displayName];
    case "buttonsResponseMessage":
    case "templateButtonReplyMessage":
      return ["teks", c.selectedDisplayText];
    case "listResponseMessage":
      return ["teks", c.title || c.singleSelectReply?.selectedRowId];
    case "interactiveResponseMessage":
      return ["teks", c.body?.text];
    case "buttonsMessage":
      return ["teks", c.contentText];
    case "listMessage":
      return ["teks", gabung(c.title, c.description)];
    case "templateMessage":
      return ["teks", c.hydratedTemplate?.hydratedContentText || c.hydratedFourRowTemplate?.hydratedContentText || c.interactiveMessageTemplate?.body?.text];
    case "interactiveMessage":
      return ["teks", c.body?.text];
    case "pollCreationMessage":
    case "pollCreationMessageV2":
    case "pollCreationMessageV3":
      return ["teks", c.name];
    case "orderMessage":
      return ["pesanan", c.message || c.orderTitle];
    case "productMessage":
      return ["katalog", c.product?.title];
    default:
      return ["lain", ""];
  }
}

function waktu(t, sekarang) {
  const n = t && typeof t === "object" && typeof t.toNumber === "function" ? t.toNumber() : Number(t);
  // Jam HP customer yang salah tidak boleh membuat chat "dari masa depan".
  return Number.isFinite(n) && n > 0 ? Math.min(n * 1000, sekarang + 60e3) : sekarang;
}

/**
 * Pesan WhatsApp menjadi { nomor, lid, namaWa, pesan }, atau null bila tidak dihitung.
 * `sendiri` = kunci nomor toko itu sendiri, supaya catatan ke diri sendiri tidak ikut.
 */
export async function bacaPesan(msg, { cariNomor, sendiri = [], sekarang = Date.now() } = {}) {
  const key = msg?.key || {};
  if (!key.id || jidDiabaikan(key.remoteJid)) return null;
  const isi = bacaIsi(msg.message, { dariSaya: !!key.fromMe });
  if (!isi) return null;
  const telepon = isi[0] === "telepon"; // panggilan yang tersambung selalu dicatat sebagai balasan toko, siapa pun yang menelepon
  const { nomor, lid } = await kenaliNomor(key, cariNomor);
  if (!nomor || sendiri.includes(nomor) || (lid && sendiri.includes(lid))) return null;
  return {
    nomor,
    lid,
    namaWa: key.fromMe ? "" : String(msg.pushName || msg.verifiedBizName || "").trim().slice(0, 60),
    pesan: { id: String(key.id), arah: key.fromMe || telepon ? "keluar" : "masuk", tipe: isi[0], teks: String(isi[1] || "").slice(0, MAKS_TEKS), at: waktu(msg.messageTimestamp, sekarang) },
  };
}
