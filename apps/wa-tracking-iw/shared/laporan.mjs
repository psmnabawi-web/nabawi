// Teks laporan WhatsApp untuk grup. Dipakai penghubung (kirim) dan web (pratinjau), jadi isi pratinjau = isi yang dikirim.
import { rekap, rekapKru, menungguBalasan, samarkanNomor, wib, dariWib, tambahHari, kelompokkan, tandaSesi, keMenit, mulaiDihitung, bukaPada, responBerjalan } from "./engine.mjs";
import { LAPORAN_AWAL, MAKS_GRUP_REKAP, MAKS_JAM_LAPORAN, POLA } from "./defaults.mjs";
import { angkaTren, tanggalHitung } from "./harian.mjs";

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
export const ribuan = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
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
/** Grup yang menerima rekap semua toko: grup pertama lalu grup tambahannya, tanpa kembar. */
export function grupRekap(config) {
  const lain = Array.isArray(config?.grupTambahan) ? config.grupTambahan : [];
  return [...new Set([config?.grupManajemen, ...lain].filter((g) => typeof g === "string" && POLA.grup.test(g)))].slice(0, MAKS_GRUP_REKAP);
}
const NOL = "00:00";
const SEHARI = 24 * 3600e3;
/**
 * Semua kiriman untuk satu tanggal. Dipakai penghubung untuk mengirim dan web untuk menampilkan kiriman berikutnya.
 * Setiap kiriman hanya melaporkan `rentang`-nya: chat sejak kiriman sebelumnya di hari itu. Kiriman pertama mulai dari jam buka,
 * dan chat yang masuk selagi toko tutup ikut di situ, karena baru mulai dihitung saat toko buka.
 */
export function jadwalKirim(config, setelan, tanggal) {
  const perWaktu = config.jadwal === "waktu";
  const bagian = perWaktu
    ? (setelan.waktu || []).map((w) => ({ kunci: w.kode, blok: w.kode, awal: w.mulai, akhir: w.selesai, tunda: SETELAH_WAKTU }))
    : daftarJam(config.jam).map((jam, i, semua) => ({ kunci: jam, blok: "", awal: i ? semua[i - 1] : keMenit(setelan.jamBuka) < keMenit(jam) ? setelan.jamBuka : NOL, akhir: jam, tunda: 0 }));
  return bagian.map((b, i) => ({
    kunci: `${tanggal}_${b.kunci}`, tanggal, blok: b.blok, pada: dariWib(tanggal, b.akhir) + b.tunda,
    rentang: { dari: dariWib(tanggal, i ? bagian[i - 1].akhir : NOL), sampai: dariWib(tanggal, b.akhir), awal: b.awal, akhir: b.akhir, ke: i, awalHari: bagian[0].awal },
  }));
}
/** Rentang yang sedang berjalan, untuk pratinjau dan kirim tes: milik kiriman berikutnya hari ini, atau kiriman terakhir bila semuanya sudah lewat. */
export function rentangKini(config, setelan, now) {
  const semua = jadwalKirim(config, setelan, wib(now).tanggal);
  return (semua.find((x) => x.rentang.sampai > now) || semua.at(-1))?.rentang;
}
/** Tanpa jadwal: satu hari penuh. */
const rentangHari = (tanggal, setelan) => ({ dari: dariWib(tanggal, NOL), sampai: dariWib(tanggal, NOL) + SEHARI, awal: setelan.jamBuka || NOL, akhir: "24:00", ke: 0, awalHari: setelan.jamBuka || NOL });
/**
 * Rekap pagi untuk satu tanggal kirim, atau null bila tidak dinyalakan. Isinya sehari penuh `hari` (sehari sebelum tanggal kirim)
 * dan gambar tren respon harian per toko. Hanya untuk grup rekap semua toko.
 */
