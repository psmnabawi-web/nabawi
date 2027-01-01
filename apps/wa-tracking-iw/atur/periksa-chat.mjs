// Hanya membaca. Mencari chat yang masih tertulis "menunggu balasan" padahal toko sudah menulis lagi ke nomor yang sama
// sesudah jeda sesi (bawaan 12 jam), sehingga balasannya tercatat di chat berikutnya.
//   FIREBASE_TOKEN=... node atur/periksa-chat.mjs
//
// Hasilnya tampil di log repo publik, jadi yang dicetak hanya persen dan jarak waktu. Toko, nama, nomor, isi chat, dan jumlah chat tidak.
import { pathToFileURL } from "node:url";
import { Henti, buatApi, cariProyek, catat } from "../scripts/google.mjs";
import { SETELAN_AWAL } from "../shared/defaults.mjs";
import { chatCustomer, kenaliSemua, menungguBalasan, pesanPamit, tambahHari, wib } from "../shared/engine.mjs";
import { angkaTren, pencariToko, rentangTren, tanggalHitung } from "../shared/harian.mjs";
import { sebutRentang } from "../shared/laporan.mjs";
import { skalaTren } from "../shared/grafik-tren.mjs";

const JAM = 3600e3;

/**
 * sesi: [{ kontak, mulai, akhir, menunggu, menungguSejak, nKeluar, awalMasuk, jenis, hasil }], semuanya yang berakhir dalam 48 jam terakhir.
 * Hasil: tunggu = yang sekarang tertulis menunggu, ditulisLagi = toko sudah menulis lagi di chat berikutnya (jarak dalam jam),
 * ganda = nomor yang sama dihitung menunggu lebih dari sekali.
 */
export function tertinggal(sesi, now) {
  const per = new Map();
  for (const s of sesi) {
    if (!per.has(s.kontak)) per.set(s.kontak, []);
    per.get(s.kontak).push(s);
  }
  const hasil = { tunggu: 0, ditulisLagi: [], ganda: 0 };
  for (const daftar of per.values()) {
    daftar.sort((a, b) => a.mulai - b.mulai);
    daftar.forEach((s, i) => {
      if (!menungguBalasan(s, now)) return;
      hasil.tunggu++;
      const sesudah = daftar.slice(i + 1);
      const lanjut = sesudah.find((x) => x.nKeluar > 0);
      if (lanjut) hasil.ditulisLagi.push({ jarak: (lanjut.mulai - (s.menungguSejak || s.akhir)) / JAM, dimulaiToko: !lanjut.awalMasuk });
      else if (sesudah.some((x) => menungguBalasan(x, now))) hasil.ganda++;
    });
  }
  return hasil;
}

const persen = (n, dari) => (dari ? `${Math.round((n / dari) * 1000) / 10}%` : "0%");
/** Kalimat untuk log. */
export function ringkas({ tunggu, ditulisLagi, ganda }) {
  if (!tunggu) return ["Tidak ada chat yang tertulis menunggu balasan."];
  const kelompok = [[12, 18], [18, 24], [24, 36], [36, 48]].map(([a, b]) => [`${a} sampai ${b} jam`, ditulisLagi.filter((x) => x.jarak >= a && x.jarak < b).length]).filter(([, n]) => n);
  return [
    `Dari chat yang sekarang tertulis menunggu balasan: ${persen(ditulisLagi.length, tunggu)} sudah ditulis toko lagi di chat berikutnya, ${persen(ganda, tunggu)} nomor yang sama terhitung dua kali`,
    `Yang ditulis lagi: ${persen(ditulisLagi.filter((x) => x.dimulaiToko).length, ditulisLagi.length)} toko yang menulis lebih dulu, sisanya customer menulis lagi lalu dibalas`,
    `Jarak dari chat customer terakhir ke chat berikutnya: ${kelompok.map(([k, n]) => `${k} ${persen(n, ditulisLagi.length)}`).join(", ") || "-"}`,
    `Ada yang jaraknya 23,5 sampai 24 jam dan toko menulis lebih dulu: ${ditulisLagi.some((x) => x.dimulaiToko && x.jarak >= 23.5 && x.jarak < 24) ? "ya" : "tidak"}`,
  ];
}

/**
 * Telepon yang tersambung dihitung sebagai balasan toko. Ini memastikan hitungannya sudah sampai ke chat sungguhan.
 * Yang dicetak hanya ya atau tidak dan persen, bukan jumlah chat.
 */
