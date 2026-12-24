// Teks laporan WhatsApp untuk grup. Dipakai penghubung (kirim) dan web (pratinjau), jadi isi pratinjau = isi yang dikirim.
import { rekap, rekapKru, menungguBalasan, samarkanNomor, wib, dariWib, tambahHari, kelompokkan, namaWaktu, tandaSesi } from "./engine.mjs";
import { LAPORAN_AWAL, MAKS_JAM_LAPORAN, POLA } from "./defaults.mjs";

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
const ribuan = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const rp = (n) => `Rp ${ribuan(n)}`;
const jamTitik = (hhmm) => String(hhmm).replace(":", ".");
/** Chat yang sengaja tidak masuk Leads, supaya angkanya bisa ditelusuri. */
const tidakDihitung = (r) => {
  const isi = [r.internal && `${r.internal} chat internal`, r.sapa && `${r.sapa} belum bertanya`, r.cek && `${r.cek} perlu dicek`, r.bukan && `${r.bukan} bukan calon pembeli`].filter(Boolean);
  return isi.length ? `Tidak dihitung leads: ${isi.join(", ")}` : "";
};
const closing = (r, setelan, nilai) => `Closing: ${r.closing} (${pct(r.konversi)}), target ${pct(setelan.targetKonversi)}${nilai && r.nilai ? `, nilai ${rp(r.nilai)}` : ""}`;

/* ---------- jadwal ---------- */
const SETELAH_WAKTU = 10 * 60e3; // laporan per waktu dikirim 10 menit setelah waktunya selesai, supaya chat terakhir sempat dibalas

/** Jam kirim yang sah, berurutan dan tanpa kembar. Pengaturan lama yang isinya satu jam tetap terbaca. */
export function daftarJam(jam) {
  const sah = [...new Set([jam].flat().filter((x) => POLA.jam.test(x)))].sort().slice(0, MAKS_JAM_LAPORAN);
  return sah.length ? sah : [...LAPORAN_AWAL.jam];
}
/** Semua kiriman untuk satu tanggal. Dipakai penghubung untuk mengirim dan web untuk menampilkan kiriman berikutnya. */
export function jadwalKirim(config, setelan, tanggal) {
  if (config.jadwal === "waktu") return (setelan.waktu || []).map((w) => ({ kunci: `${tanggal}_${w.kode}`, tanggal, blok: w.kode, pada: dariWib(tanggal, w.selesai) + SETELAH_WAKTU }));
  return daftarJam(config.jam).map((jam) => ({ kunci: `${tanggal}_${jam}`, tanggal, blok: "", pada: dariWib(tanggal, jam) }));
}
/** Kiriman pertama setelah `now`, atau undefined bila tidak ada jadwal sama sekali. */
export function kirimanBerikutnya(config, setelan, now) {
  const hari = wib(now).tanggal;
  return [hari, tambahHari(hari, 1)].flatMap((t) => jadwalKirim(config, setelan, t)).filter((x) => x.pada > now).sort((a, b) => a.pada - b.pada)[0];
}

/** Sesi yang masuk laporan ini. blok kosong = satu hari penuh. */
const pilih = (sesi, tanggal, blok) => sesi.filter((s) => s.tanggal === tanggal && (!blok || s.waktu === blok));
/** Satu baris ringkas untuk rentang hari, "" bila tidak ada leads. */
function barisRentang(judul, sesi, dari, sampai, setelan, now, nilai) {
  const r = rekap(sesi.filter((s) => s.tanggal >= dari && s.tanggal <= sampai), setelan, now);
  return r.leads ? `${judul}: ${ribuan(r.leads)} leads, dalam ${setelan.slaMenit} menit ${pct(r.slaPersen)}, closing ${r.closing} (${pct(r.konversi)})${nilai && r.nilai ? `, ${rp(r.nilai)}` : ""}` : "";
}
function barisBulan(sesi, tanggal, setelan, now, nilai) {
  const awal = `${tanggal.slice(0, 7)}-01`;
  if (awal === tanggal) return "";
  return barisRentang(`Bulan ini sampai ${Number(tanggal.slice(8))} ${BULAN[Number(tanggal.slice(5, 7)) - 1]}`, sesi, awal, tanggal, setelan, now, nilai);
}
/** "Kamis, 24 Des 2026", ditambah nama waktu atau "sampai jam 10.00" bila harinya belum selesai. */
function barisTanggal(tanggal, blok, setelan, now) {
  const w = wib(now);
  return `${tanggalPanjang(tanggal)}${blok ? ` (${namaWaktu(blok, setelan)})` : w.tanggal === tanggal ? `, sampai jam ${jamTitik(w.hhmm)}` : ""}`;
}

/**
 * Laporan satu toko. `blok` = kode blok waktu bila laporan per blok, kosong bila harian.
 * `sesi` boleh berisi satu bulan: angka hari dan angka bulan dipisah di sini.
 */
export function teksLaporanToko({ toko, sesi, tanggal, setelan, now = Date.now(), blok = "", putus = false, nilai = false }) {
  const milik = sesi.filter((s) => s.toko === toko.kode);
  const isi = pilih(milik, tanggal, blok);
  const r = rekap(isi, setelan, now);
  const baris = [`*Laporan WA ${toko.nama}*`, barisTanggal(tanggal, blok, setelan, now), ""];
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
      closing(r, setelan, nilai),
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
  const bulan = barisBulan(milik, tanggal, setelan, now, nilai);
  if (bulan) baris.push("", bulan);
  return baris.join("\n");
}