export function kirimanPagi(config, tanggal) {
  if (!POLA.jam.test(config?.jamPagi || "")) return null;
  return { kunci: `${tanggal}_harian`, jenis: "pagi", tanggal, hari: tambahHari(tanggal, -1), blok: "", pada: dariWib(tanggal, config.jamPagi) };
}
/** Kiriman pertama setelah `now`, atau undefined bila tidak ada jadwal sama sekali. Rekap pagi ikut dihitung. */
export function kirimanBerikutnya(config, setelan, now) {
  const hari = wib(now).tanggal;
  return [hari, tambahHari(hari, 1)].flatMap((t) => [kirimanPagi(config, t), ...jadwalKirim(config, setelan, t)]).filter((x) => x && x.pada > now).sort((a, b) => a.pada - b.pada)[0];
}

/** Sesi yang mulai dihitung di antara `dari` dan `sampai`. `toko` = daftar toko, untuk jam bukanya. */
function pilih(sesi, toko, setelan, dari, sampai) {
  const cari = new Map(toko.map((t) => [t.kode, t]));
  return sesi.filter((s) => {
    const m = Number.isFinite(s.mulai) ? mulaiDihitung(s.mulai, cari.get(s.toko), setelan) : dariWib(s.tanggal || "1970-01-01", "12:00");
    return m >= dari && m < sampai;
  });
}
/** Dua baris kepala: hari dan jam laporan dibuat, lalu chat jam berapa yang dihitung. */
function kepala(tanggal, r, now, isi, toko, setelan) {
  const w = wib(now);
  const hariIni = w.tanggal === tanggal;
  const jalan = hariIni && now < r.sampai; // rentangnya belum selesai: pratinjau atau kirim tes
  const awal = jalan && now < dariWib(tanggal, r.awal) ? NOL : r.awal;
  const cari = new Map(toko.map((t) => [t.kode, t]));
  const tutup = isi.filter((s) => Number.isFinite(s.mulai) && !bukaPada(s.mulai, cari.get(s.toko), setelan)).length;
  return [
    `${tanggalPanjang(tanggal)}${hariIni ? `, jam ${jamTitik(w.hhmm)}` : ""}`,
    `Leads dan waktu respon dari chat yang masuk jam ${jamTitik(awal)}-${jamTitik(jalan ? w.hhmm : r.akhir)}`,
    ...(tutup ? [`Termasuk ${tutup} chat yang masuk selagi toko tutup, dihitung sejak toko buka`] : []),
  ];
}
/** Satu baris ringkas untuk seluruh hari itu, "" bila tidak ada leads. Hanya ditulis di laporan kedua dan seterusnya. */
function barisHari(sesi, toko, tanggal, r, setelan, now, nilai) {
  if (!r.ke) return "";
  const isi = pilih(sesi, toko, setelan, dariWib(tanggal, NOL), r.sampai);
  const x = rekap(isi, setelan, now);
  if (!x.leads) return "";
  const respon = responBerjalan(isi, pencari(toko), setelan, now);
  return `Hari ini jam ${jamTitik(r.awalHari)}-${jamTitik(now < r.sampai ? wib(now).hhmm : r.akhir)}: ${ribuan(x.leads)} leads${respon.n ? `, rata-rata respon ${durasi(respon.rata)}` : ""}, closing ${x.closing} (${pct(x.konversi)})${nilai && x.nilai ? `, ${rp(x.nilai)}` : ""}`;
}
const pencari = (toko) => {
  const cari = new Map(toko.map((t) => [t.kode, t]));
  return (kode) => cari.get(kode);
};
/**
 * Baris waktu respon: rata-rata dari semua chat customer di rentang itu. Yang belum dibalas ikut dirata-rata,
 * lamanya dihitung sampai laporan dibuat, jadi toko yang membiarkan chat tidak bisa terlihat cepat.
 */
function barisRespon(respon, now, setelan) {
  if (!respon.n) return [];
  const belum = respon.belum ? `, ${respon.belum} belum dibalas dan dihitung sampai jam ${jamTitik(wib(now).hhmm)}` : "";
  return [`Rata-rata respon: ${durasi(respon.rata)} (target ${setelan.slaMenit} mnt)`, `Dari ${respon.n} chat customer: ${respon.dibalas} dibalas${belum}`];
}