export function ringkasTelepon(sesi, now) {
  const ada = sesi.filter((s) => s.telepon === true && s.jenis === "customer");
  if (!ada.length) return "Chat customer 48 jam terakhir yang dijawab lewat telepon: belum ada yang tercatat";
  return `Chat customer 48 jam terakhir yang dijawab lewat telepon: sudah ada yang tercatat, ${persen(ada.filter((s) => !menungguBalasan(s, now)).length, ada.length)} di antaranya tidak lagi dihitung menunggu balasan`;
}

/**
 * Ucapan pamit customer ("makasih infonya, nanti saya ke sana") tidak dihitung menunggu. Sesudah penghubung menghitung ulang chat lama,
 * tidak boleh ada lagi chat yang mulai menunggu tepat pada ucapan pamit di pesan terakhirnya. Yang dicetak hanya ada atau tidak ada.
 */
export function ringkasPamit(sesi, now, setelan) {
  const sisa = sesi.some((s) => menungguBalasan(s, now) && s.menungguSejak === s.akhir && pesanPamit({ tipe: "teks", teks: String(s.teksAkhir || "").replace(/…$/, "") }, setelan));
  return `Chat yang masih tertulis menunggu sejak ucapan pamit customer: ${sisa ? "masih ada" : "tidak ada"}`;
}

/**
 * Grafik tren di rekap pagi harus memuat semua hari sejak aplikasi dipasang. `tren` = hasil angkaTren, `target` = target respon dalam menit.
 * Yang dicetak hanya tanggal, banyaknya hari, dan persen: toko yang punya angka, dan titik yang digambar terpotong.
 * Angka respon, nama toko, dan jumlah chat tidak.
 */
export function ringkasTren(tren, target = SETELAN_AWAL.slaMenit) {
  const ramai = tren.toko.filter((t) => t.periode.n);
  const hariIsi = ramai.map((t) => t.harian.filter((x) => x.n).length);
  const menit = [tren.semua, ...tren.toko].flatMap((t) => t.harian.filter((x) => x.n).map((x) => x.rata / 60));
  const { maks } = skalaTren(menit, target);
  return [
    `Grafik tren rekap pagi: ${sebutRentang(tren)}. Toko yang punya angka: ${tren.tanggal.map((t, i) => `${Number(t.slice(8))}/${Number(t.slice(5, 7))} ${persen(tren.toko.filter((x) => x.harian[i].n).length, tren.toko.length)}`).join(", ")}`,
    ramai.length
      ? `Di grafik itu ${persen(hariIsi.filter((n) => n > 1).length, tren.toko.length)} toko punya garis lebih dari satu hari. Paling sedikit ${Math.min(...hariIsi)} hari, paling banyak ${Math.max(...hariIsi)} hari`
      : "Di grafik itu belum ada toko yang punya angka",
    `Titik grafik yang digambar terpotong karena jauh di atas yang lain: ${persen(menit.filter((x) => x > maks).length, menit.length)}`,
  ];
}

/**
 * Chat customer yang balasannya tercatat di chat berikutnya (jeda lebih dari 12 jam), per tanggal. Yang dicetak hanya persen:
 * toko yang punya chat customer di tanggal itu, dan chat yang balasannya ada di chat berikutnya.
 */
export function ringkasLanjut(tren, sesi, toko, setelan) {
  const cari = pencariToko(toko);
  const aktif = new Set(tren.toko.map((t) => t.kode));
  const per = new Map(tren.tanggal.map((t) => [t, { toko: new Set(), n: 0, lanjut: 0 }]));
  for (const s of sesi) {
    const x = aktif.has(s.toko) && chatCustomer(s) ? per.get(tanggalHitung(s, cari, setelan)) : null;
    if (!x) continue;
    x.n++;
    x.toko.add(s.toko);
    if ((s.respon === null || s.respon === undefined) && s.menunggu && s.dilanjutkan) x.lanjut++;
  }
  const tgl = (t) => `${Number(t.slice(8))}/${Number(t.slice(5, 7))}`;
  const baris = [...per];
  return [
    `Toko yang punya chat customer: ${baris.map(([t, x]) => `${tgl(t)} ${persen(x.toko.size, aktif.size)}`).join(", ")}`,
    `Chat customer yang balasannya tercatat di chat berikutnya: ${baris.map(([t, x]) => `${tgl(t)} ${persen(x.lanjut, x.n)}`).join(", ")}`,
  ];
}

/* ---------- Firestore lewat REST ---------- */
const biasa = (v) => {
  if (v?.mapValue) return bacaIsi(v.mapValue.fields);
  if (v?.arrayValue) return (v.arrayValue.values || []).map(biasa);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  return v.stringValue ?? v.timestampValue ?? Number(v.integerValue ?? v.doubleValue ?? 0);
};
const bacaIsi = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, biasa(v)]));