const BELUM_TAUT = new Set(["", "belum", "tunggu-qr", "tunggu-kode", "menyambung"]);
/** WhatsApp toko ini belum pernah tersambung, atau tautannya sudah dilepas. `p` = isi wtPerangkat. */
export const belumTaut = (p) => BELUM_TAUT.has(p?.status || "");
/** Nama toko di grup: yang pendek, supaya barisnya muat di layar HP. */
const sebut = (t) => t.pendek || t.nama;

/**
 * Rekap semua toko dalam satu pesan, untuk grup leader atau manajemen.
 * `perangkat` = { kode: { status } }. `nilai` = tampilkan rupiah closing, biasanya tidak untuk grup leader.
 */
export function teksLaporanManajemen({ toko, sesi, perangkat = {}, tanggal, setelan, now = Date.now(), blok = "", nilai = false }) {
  const aktif = toko.filter((t) => t.aktif !== false);
  const kode = new Set(aktif.map((t) => t.kode));
  const semua = sesi.filter((s) => kode.has(s.toko));
  const isi = pilih(semua, tanggal, blok);
  const total = rekap(isi, setelan, now);
  const lain = tidakDihitung(total);
  const per = kelompokkan(isi, (s) => s.toko);
  const tunggu = kelompokkan(semua.filter((s) => menungguBalasan(s, now)), (s) => s.toko);
  const nTunggu = [...tunggu.values()].reduce((a, b) => a + b.length, 0);
  const baris = ["*Rekap WA Inti Warna*", barisTanggal(tanggal, blok, setelan, now), ""];
  if (total.semua)
    baris.push(
      `Leads: ${total.leads} customer bertanya${total.kontakBaru ? ` (${total.kontakBaru} nomor baru)` : ""}`,
      ...(total.slaDasar
        ? [`Dibalas dalam ${setelan.slaMenit} menit: ${pct(total.slaPersen)} (${total.slaOk} dari ${total.slaDasar} yang dibalas), target ${pct(setelan.targetSla)}`, `Respon pertama: ${durasi(total.responMedian)} (median)`]
        : [`Dibalas dalam ${setelan.slaMenit} menit: belum ada yang dibalas`]),
      `Menunggu balasan sekarang: ${nTunggu} chat`,
      closing(total, setelan, nilai),
      ...(lain ? [lain] : []),
    );
  else baris.push("Belum ada chat yang tercatat.", ...(nTunggu ? [`Menunggu balasan sekarang: ${nTunggu} chat`] : []));

  const bantu = [];
  const daftar = { sepi: [], belum: [], putus: [] };
  const perToko = [];
  for (const t of aktif) {
    const r = rekap(per.get(t.kode) || [], setelan, now);
    const n = (tunggu.get(t.kode) || []).length;
    if (belumTaut(perangkat[t.kode])) daftar.belum.push(sebut(t));
    else if (perangkat[t.kode].status !== "tersambung") daftar.putus.push(sebut(t));
    else if (!r.semua && !n) daftar.sepi.push(sebut(t));
    if (!r.semua && !n) continue;
    perToko.push(`${sebut(t)}: ${r.leads} leads${r.slaDasar ? `, ${pct(r.slaPersen)}` : ""}${n ? `, menunggu ${n}` : ""}, closing ${r.closing}`);
    const lambat = r.slaPersen !== null && r.slaPersen < setelan.targetSla;
    const sebab = [lambat && `${r.slaOk ? `hanya ${pct(r.slaPersen)}` : "belum ada yang"} dibalas dalam ${setelan.slaMenit} menit`, n && `${n} chat menunggu`].filter(Boolean);
    if (sebab.length) bantu.push({ skor: (r.slaPersen ?? 1) - n / 20, teks: `${sebut(t)}: ${sebab.join(", ")}` });
  }
  if (perToko.length) baris.push("", `*Per toko* (persen = dibalas dalam ${setelan.slaMenit} menit)`, ...perToko);
  bantu.sort((a, b) => a.skor - b.skor);
  if (bantu.length) baris.push("", "*Perlu dibantu lebih dulu*", ...bantu.slice(0, 3).map((b, i) => `${i + 1}. ${b.teks}`));
  const tanpaData = [
    daftar.sepi.length && `Belum ada chat ${blok ? "di waktu ini" : "hari ini"}: ${daftar.sepi.join(", ")}`,
    daftar.putus.length && `WhatsApp toko terputus, angkanya bisa kurang: ${daftar.putus.join(", ")}`,
    daftar.belum.length && `WhatsApp toko belum ditautkan: ${daftar.belum.length === aktif.length ? "semua toko" : daftar.belum.join(", ")}`,
  ].filter(Boolean);
  if (tanpaData.length) baris.push("", ...tanpaData);

  // Rekap pagi baru berisi beberapa jam, jadi hasil penuh hari sebelumnya ikut ditulis.
  const kemarin = tambahHari(tanggal, -1);
  const w = wib(now);
  const akhir = [!blok && w.tanggal === tanggal && w.jam < 12 && barisRentang("Kemarin", semua, kemarin, kemarin, setelan, now, nilai), barisBulan(semua, tanggal, setelan, now, nilai)].filter(Boolean);
  if (akhir.length) baris.push("", ...akhir);
  return baris.join("\n");
}