/**
 * Laporan satu toko, hanya untuk hari itu. `rentang` = jam chat yang dilaporkan, dari jadwalKirim atau rentangKini.
 * `sesi` boleh berisi beberapa hari: yang di luar rentang hanya dipakai untuk chat yang masih menunggu.
 */
export function teksLaporanToko({ toko, sesi, tanggal, setelan, now = Date.now(), rentang, putus = false, nilai = false }) {
  const rt = rentang || rentangHari(tanggal, setelan);
  const milik = sesi.filter((s) => s.toko === toko.kode);
  const isi = pilih(milik, [toko], setelan, rt.dari, rt.sampai);
  const r = rekap(isi, setelan, now);
  const respon = responBerjalan(isi, () => toko, setelan, now);
  const baris = [`*Laporan WA ${toko.nama}*`, ...kepala(tanggal, rt, now, isi, [toko], setelan), ""];
  if (putus) baris.push("WhatsApp toko sedang tidak tersambung, jadi angkanya bisa kurang. Kepala toko buka menu WhatsApp Toko di aplikasi.", "");
  if (!r.semua) baris.push("Belum ada chat yang tercatat.");
  else {
    const lain = tidakDihitung(r);
    baris.push(
      `Leads: ${r.leads} customer bertanya${r.kontakBaru ? ` (${r.kontakBaru} nomor baru)` : ""}`,
      ...(lain ? [lain] : []),
      ...barisRespon(respon, now, setelan),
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
  const hari = barisHari(milik, [toko], tanggal, rt, setelan, now, nilai);
  if (hari) baris.push("", hari);
  return baris.join("\n");
}

const BELUM_TAUT = new Set(["", "belum", "tunggu-qr", "tunggu-kode", "menyambung"]);
/** WhatsApp toko ini belum pernah tersambung, atau tautannya sudah dilepas. `p` = isi wtPerangkat. */
export const belumTaut = (p) => BELUM_TAUT.has(p?.status || "");
/** Nama toko di grup: yang pendek, supaya barisnya muat di layar HP. */
const sebut = (t) => t.pendek || t.nama;

/**
 * Rekap semua toko dalam satu pesan, untuk grup leader atau manajemen. Isinya hanya hari itu: tidak ada angka kemarin atau angka bulan.
 * `rentang` = jam chat yang dilaporkan, dari jadwalKirim atau rentangKini. `perangkat` = { kode: { status } }.
 * `nilai` = tampilkan rupiah closing, biasanya tidak untuk grup leader.
 */
export function teksLaporanManajemen({ toko, sesi, perangkat = {}, tanggal, setelan, now = Date.now(), rentang, nilai = false }) {
  const rt = rentang || rentangHari(tanggal, setelan);
  const aktif = toko.filter((t) => t.aktif !== false);
  const kode = new Set(aktif.map((t) => t.kode));
  const semua = sesi.filter((s) => kode.has(s.toko));
  const isi = pilih(semua, aktif, setelan, rt.dari, rt.sampai);
  const total = rekap(isi, setelan, now);
  const cariToko = pencari(aktif);
  const lain = tidakDihitung(total);
  const per = kelompokkan(isi, (s) => s.toko);
  // Chat yang masih menunggu ditulis apa adanya walaupun masuknya sebelum rentang ini, karena tetap harus dibalas.
  const tunggu = kelompokkan(semua.filter((s) => menungguBalasan(s, now)), (s) => s.toko);
  const nTunggu = [...tunggu.values()].reduce((a, b) => a + b.length, 0);
  const baris = ["*Rekap WA Inti Warna*", ...kepala(tanggal, rt, now, isi, aktif, setelan), ""];
  if (total.semua)
    baris.push(
      `Leads: ${total.leads} customer bertanya${total.kontakBaru ? ` (${total.kontakBaru} nomor baru)` : ""}`,
      ...barisRespon(responBerjalan(isi, cariToko, setelan, now), now, setelan),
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
    const respon = responBerjalan(per.get(t.kode) || [], cariToko, setelan, now);
    perToko.push(`${sebut(t)}: ${r.leads} leads${respon.n ? `, respon ${durasi(respon.rata)}` : ""}${n ? `, menunggu ${n}` : ""}, closing ${r.closing}`);
    const lambat = respon.n > 0 && respon.rata > setelan.slaMenit * 60;
    const sebab = [lambat && `rata-rata respon ${durasi(respon.rata)}`, n && `${n} chat menunggu`].filter(Boolean);
    // Yang paling lama rata-rata responnya di atas. Setiap chat yang menunggu dihitung seperti tambahan 10 menit.
    if (sebab.length) bantu.push({ skor: (lambat ? respon.rata : 0) + n * 600, teks: `${sebut(t)}: ${sebab.join(", ")}` });
  }
  if (perToko.length) baris.push("", "*Per toko* (respon = rata-rata, yang belum dibalas ikut dihitung)", ...perToko);
  bantu.sort((a, b) => b.skor - a.skor);
  if (bantu.length) baris.push("", "*Perlu dibantu lebih dulu*", ...bantu.slice(0, 3).map((b, i) => `${i + 1}. ${b.teks}`));
  const tanpaData = [
    daftar.sepi.length && `Belum ada chat di jam ini: ${daftar.sepi.join(", ")}`,
    daftar.putus.length && `WhatsApp toko terputus, angkanya bisa kurang: ${daftar.putus.join(", ")}`,
    daftar.belum.length && `WhatsApp toko belum ditautkan: ${daftar.belum.length === aktif.length ? "semua toko" : daftar.belum.join(", ")}`,
  ].filter(Boolean);
  if (tanpaData.length) baris.push("", ...tanpaData);

  // Laporan kedua dan seterusnya hanya berisi jamnya sendiri, jadi angka seluruh hari itu ditulis satu baris di bawah.
  const hari = barisHari(semua, aktif, tanggal, rt, setelan, now, nilai);
  if (hari) baris.push("", hari);
  return baris.join("\n");
}

/* ---------- rekap pagi ---------- */
const BULAN_PENDEK = BULAN;
/** "24-31 Des 2026", "24 Des 2026 - 6 Jan 2027", atau "1 Jan 2027" bila hanya sehari. */
export function rentangPendek(dari, sampai) {
  const [y1, m1, d1] = dari.split("-").map(Number);
  const [y2, m2, d2] = sampai.split("-").map(Number);
  if (dari === sampai) return `${d2} ${BULAN_PENDEK[m2 - 1]} ${y2}`;
  if (y1 === y2 && m1 === m2) return `${d1}-${d2} ${BULAN_PENDEK[m2 - 1]} ${y2}`;
  return `${d1} ${BULAN_PENDEK[m1 - 1]}${y1 === y2 ? "" : ` ${y1}`} - ${d2} ${BULAN_PENDEK[m2 - 1]} ${y2}`;
}
/** Rentang tren dengan sebutannya: "24-31 Des 2026, 8 hari sejak aplikasi dipasang". `tren` = hasil angkaTren. */
export function sebutRentang(tren) {
  const n = tren.tanggal.length;
  const sebutan = { pakai: `, ${n} hari sejak aplikasi dipasang`, bulan: `, ${n} hari di bulan berjalan`, minggu: `, ${n} hari terakhir` }[tren.jenis] || "";
  return `${rentangPendek(tren.dari, tren.sampai)}${sebutan}`;
}
/** Lama respon di rekap pagi selalu dalam menit, sama dengan angka di gambarnya: "82 mnt", "<1 mnt". */
export const menitRespon = (detik) => (detik > 0 && detik < 30 ? "<1" : ribuan(detik / 60));
/**
 * Rekap pagi: angka seluruh rentang tren, lalu sehari penuh `hari` (kemarin), lalu kemarin per toko. Dikirim bersama gambar tren respon
 * harian (shared/grafik-tren.mjs). Chat yang belum dibalas dihitung sampai toko tutup hari itu.
 * `sesi` memuat chat sejak sehari sebelum rentang tren sampai sekarang.
 * `tren` = hasil angkaTren untuk hari yang sama, supaya angka di teks dan di gambar selalu sama.
 * Dijaga pendek supaya sepuluh toko yang ramai tetap muat sebagai keterangan satu foto (batas WhatsApp 1024 huruf).
 */
export function teksLaporanPagi({ toko, sesi, perangkat = {}, hari, setelan, now = Date.now(), nilai = false, tren }) {
  const aktif = toko.filter((t) => t.aktif !== false);
  const kode = new Set(aktif.map((t) => t.kode));
  const cariToko = pencari(aktif);
  const semua = sesi.filter((s) => kode.has(s.toko));
  const t = tren || angkaTren({ toko, sesi, setelan, hari, now });
  const isi = semua.filter((s) => tanggalHitung(s, cariToko, setelan) === hari);
  const total = rekap(isi, setelan, now);
  const respon = t.semua.akhir;
  const per = kelompokkan(isi, (s) => s.toko);
  const tunggu = kelompokkan(semua.filter((s) => menungguBalasan(s, now)), (s) => s.toko);
  const nTunggu = [...tunggu.values()].reduce((a, b) => a + b.length, 0);
  const { jumlah, periode } = t.semua;
  const baris = ["*Rekap Harian WA Inti Warna*", sebutRentang(t)];
  // Rentang sehari (hari pertama dipasang) angkanya sama dengan kemarin, jadi tidak ditulis dua kali.
  if (jumlah.semua && t.tanggal.length > 1) {
    baris.push(`Leads: ${ribuan(jumlah.leads)} customer bertanya`);
    if (periode.n) baris.push(`Rata-rata respon: ${menitRespon(periode.rata)} mnt (target ${setelan.slaMenit} mnt)`);
    baris.push(closing(jumlah, setelan, nilai));
  }
  baris.push("", `*Kemarin, ${tanggalPanjang(hari).replace(",", "")}*`);
  if (total.semua) {
    baris.push(`Leads: ${total.leads}${total.kontakBaru ? ` (${total.kontakBaru} nomor baru)` : ""}`);
    if (respon.n) baris.push(`Rata-rata respon: ${menitRespon(respon.rata)} mnt`, `Dari ${respon.n} chat: ${respon.dibalas} dibalas${respon.belum ? `, ${respon.belum} belum (ikut dihitung)` : ""}`);
    baris.push(`Closing: ${total.closing} (${pct(total.konversi)})${nilai && total.nilai ? `, nilai ${rp(total.nilai)}` : ""}`);
  } else baris.push("Belum ada chat yang tercatat.");
  if (total.semua || nTunggu) baris.push(`Menunggu balasan sekarang: ${nTunggu} chat`);

  const daftar = { sepi: [], belum: [], putus: [] };
  const perToko = [];
  for (const x of aktif) {
    const r = rekap(per.get(x.kode) || [], setelan, now);
    const n = (tunggu.get(x.kode) || []).length;
    if (belumTaut(perangkat[x.kode])) daftar.belum.push(sebut(x));
    else if (perangkat[x.kode].status !== "tersambung") daftar.putus.push(sebut(x));
    else if (!r.semua && !n) daftar.sepi.push(sebut(x));
    if (!r.semua && !n) continue;
    const rt = t.toko.find((b) => b.kode === x.kode)?.akhir;
    perToko.push(`${sebut(x)}: ${r.leads} leads${rt?.n ? `, respon ${menitRespon(rt.rata)} mnt` : ""}${n ? `, menunggu ${n}` : ""}, closing ${r.closing}`);
  }
  if (perToko.length) baris.push("", "*Per toko kemarin*", ...perToko);
  const tanpaData = [
    daftar.sepi.length && `Belum ada chat kemarin: ${daftar.sepi.join(", ")}`,
    daftar.putus.length && `WhatsApp toko terputus, angkanya bisa kurang: ${daftar.putus.join(", ")}`,
    daftar.belum.length && `WhatsApp toko belum ditautkan: ${daftar.belum.length === aktif.length ? "semua toko" : daftar.belum.join(", ")}`,
  ].filter(Boolean);
  if (tanpaData.length) baris.push("", ...tanpaData);
  return baris.join("\n");
}