async function jalan() {
  const api = buatApi();
  const proyek = await cariProyek(api);
  if (!proyek) throw new Henti("Project WA Tracking Inti Warna belum ada.");
  const alamat = `https://firestore.googleapis.com/v1/projects/${proyek}/databases/(default)/documents`;
  const now = Date.now();
  // Customer, perlu dicek, atau internal ditentukan dengan cara yang sama dengan aplikasi: daftar nomor dan pengaturan terbaru.
  const [setelan, manual, otomatis] = await Promise.all(["wtSetelan/app", "wtInternal/manual", "wtInternal/otomatis"].map(async (x) => {
    const d = await api("GET", `${alamat}/${x}`);
    if (!d.ok && d.status !== 404) throw new Henti("Pengaturan atau daftar nomor internal tidak terbaca.");
    return bacaIsi(d.j?.fields);
  }));
  const daftar = { isi: manual.isi || {}, customer: manual.customer || {}, tokoIw: otomatis.tokoIw || {}, pengirim: otomatis.pengirim || [], grup: otomatis.grup || {}, multi: otomatis.multi || {}, sering: otomatis.sering || {} };
  const kolom = ["kontak", "nomor", "nama", "namaWa", "kataDalam", "mulai", "akhir", "menunggu", "menungguSejak", "nKeluar", "awalMasuk", "hasil", "telepon", "teksAkhir"];
  const r = await api("POST", `${alamat}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: "wtSesi" }],
      where: { fieldFilter: { field: { fieldPath: "akhir" }, op: "GREATER_THAN_OR_EQUAL", value: { integerValue: String(now - 48 * JAM) } } },
      select: { fields: kolom.map((fieldPath) => ({ fieldPath })) },
    },
  });
  if (!r.ok || !Array.isArray(r.j)) throw new Henti("Daftar chat tidak terbaca.");
  const sesi = r.j.filter((x) => x.document).map((x) => bacaIsi(x.document.fields)).filter((s) => s.kontak);
  const dipakai = { ...SETELAN_AWAL, ...setelan };
  const dikenali = kenaliSemua(sesi, daftar, dipakai);
  ringkas(tertinggal(dikenali, now)).forEach(catat);
  catat(ringkasTelepon(dikenali, now));
  catat(ringkasPamit(dikenali, now, dipakai));

  // Grafik tren rekap pagi dari chat sungguhan, dihitung dengan cara yang sama dengan penghubung.
  const hariIni = wib(now).tanggal;
  const kemarin = tambahHari(hariIni, -1);
  const kolomTren = ["toko", "tanggal", "kontak", "nomor", "nama", "namaWa", "kataDalam", "mulai", "akhir", "menunggu", "menungguSejak", "nKeluar", "awalMasuk", "respon", "hasil", "luar", "luarAt"];
  const batas = (op, tanggal) => ({ fieldFilter: { field: { fieldPath: "tanggal" }, op, value: { stringValue: tanggal } } });
  const [dToko, dTren] = await Promise.all([
    api("GET", `${alamat}/wtToko?pageSize=300`),
    api("POST", `${alamat}:runQuery`, {
      structuredQuery: {
        from: [{ collectionId: "wtSesi" }],
        where: { compositeFilter: { op: "AND", filters: [batas("GREATER_THAN_OR_EQUAL", tambahHari(rentangTren(kemarin).dari, -1)), batas("LESS_THAN_OR_EQUAL", hariIni)] } },
        select: { fields: kolomTren.map((fieldPath) => ({ fieldPath })) },
      },
    }),
  ]);
  if (!dToko.ok || !dTren.ok || !Array.isArray(dTren.j)) throw new Henti("Chat untuk grafik tren tidak terbaca.");
  const toko = (dToko.j.documents || []).map((d) => ({ ...bacaIsi(d.fields), kode: d.name.split("/").pop() }));
  const waktu = (x) => (typeof x.luarAt === "string" ? { ...x, luarAt: Date.parse(x.luarAt) } : x);
  const isi = kenaliSemua(dTren.j.filter((x) => x.document).map((x) => waktu(bacaIsi(x.document.fields))), daftar, dipakai);
  const tren = angkaTren({ toko, sesi: isi, setelan: dipakai, hari: kemarin, now });
  ringkasTren(tren, dipakai.slaMenit).forEach(catat);
  ringkasLanjut(tren, isi, toko, dipakai).forEach(catat);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  jalan().catch((e) => {
    console.error(e instanceof Henti ? `BERHENTI: ${e.message}` : "BERHENTI: pemeriksaan gagal.");
    process.exit(1);
  });
}
