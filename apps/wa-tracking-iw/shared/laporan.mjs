// Teks laporan WhatsApp untuk grup. Dipakai penghubung (kirim) dan web (pratinjau), jadi isi pratinjau = isi yang dikirim.
import { rekap, rekapKru, menungguBalasan, samarkanNomor, wib, kelompokkan, namaWaktu, tandaSesi } from "./engine.mjs";

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function tanggalPanjang(tanggal) {
  const [y, m, d] = tanggal.split("-").map(Number);
  return `${HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${BULAN[m - 1]} ${y}`;
}
export function durasi(detik) {
  if (detik === null || detik === undefined || !Number.isFinite(detik)) return "-";
  if (detik < 60) return `${Math.round(detik)} dtk`;
  const m = Math.round(detik / 60);
  if (m < 60) return `${m} mnt`;
  const j = Math.floor(m / 60);
  if (j < 24) return m % 60 ? `${j} jam ${m % 60} mnt` : `${j} jam`;
  return j % 24 ? `${Math.floor(j / 24)} hari ${j % 24} jam` : `${Math.floor(j / 24)} hari`;
}
const pct = (x) => (x === null || x === undefined ? "-" : `${Math.round(x * 100)}%`);
const rp = (n) => `Rp ${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const jamTitik = (hhmm) => String(hhmm).replace(":", ".");
/** Chat yang sengaja tidak masuk Leads, supaya angkanya bisa ditelusuri. */
const tidakDihitung = (r) => {
  const isi = [r.internal && `${r.internal} chat internal`, r.sapa && `${r.sapa} belum bertanya`, r.cek && `${r.cek} perlu dicek`, r.bukan && `${r.bukan} bukan calon pembeli`].filter(Boolean);
  return isi.length ? `Tidak dihitung leads: ${isi.join(", ")}` : "";
};
const closing = (r, setelan) => `Closing: ${r.closing} (${pct(r.konversi)}), target ${pct(setelan.targetKonversi)}${r.nilai ? `, nilai ${rp(r.nilai)}` : ""}`;

/** Sesi yang masuk laporan ini. blok kosong = satu hari penuh. */
const pilih = (sesi, tanggal, blok) => sesi.filter((s) => s.tanggal === tanggal && (!blok || s.waktu === blok));
function barisBulan(sesi, tanggal, setelan, now) {
  const awal = `${tanggal.slice(0, 7)}-01`;
  const isi = sesi.filter((s) => s.tanggal >= awal && s.tanggal <= tanggal);
  const r = rekap(isi, setelan, now);
  if (!r.leads || awal === tanggal) return "";
  return `Bulan ini sampai ${Number(tanggal.slice(8))} ${BULAN[Number(tanggal.slice(5, 7)) - 1]}: ${r.leads} leads, dalam ${setelan.slaMenit} menit ${pct(r.slaPersen)}, closing ${r.closing} (${pct(r.konversi)})${r.nilai ? `, ${rp(r.nilai)}` : ""}`;
}

/**
 * Laporan satu toko. `blok` = kode blok waktu bila laporan per blok, kosong bila harian.
 * `sesi` boleh berisi satu bulan: angka hari dan angka bulan dipisah di sini.
 */
export function teksLaporanToko({ toko, sesi, tanggal, setelan, now = Date.now(), blok = "", putus = false }) {
  const milik = sesi.filter((s) => s.toko === toko.kode);
  const isi = pilih(milik, tanggal, blok);
  const r = rekap(isi, setelan, now);
  const baris = [`*Laporan WA ${toko.nama}*`, `${tanggalPanjang(tanggal)}${blok ? ` (${namaWaktu(blok, setelan)})` : ""}`, ""];
  if (putus) baris.push("WhatsApp toko sedang tidak tersambung, jadi angkanya bisa kurang. Kepala toko buka menu WhatsApp Toko di aplikasi.", "");
  if (!r.semua) baris.push("Belum ada chat yang tercatat.");
  else {
    const lain = tidakDihitung(r);
    baris.push(
      `Leads: ${r.leads} customer bertanya${r.kontakBaru ? ` (${r.kontakBaru} nomor baru)` : ""}`,
      ...(lain ? [lain] : []),
      `Respon pertama: ${durasi(r.responMedian)} (median)`,
      `Dalam ${setelan.slaMenit} menit: ${pct(r.slaPersen)}${r.slaDasar ? ` (${r.slaOk} dari ${r.slaDasar} yang dibalas)` : ""}, target ${pct(setelan.targetSla)}`,
      `Tidak dibalas: ${r.tidakDibalas}`,
      `Hot ${r.hot}, Warm ${r.warm}, Cold ${r.cold}`,
      closing(r, setelan),
    );
    if (r.followUp) baris.push(`Follow up dari toko: ${r.followUp}, dibalas ${r.followUpDibalas}`);
  }
  const tugas = [];
  const tunggu = milik.filter((s) => menungguBalasan(s, now)).sort((a, b) => a.menungguSejak - b.menungguSejak);
  if (tunggu.length) {
    const hari = wib(now).tanggal;
    const contoh = tunggu.slice(0, 5).map((s) => {
      const w = wib(s.menungguSejak);
      return `${s.nama || "Tanpa nama"} (${samarkanNomor(s.nomor)}) sejak ${w.tanggal === hari ? "" : "kemarin "}${jamTitik(w.hhmm)}`;
    });
    tugas.push(`Balas ${tunggu.length} chat yang menunggu:\n   - ${contoh.join("\n   - ")}${tunggu.length > 5 ? `\n   - dan ${tunggu.length - 5} lainnya` : ""}`);
  }
  if (r.perluTandai) tugas.push(`Tandai hasil ${r.perluTandai} chat di aplikasi.`);
  const belumDiajak = isi.filter((s) => tandaSesi(s, setelan, now, toko).includes("ajak")).length;
  if (belumDiajak) tugas.push(`Ajak beli ${belumDiajak} customer Hot atau Warm yang belum ditawari kirim, nota, atau datang.`);
  const nomorCek = new Set(isi.filter((s) => s.jenis === "cek").map((s) => s.nomor)).size;
  if (nomorCek) tugas.push(`Pastikan ${nomorCek} nomor di menu Leads, bagian Perlu dicek: customer atau internal.`);
  if (tugas.length) baris.push("", "*Dikerjakan sekarang*", ...tugas.map((t, i) => `${i + 1}. ${t}`));
  const kru = rekapKru(isi, setelan, now);
  if (kru.daftar.length) {
    baris.push("", "*Per kru*", ...kru.daftar.slice(0, 10).map((k, i) => `${i + 1}. ${k.nama}: ${k.leads} leads, respon ${durasi(k.responMedian)}, closing ${k.closing}`));
    if (kru.tanpa) baris.push(`Belum ada nama kru: ${kru.tanpa} leads`);
  }
  const bulan = barisBulan(milik, tanggal, setelan, now);
  if (bulan) baris.push("", bulan);
  return baris.join("\n");
}

/** Rekap semua toko untuk grup manajemen. */
export function teksLaporanManajemen({ toko, sesi, perangkat = {}, tanggal, setelan, now = Date.now(), blok = "" }) {
  const aktif = toko.filter((t) => t.aktif !== false);
  const kode = new Set(aktif.map((t) => t.kode));
  const semua = sesi.filter((s) => kode.has(s.toko));
  const isi = pilih(semua, tanggal, blok);
  const total = rekap(isi, setelan, now);
  const lain = tidakDihitung(total);
  const per = kelompokkan(isi, (s) => s.toko);
  const tunggu = kelompokkan(semua.filter((s) => menungguBalasan(s, now)), (s) => s.toko);
  const nTunggu = [...tunggu.values()].reduce((a, b) => a + b.length, 0);
  const baris = [
    "*Rekap WA Inti Warna*",
    `${tanggalPanjang(tanggal)}${blok ? ` (${namaWaktu(blok, setelan)})` : ""}`,
    "",
    `Leads: ${total.leads} customer bertanya${total.kontakBaru ? ` (${total.kontakBaru} nomor baru)` : ""}`,
    ...(lain ? [lain] : []),
    `Respon pertama: ${durasi(total.responMedian)} (median)`,
    `Dalam ${setelan.slaMenit} menit: ${pct(total.slaPersen)}, target ${pct(setelan.targetSla)}`,
    `Tidak dibalas: ${total.tidakDibalas}`,
    closing(total, setelan),
    `Menunggu balasan sekarang: ${nTunggu}`,
    "",
    "*Per toko*",
  ];
  const bantu = [];
  const putus = [];
  for (const t of aktif) {
    const r = rekap(per.get(t.kode) || [], setelan, now);
    const p = perangkat[t.kode];
    if (!p || p.status !== "tersambung") putus.push(t.pendek || t.nama);
    if (!r.semua) {
      baris.push(`${t.pendek || t.nama}: belum ada data`);
      continue;
    }
    baris.push(`${t.pendek || t.nama}: ${r.leads} leads, dalam target ${pct(r.slaPersen)}, tidak dibalas ${r.tidakDibalas}, closing ${r.closing}`);
    const n = (tunggu.get(t.kode) || []).length;
    const sebab = [];
    if (r.slaPersen !== null && r.slaPersen < setelan.targetSla) sebab.push(`dalam target ${pct(r.slaPersen)}`);
    if (r.tidakDibalas) sebab.push(`${r.tidakDibalas} tidak dibalas`);
    if (n) sebab.push(`${n} masih menunggu`);
    if (sebab.length) bantu.push({ skor: (r.slaPersen ?? 1) - (n + r.tidakDibalas) / 50, teks: `${t.pendek || t.nama}: ${sebab.join(", ")}` });
  }
  bantu.sort((a, b) => a.skor - b.skor);
  if (bantu.length) baris.push("", "*Perlu dibantu lebih dulu*", ...bantu.slice(0, 3).map((b, i) => `${i + 1}. ${b.teks}`));
  if (putus.length) baris.push("", `WhatsApp belum tersambung: ${putus.join(", ")}`);
  const bulan = barisBulan(semua, tanggal, setelan, now);
  if (bulan) baris.push("", bulan);
  return baris.join("\n");
}
