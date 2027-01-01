// Ekspor dan impor Excel. Semua angka ringkasan memakai rumus yang merujuk ke sheet "Data Sesi" dan "Parameter",
// jadi setiap angka bisa ditelusuri. Hasil rumus ikut disimpan supaya tetap terbaca di pratinjau HP.
import { boleh, cariToko, namaToko, sekarang, st } from "./state.js";
import { persen, simpanFile, tgl } from "./ui.js";
import { BAGIAN, HASIL, JENIS, LUAR, PERAN, SUHU } from "../../shared/defaults.mjs";
import {
  belumBertanya, chatCustomer, dalamSla, daftarTanggal, ditanganiLuar, kelompokkan, kruSesi, leadSah, namaAlasan, namaWaktu, nomorSah, nomorTersembunyi, rapikanNomor, rekap, rekapAlasan, rekapInternal, rekapKru, rekapPoin,
  samarkanNomor, suhuSesi, tebakBagian, tidakDibalas, wib,
} from "../../shared/engine.mjs";
import { durasi } from "../../shared/laporan.mjs";

const NAVY = "FF04204C";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const menit = (detik) => (detik === null || detik === undefined ? null : Math.round((detik / 60) * 100) / 100);
const tanggalXl = (t) => new Date(`${t}T00:00:00Z`);
const waktuXl = (ms) => new Date(ms + 7 * 3600e3); // Excel tidak mengenal zona waktu, jadi jam WIB ditulis apa adanya
const TANPA_KRU = "Belum ada nama kru";
// Nama huruf selalu ditulis. Tanpa ini, tulisan tebal bisa jatuh ke huruf lain di sebagian aplikasi.
const F = (x = {}) => ({ name: "Calibri", size: 11, ...x });

async function buku() {
  const m = await import("exceljs");
  const ExcelJS = m.default || m;
  const wb = new ExcelJS.Workbook();
  wb.creator = "WA Tracking Inti Warna";
  wb.created = new Date(sekarang());
  wb.calcProperties.fullCalcOnLoad = true;
  return wb;
}
async function simpan(wb, nama) {
  const isi = await wb.xlsx.writeBuffer();
  await simpanFile(new Blob([isi], { type: XLSX }), `${nama}.xlsx`, XLSX);
}
const namaFile = (jenis, m) => `WA Tracking IW - ${jenis} ${m.dari}${m.dari === m.sampai ? "" : ` sd ${m.sampai}`}`;

function kepalaTabel(ws, baris, kolom) {
  kolom.forEach(([judul, lebar], i) => {
    const c = ws.getCell(baris, i + 1);
    c.value = judul;
    c.font = F({ bold: true, color: { argb: "FFFFFFFF" } });
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    c.alignment = { vertical: "middle", wrapText: true };
    ws.getColumn(i + 1).width = lebar;
  });
  // Tinggi baris judul mengikuti judul yang paling panjang dibanding lebar kolomnya.
  const barisJudul = Math.max(...kolom.map(([judul, lebar]) => Math.min(4, Math.ceil((judul.length * 1.25) / lebar))));
  ws.getRow(baris).height = Math.max(24, 15 * barisJudul + 6);
}
/** Pilihan dari daftar untuk satu kolom. Dipasang sebagai satu rentang, karena bila per sel ExcelJS menulis rentang yang saling menumpuk. */
const pilihanKolom = (ws, rentang, formula, judul = "", pesan = "Pilih dari daftar.") =>
  ws.dataValidations.add(rentang, { type: "list", allowBlank: true, formulae: [formula], ...(judul ? { showErrorMessage: true, errorTitle: judul, error: pesan } : {}) });
const huruf = (n) => (n > 26 ? String.fromCharCode(64 + Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
const cetak = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
const lembar = (wb, nama, beku = 1, x = 0) => wb.addWorksheet(nama, { views: [{ state: "frozen", ySplit: beku, xSplit: x }], pageSetup: cetak });

/* ---------- Data Sesi ---------- */
// Kelompok: setiap chat masuk tepat satu, jadi jumlahnya selalu sama dengan jumlah baris.
const KELOMPOK = { leads: "Leads", sapa: "Belum bertanya", followUp: "Follow up toko", bukan: "Bukan calon pembeli", cek: "Perlu dicek", internal: "Internal" };
const kelompokSesi = (s) => (s.jenis === "internal" ? KELOMPOK.internal : s.jenis === "cek" ? KELOMPOK.cek : s.hasil === "bukan" ? KELOMPOK.bukan : !s.awalMasuk ? KELOMPOK.followUp : belumBertanya(s) ? KELOMPOK.sapa : KELOMPOK.leads);
const KOLOM = [
  ["Tanggal", 13], ["Jam masuk", 9], ["Toko", 15], ["Area", 10], ["Waktu", 14], ["Nama", 22], ["Nomor", 17], ["Jenis", 12], ["Kelompok", 19], ["Bagian internal", 15], ["Dimulai oleh", 12], ["Nomor baru", 9], ["Lead", 7],
  ["Suhu", 8], ["Hasil", 20], ["Nilai (Rp)", 14], ["Alasan tidak closing", 28], ["Status balasan", 19], ["Respon pertama (menit)", 12], ["Rata-rata balasan (menit)", 12], ["Balasan terlama (menit)", 12],
  ["Pesan masuk", 9], ["Pesan keluar", 9], ["Diajak beli", 9], ["Ada salam", 9], ["Sepertinya closing", 12], ["Kru", 18], ["Skor review", 9], ["Catatan review", 30], ["Catatan hasil", 30], ["Chat terakhir", 42], ["Dasar jenis", 40], ["ID", 34],
];
const kolomKe = (nama) => KOLOM.findIndex(([n]) => n === nama) + 1;
const ya = (x) => (x ? "Ya" : "Tidak");
function dataSesi(wb, sesi) {
  const ws = lembar(wb, "Data Sesi", 1, 6);
  kepalaTabel(ws, 1, KOLOM);
  for (const s of [...sesi].sort((a, b) => a.mulai - b.mulai)) {
    const w = wib(s.mulai);
    const lead = leadSah(s);
    const chat = chatCustomer(s);
    const internal = s.jenis === "internal";
    ws.addRow([
      tanggalXl(s.tanggal), (w.jam * 60 + w.menit) / 1440, namaToko(s.toko), cariToko(s.toko)?.area || "", namaWaktu(s.waktu, st.setelan), s.nama || "Tanpa nama", boleh("nomorPenuh") ? String(s.nomor || "") : samarkanNomor(s.nomor),
      JENIS[s.jenis], kelompokSesi(s), internal ? BAGIAN[s.bagian] || BAGIAN.lain : "", !s.awalMasuk ? "Toko" : internal ? "Internal" : s.jenis === "cek" ? "Belum pasti" : "Customer", ya(s.kontakBaru), ya(lead), internal ? "" : SUHU[suhuSesi(s)], internal ? "" : HASIL[s.hasil || ""], s.hasil === "closing" ? Number(s.nilai) || 0 : 0, s.hasil === "tidak" ? namaAlasan(s.alasan, st.setelan) : "",
      !chat ? "" : dalamSla(s, st.setelan) !== null ? "Dibalas" : tidakDibalas(s) ? "Tidak dibalas" : s.menunggu && s.dilanjutkan ? "Dibalas di chat berikutnya" : s.menunggu && ditanganiLuar(s) ? `Di luar chat: ${LUAR[s.luar] || LUAR.lain}` : "Tidak perlu dibalas", chat ? menit(s.respon) : null, s.balasN ? menit(s.balasTotal / s.balasN) : null, s.balasN ? menit(s.balasMaks) : null,
      s.nMasuk || 0, s.nKeluar || 0, ya(s.ajak), s.salam === true ? "Ya" : s.salam === false ? "Tidak" : "", ya(s.indikasi), kruSesi(s) || TANPA_KRU, s.review?.skor ?? null, s.review?.catatan || "", s.catatan || (s.hasilNota ? "Closing otomatis dari nota belanja" : s.telepon ? "Ada telepon yang tersambung di chat ini" : ""), s.teksAkhir || "", s.sebabJenis || "", s.id,
    ]);
  }
  const akhir = Math.max(2, sesi.length + 1);
  ws.getColumn(1).numFmt = "dd mmm yyyy";
  ws.getColumn(2).numFmt = "hh:mm";
  ws.getColumn(kolomKe("Nilai (Rp)")).numFmt = "#,##0";
  ["Respon pertama (menit)", "Rata-rata balasan (menit)", "Balasan terlama (menit)"].forEach((k) => (ws.getColumn(kolomKe(k)).numFmt = "0.00"));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: akhir, column: KOLOM.length } };
  // Alamat rentang yang dipakai semua rumus.
  const R = Object.fromEntries(KOLOM.map(([n], i) => [n, `'Data Sesi'!$${huruf(i + 1)}$2:$${huruf(i + 1)}$${akhir}`]));
  return R;
}

/* ---------- Parameter ---------- */
const P = { batas: "Parameter!$B$2", sla: "Parameter!$B$3", konversi: "Parameter!$B$4", skor: "Parameter!$B$5" };
function parameter(wb, m) {
  const S = st.setelan;
  const ws = lembar(wb, "Parameter");
  kepalaTabel(ws, 1, [["Parameter", 38], ["Nilai", 26], ["Keterangan", 70]]);
  const isi = [
    ["Batas respon pertama (menit)", S.slaMenit, "Balasan pertama paling lama sekian menit, dihitung di jam buka"],
    ["Target dibalas dalam batas waktu", S.targetSla, "ASUMSI, bisa diganti di menu Pengaturan"],
    ["Target konversi", S.targetKonversi, "ASUMSI, bisa diganti di menu Pengaturan"],
    ["Target skor review", S.targetSkor, "ASUMSI, bisa diganti di menu Pengaturan"],
    ["Jeda percakapan baru (jam)", S.jedaSesiJam, "Customer yang chat lagi setelah jeda ini dihitung leads baru"],
    ["Dari tanggal", tanggalXl(m.dari), ""],
    ["Sampai tanggal", tanggalXl(m.sampai), ""],
    ["Cakupan", m.cakupan || "Semua toko", m.status && m.status !== "Semua" ? `Status chat: ${m.status}` : ""],
    ["Dibuat oleh", st.user.nama, ""],
    ["Dibuat pada", waktuXl(sekarang()), "WIB"],
    ["Leads", "", "Customer yang chat lebih dulu dan bertanya. Chat internal, yang belum bertanya, dan Bukan calon pembeli tidak dihitung"],
    ["Internal", "", "Nomor WhatsApp toko IW, anggota grup internal, nama kontak internal, dan nomor yang ditandai di menu Nomor Internal"],
    ["Perlu dicek", "", "Ada tanda bukan customer, tetapi belum dipastikan. Alasannya ada di kolom Dasar jenis"],
    ["Respon pertama", "", "Median, bukan rata-rata, supaya satu chat yang sangat lama tidak merusak angka"],
    ["Dalam batas waktu", "", "Chat customer yang dibalas dalam batas waktu dibagi semua chat customer yang dibalas, termasuk yang belum bertanya"],
    ["Prospek", "", "Leads berlabel Hot atau Warm"],
    ["Konversi", "", "Closing dibagi leads"],
  ];
  if (st.data.mode === "contoh") isi.push(["DATA CONTOH", "", "Semua nama, nomor, dan isi chat di file ini karangan"]);
  isi.forEach((b) => ws.addRow(b));
  ws.getCell("B3").numFmt = ws.getCell("B4").numFmt = "0%";
  ws.getCell("B7").numFmt = ws.getCell("B8").numFmt = "dd mmm yyyy";
  ws.getCell("B11").numFmt = "dd mmm yyyy hh:mm";
  ws.getColumn(2).alignment = { horizontal: "left" };
  ws.getColumn(3).alignment = { wrapText: true };
}

/* ---------- ringkasan per kunci ---------- */
/** Rumus untuk satu baris ringkasan. syarat = pasangan rentang dan kriteria, kosong berarti semua data. */
function rumus(R, syarat, jajar) {
  const k = syarat ? `${syarat},` : "";
  const L = `${R.Lead},"Ya"`;
  const kelompok = (nama) => `COUNTIFS(${k}${R.Kelompok},"${nama}")`;
  return {
    semua: `COUNTIFS(${k}${R.ID},"<>")`,
    sapa: kelompok(KELOMPOK.sapa),
    followUp: kelompok(KELOMPOK.followUp),
    bukan: kelompok(KELOMPOK.bukan),
    cek: kelompok(KELOMPOK.cek),
    internal: kelompok(KELOMPOK.internal),
    leads: `COUNTIFS(${k}${L})`,
    baru: `COUNTIFS(${k}${L},${R["Nomor baru"]},"Ya")`,
    dibalas: `COUNTIFS(${k}${R["Status balasan"]},"Dibalas")`,
    dalam: `COUNTIFS(${k}${R["Status balasan"]},"Dibalas",${R["Respon pertama (menit)"]},"<="&${P.batas})`,
    median: `IFERROR(MEDIAN(IF((${jajar ? `${jajar}*` : ""}(${R["Status balasan"]}="Dibalas")),${R["Respon pertama (menit)"]})),"")`,
    tidak: `COUNTIFS(${k}${R["Status balasan"]},"Tidak dibalas")`,
    prospek: `COUNTIFS(${k}${L},${R.Suhu},"Hot")+COUNTIFS(${k}${L},${R.Suhu},"Warm")`,
    closing: `COUNTIFS(${k}${L},${R.Hasil},"${HASIL.closing}")`,
    nilai: `SUMIFS(${R["Nilai (Rp)"]},${k}${L},${R.Hasil},"${HASIL.closing}")`,
    belum: `COUNTIFS(${k}${L},${R.Hasil},"${HASIL[""]}")`,
    direview: `COUNTIFS(${k}${R.Jenis},"${JENIS.customer}",${R["Skor review"]},">=0")`,
    skor: `IFERROR(AVERAGEIFS(${R["Skor review"]},${k}${R.Jenis},"${JENIS.customer}"),"")`,
  };
}
const kosongBila = (x, d = 4) => (x === null || x === undefined || !Number.isFinite(x) ? "" : Math.round(x * 10 ** d) / 10 ** d);
function ringkasan(wb, nama, R, kunci, baris) {
  // kunci: [[judul, lebar, kolom Data Sesi]], baris: [{ nilai: [...], sesi }]
  const ws = lembar(wb, nama, 1, kunci.length);
  const n = kunci.length;
  const H = [["Leads", 9], ["Nomor baru", 9], ["Dibalas", 9], ["Dalam batas waktu", 11], ["% dalam batas waktu", 12], ["Respon pertama, median (menit)", 14], ["Tidak dibalas", 10], ["Prospek", 9], ["Closing", 9], ["Konversi", 10], ["Nilai closing (Rp)", 17], ["Belum ditandai", 11], ["Direview", 9], ["Skor review", 9], ["Semua chat", 9], ["Internal", 9], ["Perlu dicek", 9]];
  kepalaTabel(ws, 1, [...kunci.map(([j, l]) => [j, l]), ...H]);
  const K = (i) => huruf(n + i);
  const isi = (r, f, x) => {
    const set = (i, rumusnya, hasil, array) => {
      const alamat = `${K(i)}${r}`;
      ws.getCell(alamat).value = array ? { formula: rumusnya, result: hasil, shareType: "array", ref: alamat } : { formula: rumusnya, result: hasil };
    };
    set(1, f.leads, x.leads);
    set(2, f.baru, x.kontakBaru);
    set(3, f.dibalas, x.slaDasar);
    set(4, f.dalam, x.slaOk);
    set(5, `IFERROR(${K(4)}${r}/${K(3)}${r},"")`, kosongBila(x.slaPersen, 6));
    set(6, f.median, kosongBila(menit(x.responMedian), 2), true);
    set(7, f.tidak, x.tidakDibalas);
    set(8, f.prospek, x.prospek);
    set(9, f.closing, x.closing);
    set(10, `IFERROR(${K(9)}${r}/${K(1)}${r},"")`, kosongBila(x.konversi, 6));
    set(11, f.nilai, x.nilai);
    set(12, f.belum, x.belum);
    set(13, f.direview, x.direview);
    set(14, f.skor, kosongBila(x.skorReview, 2));
    set(15, f.semua, x.semua);
    set(16, f.internal, x.internal);
    set(17, f.cek, x.cek);
  };
  baris.forEach((b, i) => {
    const r = i + 2;
    b.nilai.forEach((v, j) => (ws.getCell(r, j + 1).value = v));
    const pakai = kunci.map(([, , kolom], j) => [kolom, `$${huruf(j + 1)}${r}`]).filter(([kolom]) => kolom);
    isi(r, rumus(R, pakai.map(([kolom, sel]) => `${R[kolom]},${sel}`).join(","), pakai.map(([kolom, sel]) => `(${R[kolom]}=${sel})`).join("*")), rekap(b.sesi, st.setelan, sekarang()));
  });
  const akhir = baris.length + 2;
  ws.getCell(akhir, 1).value = "Total";
  isi(akhir, rumus(R, "", ""), rekap(baris.flatMap((b) => b.sesi), st.setelan, sekarang()));
  ws.getRow(akhir).font = F({ bold: true });
  for (let k = 1; k <= n + H.length; k++) ws.getCell(akhir, k).border = { top: { style: "thin", color: { argb: NAVY } } };
  for (let k = n + 1; k <= n + H.length; k++) ws.getCell(1, k).alignment = { vertical: "middle", horizontal: "right", wrapText: true };
  [1, 2, 3, 4, 7, 8, 9, 12, 13, 15, 16, 17].forEach((i) => (ws.getColumn(n + i).numFmt = "#,##0"));
  ws.getColumn(n + 5).numFmt = "0%";
  ws.getColumn(n + 6).numFmt = "0.0";
  ws.getColumn(n + 10).numFmt = "0.0%";
  ws.getColumn(n + 11).numFmt = "#,##0";
  ws.getColumn(n + 14).numFmt = "0";
  const merah = { font: { color: { argb: "FFA92C50" }, bold: true } };
  for (const [i, t] of [[5, P.sla], [10, P.konversi], [14, P.skor]])
    ws.addConditionalFormatting({ ref: `${K(i)}2:${K(i)}${akhir}`, rules: [{ type: "expression", priority: i, formulae: [`AND(ISNUMBER(${K(i)}2),${K(i)}2<${t})`], style: merah }] });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: akhir - 1, column: n + H.length } };
  return ws;
}

/* ---------- Ringkasan: target dan aktual ---------- */
function targetAktual(wb, R, sesi, m) {
  const S = st.setelan;
  const x = rekap(sesi, S, sekarang());
  const f = rumus(R, "", "");
  const ws = wb.addWorksheet("Ringkasan", { views: [{ state: "frozen", ySplit: 4, showGridLines: false }], pageSetup: cetak });
  ws.getCell("A1").value = "WA Tracking Inti Warna";
  ws.getCell("A1").font = F({ bold: true, size: 16, color: { argb: NAVY } });
  ws.getCell("A2").value = `${m.cakupan || "Semua toko"}, ${tgl(m.dari)}${m.dari === m.sampai ? "" : ` sampai ${tgl(m.sampai)}`}${st.data.mode === "contoh" ? ". DATA CONTOH" : ""}`;
  kepalaTabel(ws, 4, [["KPI", 34], ["Target", 16], ["Aktual", 18], ["Gap", 16], ["Status", 20], ["Cara membaca", 62]]);
  // [nama, rumus target, hasil target, rumus aktual, hasil aktual, format, arah (1 = makin tinggi makin baik, -1 = makin rendah), keterangan, array]
  const isi = [
    ["Semua chat", "", "", f.semua, x.semua, "#,##0", 0, "Sama dengan jumlah enam baris di bawahnya"],
    ["Internal, tidak dihitung", "", "", f.internal, x.internal, "#,##0", 0, "Kru, SCM, gudang, toko IW lain, supplier. Rinciannya di sheet Chat Internal"],
    ["Perlu dicek, belum dihitung", "0", 0, f.cek, x.cek, "#,##0", -1, "Pilih customer atau internal di menu Leads, bagian Perlu dicek"],
    ["Belum bertanya, belum dihitung", "", "", f.sapa, x.sapa, "#,##0", 0, "Customer yang baru menyapa atau hanya memberi kabar"],
    ["Follow up dari toko", "", "", f.followUp, x.followUp, "#,##0", 0, "Percakapan yang dimulai kru"],
    ["Bukan calon pembeli", "", "", f.bukan, x.bukan, "#,##0", 0, "Ditandai kru, misalnya salah sambung atau lamaran kerja"],
    ["Leads", "", "", f.leads, x.leads, "#,##0", 0, "Customer yang bertanya"],
    ["Nomor baru", "", "", f.baru, x.kontakBaru, "#,##0", 0, "Customer yang baru pertama kali chat"],
    ["Respon pertama, median (menit)", P.batas, S.slaMenit, f.median, kosongBila(menit(x.responMedian), 2), "0.0", -1, "Dihitung hanya di jam buka", true],
    ["Dibalas dalam batas waktu", P.sla, S.targetSla, `IFERROR(${f.dalam}/${f.dibalas},"")`, kosongBila(x.slaPersen, 6), "0%", 1, "Dari chat customer yang dibalas"],
    ["Tidak dibalas", "0", 0, f.tidak, x.tidakDibalas, "#,##0", -1, "Calon pembeli yang dibiarkan"],
    ["Prospek (Hot dan Warm)", "", "", f.prospek, x.prospek, "#,##0", 0, "Sudah bicara pesan, bayar, harga, atau stok"],
    ["Closing", "", "", f.closing, x.closing, "#,##0", 0, "Ditandai Closing (beli)"],
    ["Konversi", P.konversi, S.targetKonversi, `IFERROR(${f.closing}/${f.leads},"")`, kosongBila(x.konversi, 6), "0.0%", 1, "Closing dibagi leads"],
    ["Nilai closing (Rp)", "", "", f.nilai, x.nilai, "#,##0", 0, "Dari nilai transaksi yang diisi kru"],
    ["Leads belum ditandai", "0", 0, f.belum, x.belum, "#,##0", -1, "Selama masih ada, konversi sebenarnya bisa lebih tinggi"],
    ["Skor review chat", P.skor, S.targetSkor, f.skor, kosongBila(x.skorReview, 2), "0", 1, "Rata-rata skor chat yang sudah direview"],
  ];
  isi.forEach(([nama, ft, ht, fa, ha, format, arah, ket, array], i) => {
    const r = i + 5;
    ws.getCell(`A${r}`).value = nama;
    ws.getCell(`A${r}`).font = F({ bold: true });
    ws.getCell(`A${r}`).alignment = { vertical: "middle" };
    if (ft !== "") ws.getCell(`B${r}`).value = { formula: ft, result: ht };
    ws.getCell(`C${r}`).value = array ? { formula: fa, result: ha, shareType: "array", ref: `C${r}` } : { formula: fa, result: ha };
    ws.getCell(`C${r}`).font = F({ bold: true });
    if (arah) {
      const angka = typeof ha === "number";
      ws.getCell(`D${r}`).value = { formula: `IF(ISNUMBER(C${r}),C${r}-B${r},"")`, result: angka ? kosongBila(ha - ht, 6) : "" };
      const sesuai = arah > 0 ? ha >= ht : ha <= ht;
      ws.getCell(`E${r}`).value = { formula: `IF(ISNUMBER(C${r}),IF(C${r}${arah > 0 ? ">=" : "<="}B${r},"Sesuai target","Belum sesuai"),"Belum ada data")`, result: !angka ? "Belum ada data" : sesuai ? "Sesuai target" : "Belum sesuai" };
    } else ws.getCell(`E${r}`).value = "Informasi";
    ws.getCell(`F${r}`).value = ket;
    ws.getCell(`E${r}`).alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getCell(`F${r}`).alignment = { wrapText: true, vertical: "middle" };
    ["B", "C", "D"].forEach((k) => { ws.getCell(`${k}${r}`).numFmt = format; ws.getCell(`${k}${r}`).alignment = { horizontal: "right", vertical: "middle" }; });
    ws.getRow(r).height = 22;
    ["A", "B", "C", "D", "E", "F"].forEach((k) => (ws.getCell(`${k}${r}`).border = { bottom: { style: "hair", color: { argb: "FFCBC6B7" } } }));
  });
  ["B", "C", "D"].forEach((k) => (ws.getCell(`${k}4`).alignment = { vertical: "middle", horizontal: "right" }));
  ws.getCell("E4").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.addConditionalFormatting({
    ref: `E5:E${isi.length + 4}`,
    rules: [
      { type: "expression", priority: 1, formulae: ['E5="Belum sesuai"'], style: { font: { color: { argb: "FFA92C50" }, bold: true } } },
      { type: "expression", priority: 2, formulae: ['E5="Sesuai target"'], style: { font: { color: { argb: "FF00701C" }, bold: true } } },
    ],
  });
}

/* ---------- chat internal per bagian ---------- */
function internalSheet(wb, R, sesi) {
  const daftar = rekapInternal(sesi);
  if (!daftar.length) return;
  const ws = lembar(wb, "Chat Internal");
  kepalaTabel(ws, 1, [["Bagian", 26], ["Chat", 10], ["Persen", 10], ["Dari kru ke nomor ini", 13], ["Dari nomor ini ke toko", 13]]);
  const akhir = daftar.length + 1;
  const milik = kelompokkan(sesi.filter((s) => s.jenis === "internal"), (s) => s.bagian || "lain");
  const total = daftar.reduce((a, b) => a + b.n, 0);
  daftar.forEach((b, i) => {
    const r = i + 2;
    const isi = milik.get(b.bagian);
    const n = isi.filter((s) => s.awalMasuk).length;
    ws.getCell(`A${r}`).value = BAGIAN[b.bagian] || BAGIAN.lain;
    ws.getCell(`B${r}`).value = { formula: `COUNTIFS(${R["Bagian internal"]},$A${r})`, result: b.n };
    ws.getCell(`C${r}`).value = { formula: `IFERROR(B${r}/SUM($B$2:$B$${akhir}),"")`, result: kosongBila(b.n / total, 6) };
    ws.getCell(`D${r}`).value = { formula: `COUNTIFS(${R["Bagian internal"]},$A${r},${R["Dimulai oleh"]},"Toko")`, result: b.n - n };
    ws.getCell(`E${r}`).value = { formula: `COUNTIFS(${R["Bagian internal"]},$A${r},${R["Dimulai oleh"]},"Internal")`, result: n };
  });
  ws.getColumn(3).numFmt = "0%";
}

/* ---------- per hari dan alasan ---------- */
function perHari(wb, R, sesi, m) {
  const S = st.setelan;
  const per = kelompokkan(sesi, (s) => s.tanggal);
  const ws = lembar(wb, "Per Hari");
  kepalaTabel(ws, 1, [["Tanggal", 14], ["Leads", 10], ["Dibalas", 10], ["Dalam batas waktu", 12], ["% dalam batas waktu", 13], ["Closing", 10], ["Konversi", 11], ["Nilai closing (Rp)", 17]]);
  daftarTanggal(m.dari, m.sampai).forEach((t, i) => {
    const r = i + 2;
    const x = rekap(per.get(t) || [], S, sekarang());
    const f = rumus(R, `${R.Tanggal},$A${r}`, "");
    ws.getCell(`A${r}`).value = tanggalXl(t);
    const set = (k, formula, result) => (ws.getCell(`${k}${r}`).value = { formula, result });
    set("B", f.leads, x.leads);
    set("C", f.dibalas, x.slaDasar);
    set("D", f.dalam, x.slaOk);
    set("E", `IFERROR(D${r}/C${r},"")`, kosongBila(x.slaPersen, 6));
    set("F", f.closing, x.closing);
    set("G", `IFERROR(F${r}/B${r},"")`, kosongBila(x.konversi, 6));
    set("H", f.nilai, x.nilai);
  });
  ws.getColumn(1).numFmt = "ddd, dd mmm yyyy";
  ws.getColumn(1).width = 18;
  ws.getColumn(5).numFmt = "0%";
  ws.getColumn(7).numFmt = "0.0%";
  ws.getColumn(8).numFmt = "#,##0";
}
function alasanSheet(wb, R, sesi) {
  const daftar = rekapAlasan(sesi, st.setelan);
  if (!daftar.length) return;
  const ws = lembar(wb, "Alasan Tidak Closing");
  kepalaTabel(ws, 1, [["Alasan", 36], ["Leads", 10], ["Persen", 10], ["Kumulatif", 11]]);
  const akhir = daftar.length + 1;
  daftar.forEach((a, i) => {
    const r = i + 2;
    ws.getCell(`A${r}`).value = a.nama;
    ws.getCell(`B${r}`).value = { formula: `COUNTIFS(${R["Alasan tidak closing"]},$A${r},${R.Lead},"Ya")`, result: a.n };
    ws.getCell(`C${r}`).value = { formula: `IFERROR(B${r}/SUM($B$2:$B$${akhir}),"")`, result: kosongBila(a.persen, 6) };
    ws.getCell(`D${r}`).value = { formula: `SUM($C$2:C${r})`, result: kosongBila(a.kumulatif, 6) };
  });
  ws.getColumn(3).numFmt = ws.getColumn(4).numFmt = "0%";
}

/* ---------- review ---------- */
const JAWAB = { ya: "Ya", tidak: "Tidak", na: "Tidak perlu" };
function reviewSheet(wb, sesi) {
  const isi = sesi.filter((s) => s.review && Number.isFinite(s.review.skor)).sort((a, b) => a.mulai - b.mulai);
  if (!isi.length) return null;
  const S = st.setelan;
  const poin = S.review;
  const ws = lembar(wb, "Review Chat", 1, 3);
  const kolom = [["Tanggal", 13], ["Toko", 15], ["Customer", 22], ["Kru", 18], ["Skor", 8], ...poin.map((p) => [p.nama, 13]), ["Catatan coaching", 44], ["Reviewer", 20], ["Direview pada", 18]];
  kepalaTabel(ws, 1, kolom);
  const a = huruf(6), z = huruf(5 + poin.length);
  isi.forEach((s, i) => {
    const r = i + 2;
    ws.addRow([tanggalXl(s.tanggal), namaToko(s.toko), s.nama || "Tanpa nama", kruSesi(s) || TANPA_KRU, null, ...poin.map((p) => JAWAB[s.review.item?.[p.kode]] || ""), s.review.catatan || "", s.review.oleh || "", s.review.at ? waktuXl(s.review.at) : null]);
    ws.getCell(`E${r}`).value = { formula: `IFERROR(ROUND(COUNTIF(${a}${r}:${z}${r},"Ya")/(COUNTIF(${a}${r}:${z}${r},"Ya")+COUNTIF(${a}${r}:${z}${r},"Tidak"))*100,0),"")`, result: s.review.skor };
  });
  const akhir = isi.length + 1;
  ws.getColumn(1).numFmt = "dd mmm yyyy";
  ws.getColumn(kolom.length).numFmt = "dd mmm yyyy hh:mm";
  ws.getColumn(kolom.length - 2).alignment = { wrapText: true, vertical: "top" };
  ws.addConditionalFormatting({ ref: `E2:E${akhir}`, rules: [{ type: "expression", priority: 1, formulae: [`AND(ISNUMBER(E2),E2<${P.skor})`], style: { font: { color: { argb: "FFA92C50" }, bold: true } } }] });
  ws.addConditionalFormatting({ ref: `${a}2:${z}${akhir}`, rules: [{ type: "expression", priority: 2, formulae: [`${a}2="Tidak"`], style: { font: { color: { argb: "FFA92C50" } } } }] });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: akhir, column: kolom.length } };
  return { isi, akhir, poin };
}
function poinSheet(wb, r) {
  const ws = lembar(wb, "Poin Checklist");
  kepalaTabel(ws, 1, [["Poin", 34], ["Ya", 9], ["Tidak", 9], ["Terpenuhi", 11], ["Status", 18]]);
  const hasil = rekapPoin(r.isi, st.setelan);
  r.poin.forEach((p, i) => {
    const b = i + 2;
    const k = huruf(6 + i);
    const kol = `'Review Chat'!$${k}$2:$${k}$${r.akhir}`;
    const x = hasil[i];
    const nYa = Math.round((x.persen || 0) * x.n);
    ws.getCell(`A${b}`).value = p.nama;
    ws.getCell(`B${b}`).value = { formula: `COUNTIF(${kol},"Ya")`, result: nYa };
    ws.getCell(`C${b}`).value = { formula: `COUNTIF(${kol},"Tidak")`, result: x.n - nYa };
    ws.getCell(`D${b}`).value = { formula: `IFERROR(B${b}/(B${b}+C${b}),"")`, result: kosongBila(x.persen, 6) };
    ws.getCell(`E${b}`).value = { formula: `IF(ISNUMBER(D${b}),IF(D${b}*100>=${P.skor},"Sesuai target","Perlu dilatih"),"Belum ada data")`, result: x.persen === null ? "Belum ada data" : x.persen * 100 >= st.setelan.targetSkor ? "Sesuai target" : "Perlu dilatih" };
  });
  ws.getColumn(4).numFmt = "0%";
  ws.addConditionalFormatting({ ref: `E2:E${r.poin.length + 1}`, rules: [{ type: "expression", priority: 1, formulae: ['E2="Perlu dilatih"'], style: { font: { color: { argb: "FFA92C50" }, bold: true } } }] });
}

/* ---------- Action Plan ---------- */
function actionPlan(wb, sesi, m) {
  const S = st.setelan;
  const now = sekarang();
  const ws = lembar(wb, "Action Plan");
  kepalaTabel(ws, 1, [["No", 5], ["Masalah", 46], ["Akar Penyebab", 32], ["Tindakan", 46], ["PIC", 20], ["Target", 24], ["Deadline", 14], ["Indikator Keberhasilan", 36], ["Status", 14], ["Evidence", 28]]);
  const isi = [];
  const per = (m.toko || []).map((t) => ({ t, r: rekap(sesi.filter((s) => s.toko === t.kode), S, now) })).filter((x) => x.r.leads);
  const nama = (t) => t.pendek || t.nama;
  for (const { t, r } of per.filter((x) => x.r.slaPersen !== null && x.r.slaPersen < S.targetSla).sort((a, b) => a.r.slaPersen - b.r.slaPersen).slice(0, 3))
    isi.push([`${nama(t)}: ${persen(r.slaPersen)} chat customer dibalas dalam ${S.slaMenit} menit, median ${durasi(r.responMedian)}`, "Tunjuk satu PIC HP toko di setiap waktu, termasuk saat istirahat", `Kepala Toko ${nama(t)}`, `${persen(S.targetSla)} dalam ${S.slaMenit} menit`, "% dalam batas waktu di sheet Per Toko"]);
  const abai = per.filter((x) => x.r.tidakDibalas).sort((a, b) => b.r.tidakDibalas - a.r.tidakDibalas).slice(0, 2);
  for (const { t, r } of abai) isi.push([`${nama(t)}: ${r.tidakDibalas} customer tidak dibalas`, "Cek daftar Menunggu balasan sebelum toko tutup, balas semuanya", `Kepala Toko ${nama(t)}`, "0 customer tidak dibalas", "Kolom Tidak dibalas di sheet Per Toko"]);
  const total = rekap(sesi, S, now);
  const alasan = rekapAlasan(sesi, S)[0];
  if (alasan) isi.push([`Alasan tidak closing terbanyak: ${alasan.nama} (${alasan.n} leads, ${persen(alasan.persen)})`, "Kumpulkan contoh chatnya, tentukan jawaban baku dan alternatif yang ditawarkan", "SPV Area", "Jumlah alasan ini turun di periode berikutnya", "Sheet Alasan Tidak Closing"]);
  const tanpa = total.prospek - total.prospekDiajak;
  if (tanpa > 0) isi.push([`${tanpa} leads Hot dan Warm tidak diajak beli`, "Setiap jawaban harga atau stok ditutup dengan ajakan: dikirim, dibuatkan nota, atau datang ke toko", "Kepala Toko", `${S.targetSkor}% prospek diajak beli`, "Kolom Diajak beli di Data Sesi"]);
  if (total.belum) isi.push([`${total.belum} leads belum ditandai hasilnya`, "Tandai hasil setiap chat sebelum pulang", "Kepala Toko", "0 leads belum ditandai", "Kolom Belum ditandai di sheet Per Toko"]);
  if (total.cek) isi.push([`${total.cek} chat belum pasti customer atau internal`, "Buka menu Leads, bagian Perlu dicek, pilih Customer atau Internal untuk setiap nomor", "Kepala Toko", "0 chat perlu dicek", "Kolom Perlu dicek di sheet Per Toko"]);
  isi.forEach(([masalah, tindakan, pic, target, indikator], i) => ws.addRow([i + 1, masalah, "", tindakan, pic, target, null, indikator, "Belum mulai", ""]));
  for (let i = isi.length; i < isi.length + 8; i++) ws.addRow([i + 1, "", "", "", "", "", null, "", "", ""]);
  const akhir = isi.length + 9;
  pilihanKolom(ws, `I2:I${akhir}`, '"Belum mulai,Berjalan,Selesai,Batal"');
  for (let r = 2; r <= akhir; r++) {
    ws.getCell(`G${r}`).numFmt = "dd mmm yyyy";
    ws.getRow(r).eachCell({ includeEmpty: true }, (c) => { c.alignment = { wrapText: true, vertical: "top" }; c.border = { bottom: { style: "hair", color: { argb: "FFCBC6B7" } } }; });
  }
  ws.addConditionalFormatting({ ref: `I2:I${akhir}`, rules: [{ type: "expression", priority: 1, formulae: ['I2="Selesai"'], style: { font: { color: { argb: "FF00701C" }, bold: true } } }, { type: "expression", priority: 2, formulae: ['I2="Belum mulai"'], style: { font: { color: { argb: "FFA92C50" }, bold: true } } }] });
  ws.getCell(`B${akhir + 2}`).value = "Akar penyebab dan deadline diisi bersama toko. Masalah dibaca otomatis dari data periode ini.";
  ws.getCell(`B${akhir + 2}`).font = F({ italic: true, color: { argb: "FF56637C" } });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: akhir, column: 10 } };
}

/* ---------- yang dipanggil halaman ---------- */
// Sheet dibuat Data Sesi lebih dulu karena rumus butuh rentangnya, lalu diurutkan supaya Ringkasan ada di depan.
const urutkanLembar = (wb, urutan) => urutan.forEach((n, i) => { const ws = wb.getWorksheet(n); if (ws) ws.orderNo = i; });

export async function excelDashboard(sesi, m) {
  const wb = await buku();
  const R = dataSesi(wb, sesi);
  parameter(wb, m);
  targetAktual(wb, R, sesi, m);
  ringkasan(wb, "Per Toko", R, [["Toko", 17, "Toko"], ["Area", 10, null]], m.toko.map((t) => ({ nilai: [t.pendek || t.nama, t.area || ""], sesi: sesi.filter((s) => s.toko === t.kode) })));
  ringkasan(wb, "Per Waktu", R, [["Waktu", 17, "Waktu"]], [...st.setelan.waktu.map((w) => w.kode), "luar"].map((k) => ({ nilai: [namaWaktu(k, st.setelan)], sesi: sesi.filter((s) => s.waktu === k) })));
  const kru = [...rekapKru(sesi, st.setelan, sekarang()).daftar.map((k) => ({ nilai: [k.nama, namaToko(k.toko)], cocok: (s) => s.toko === k.toko && kruSesi(s).toLowerCase() === k.nama.toLowerCase() }))];
  if (kru.length) ringkasan(wb, "Per Kru", R, [["Kru", 20, "Kru"], ["Toko", 17, "Toko"]], [...kru.map((k) => ({ nilai: k.nilai, sesi: sesi.filter(k.cocok) })), ...m.toko.map((t) => ({ nilai: [TANPA_KRU, t.pendek || t.nama], sesi: sesi.filter((s) => s.toko === t.kode && !kruSesi(s)) })).filter((x) => x.sesi.length)]);
  perHari(wb, R, sesi, m);
  alasanSheet(wb, R, sesi);
  internalSheet(wb, R, sesi);
  const rv = reviewSheet(wb, sesi.filter((s) => s.jenis === "customer"));
  if (rv) poinSheet(wb, rv);
  actionPlan(wb, sesi, m);
  urutkanLembar(wb, ["Ringkasan", "Action Plan", "Per Toko", "Per Waktu", "Per Kru", "Per Hari", "Alasan Tidak Closing", "Chat Internal", "Poin Checklist", "Review Chat", "Data Sesi", "Parameter"]);
  await simpan(wb, namaFile("Dashboard", m));
}
export async function excelLeads(semua, m) {
  const wb = await buku();
  const R = dataSesi(wb, semua);
  parameter(wb, m);
  targetAktual(wb, R, semua, m);
  internalSheet(wb, R, semua);
  urutkanLembar(wb, ["Ringkasan", "Chat Internal", "Data Sesi", "Parameter"]);
  await simpan(wb, namaFile("Leads dan Chat", m));
}
export async function excelReview(sesi, m) {
  const wb = await buku();
  parameter(wb, m);
  const rv = reviewSheet(wb, sesi);
  if (rv) poinSheet(wb, rv);
  urutkanLembar(wb, ["Poin Checklist", "Review Chat", "Parameter"]);
  await simpan(wb, namaFile("Review Chat", m));
}
export async function excelAudit(isi, m) {
  const wb = await buku();
  const ws = lembar(wb, "Catatan Aktivitas");
  kepalaTabel(ws, 1, [["Waktu (WIB)", 19], ["Nama", 24], ["Peran", 14], ["Aksi", 24], ["Toko", 16], ["Isi", 70]]);
  isi.forEach((a) => ws.addRow([waktuXl(a.at), a.nama, PERAN[a.peran] || a.peran || "", a.aksi, a.toko ? namaToko(a.toko) : "", a.ringkas]));
  ws.getColumn(1).numFmt = "dd mmm yyyy hh:mm";
  ws.getColumn(6).alignment = { wrapText: true, vertical: "top" };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: isi.length + 1, column: 6 } };
  await simpan(wb, namaFile("Catatan Aktivitas", m));
}

/* ---------- pengguna ---------- */
/** Peran untuk akun orang. Akun toko tidak dibuat lewat Excel. */
const PERAN_ORANG = Object.entries(PERAN).filter(([k]) => k !== "penaut");
const NAMA_PERAN = PERAN_ORANG.map(([, n]) => n);
const KOLOM_PENGGUNA = [["Nama", 28], ["Username", 22], ["Peran", 16], ["Toko", 34], ["Kata sandi awal", 20]];
export async function excelPengguna(daftar) {
  const wb = await buku();
  const ws = lembar(wb, "Pengguna");
  kepalaTabel(ws, 1, [["Nama", 28], ["Username", 22], ["Peran", 16], ["Toko", 44], ["Aktif", 9], ["Terakhir masuk (WIB)", 20]]);
  daftar.forEach((u) => ws.addRow([u.nama, u.username, u.peranNama, u.cakupan, ya(u.aktif !== false), u.masukTerakhir ? waktuXl(u.masukTerakhir) : null]));
  ws.getColumn(6).numFmt = "dd mmm yyyy hh:mm";
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: daftar.length + 1, column: 6 } };
  await simpan(wb, "WA Tracking IW - Pengguna");
}
export async function formatPengguna(toko) {
  const wb = await buku();
  const ws = lembar(wb, "Pengguna");
  kepalaTabel(ws, 1, KOLOM_PENGGUNA);
  pilihanKolom(ws, "C2:C201", `"${NAMA_PERAN.join(",")}"`, "Peran");
  ws.getColumn(2).numFmt = ws.getColumn(5).numFmt = "@";
  const p = wb.addWorksheet("Petunjuk");
  p.getColumn(1).width = 24;
  p.getColumn(2).width = 80;
  const isi = [
    ["Nama", "Nama orangnya, contoh: Kepala Toko Plaju"], ["Username", "Huruf kecil, angka, titik, atau garis bawah, 3 sampai 30 karakter. Contoh: kt.plaju"], ["Peran", NAMA_PERAN.join(", ")],
    ["Toko", "Kode toko. Lebih dari satu dipisah koma. Bisa juga nama area, atau SEMUA"], ["Kata sandi awal", "Minimal 8 karakter. Wajib diganti saat pertama masuk"], ["", ""], ["Kode toko", "Nama toko dan area"],
    ...toko.filter((t) => t.aktif !== false).map((t) => [t.kode, `${t.nama}${t.area ? `, ${t.area}` : ""}`]),
  ];
  isi.forEach((b) => p.addRow(b));
  p.getColumn(1).font = F({ bold: true });
  p.getColumn(2).alignment = { wrapText: true };
  await simpan(wb, "WA Tracking IW - Format Impor Pengguna");
}
const isiSel = (c) => {
  const v = c.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object" && !(v instanceof Date)) return String(v.text ?? v.result ?? (v.richText || []).map((x) => x.text).join("") ?? "").trim();
  return String(v).trim();
};
/** Baca file impor. Mengembalikan baris dengan keterangan salah bila ada yang tidak dikenal. */
export async function bacaPengguna(file, toko) {
  if (file.size > 2 * 1024 * 1024) throw new Error("Ukuran file lebih dari 2 MB.");
  const wb = await buku();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.getWorksheet("Pengguna") || wb.worksheets[0];
  if (!ws) throw new Error("Tidak ada sheet di file ini.");
  const judul = {};
  ws.getRow(1).eachCell((c, i) => (judul[isiSel(c).toLowerCase()] = i));
  const kurang = KOLOM_PENGGUNA.map(([n]) => n).filter((n) => !judul[n.toLowerCase()]);
  if (kurang.length) throw new Error(`Kolom ${kurang.join(", ")} tidak ada. Pakai Format Excel dari aplikasi.`);
  const aktif = toko.filter((t) => t.aktif !== false);
  const peran = Object.fromEntries(PERAN_ORANG.flatMap(([k, n]) => [[n.toLowerCase(), k], [k, k]]));
  const hasil = [];
  ws.eachRow((baris, no) => {
    if (no === 1 || hasil.length >= 200) return;
    const v = (n) => isiSel(baris.getCell(judul[n]));
    const d = { baris: no, nama: v("nama").slice(0, 40), username: v("username").toLowerCase(), peran: peran[v("peran").toLowerCase()] || "", area: "", sandi: v("kata sandi awal"), salah: "" };
    if (!d.nama && !d.username) return;
    const tulis = v("toko");
    if (!d.peran) d.salah = `Peran "${v("peran") || "kosong"}" tidak dikenal.`;
    if (d.peran === "admin" || tulis.toLowerCase() === "semua") d.toko = "ALL";
    else {
      const kode = new Set();
      for (const x of tulis.split(/[,;]/).map((y) => y.trim()).filter(Boolean)) {
        const area = aktif.filter((t) => (t.area || "").toLowerCase() === x.toLowerCase());
        const satu = aktif.find((t) => [t.kode, t.nama, t.pendek].some((n) => (n || "").toLowerCase() === x.toLowerCase()));
        if (area.length) { area.forEach((t) => kode.add(t.kode)); d.area = d.area ? "" : area[0].area; }
        else if (satu) kode.add(satu.kode);
        else if (!d.salah) d.salah = `Toko "${x}" tidak ada di daftar.`;
      }
      d.toko = [...kode];
      if (d.area && d.toko.length !== aktif.filter((t) => t.area === d.area).length) d.area = "";
    }
    hasil.push(d);
  });
  return hasil;
}

/* ---------- nomor internal ---------- */
const KOLOM_INTERNAL = [["Nama", 30], ["Nomor WhatsApp", 22], ["Bagian", 20], ["Toko", 16]];
const cap = (x) => (x.at ? waktuXl(x.at) : null);
/** Semua nomor yang dianggap internal beserta sumbernya, dan nomor yang dipastikan customer untuk admin dan manajemen. */
export async function excelInternal() {
  const I = st.internal;
  const wb = await buku();
  const ws = lembar(wb, "Nomor Internal");
  kepalaTabel(ws, 1, [...KOLOM_INTERNAL, ["Sumber", 40], ["Ditandai oleh", 24], ["Ditandai pada (WIB)", 20]]);
  const kenal = new Map(st.sesi.filter((s) => s.jenis === "internal").map((s) => [s.nomor, s])); // nama dan bagian dari chat 7 hari terakhir
  const isi = [
    ...Object.entries(I.isi).map(([n, x]) => [x.nama || "", n, BAGIAN[x.bagian] || BAGIAN.lain, x.toko || "", "Ditandai orang", x.oleh || "", cap(x)]),
    ...Object.entries(I.tokoIw).filter(([n]) => !I.isi[n]).map(([n, kode]) => [cariToko(kode)?.nama || kode, n, BAGIAN.toko, kode, "Otomatis: nomor WhatsApp toko", "", null]),
    ...(I.pengirim || []).filter((n) => !I.isi[n] && !I.tokoIw[n]).map((n) => ["Nomor pengirim laporan", n, BAGIAN.pusat, "", "Otomatis: nomor pengirim laporan grup", "", null]),
    ...Object.entries(I.grup).filter(([n]) => !I.isi[n] && !I.tokoIw[n] && !I.pengirim?.includes(n)).map(([n, grup]) => [kenal.get(n)?.nama || "", n, BAGIAN[kenal.get(n)?.bagian || tebakBagian(grup)] || BAGIAN.lain, "", `Otomatis: anggota grup ${grup}`, "", null]),
  ];
  isi.forEach((b) => ws.addRow(b));
  ws.getColumn(2).numFmt = "@";
  ws.getColumn(7).numFmt = "dd mmm yyyy hh:mm";
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(2, isi.length + 1), column: 7 } };
  if (["admin", "manager"].includes(st.user.peran) && Object.keys(I.customer).length) {
    const c = lembar(wb, "Dipastikan Customer");
    kepalaTabel(c, 1, [["Nama", 30], ["Nomor WhatsApp", 22], ["Ditandai oleh", 24], ["Ditandai pada (WIB)", 20]]);
    Object.entries(I.customer).forEach(([n, x]) => c.addRow([x.nama || "", n, x.oleh || "", cap(x)]));
    c.getColumn(2).numFmt = "@";
    c.getColumn(4).numFmt = "dd mmm yyyy hh:mm";
  }
  await simpan(wb, "WA Tracking IW - Nomor Internal");
}
const BARIS_IMPOR = 1000;
export async function formatInternal(toko) {
  const wb = await buku();
  const ws = lembar(wb, "Nomor Internal");
  kepalaTabel(ws, 1, KOLOM_INTERNAL);
  const aktif = toko.filter((t) => t.aktif !== false);
  const p = wb.addWorksheet("Petunjuk");
  p.getColumn(1).width = 24;
  p.getColumn(2).width = 80;
  const isi = [
    ["Nama", "Nama orang atau perusahaannya, contoh: Kepala Gudang"], ["Nomor WhatsApp", "Boleh diawali 0, 62, atau +62. Spasi dan tanda hubung tidak masalah"],
    ["Bagian", `${Object.values(BAGIAN).join(", ")}. Kosong berarti Lainnya`], ["Toko", "Kode toko bila orangnya kru toko itu. Boleh kosong"], ["Batas", `Paling banyak ${BARIS_IMPOR} nomor dalam satu file. Nomor yang sudah ada diperbarui`], ["", ""], ["Kode toko", "Nama toko"],
    ...aktif.map((t) => [t.kode, t.nama]),
  ];
  isi.forEach((b) => p.addRow(b));
  p.getColumn(1).font = F({ bold: true });
  p.getColumn(2).alignment = { wrapText: true };
  const awalKode = isi.length - aktif.length + 1;
  for (let r = 2; r <= BARIS_IMPOR + 1; r++) ws.getCell(`B${r}`).numFmt = "@";
  pilihanKolom(ws, `C2:C${BARIS_IMPOR + 1}`, `"${Object.values(BAGIAN).join(",")}"`, "Bagian");
  if (aktif.length) pilihanKolom(ws, `D2:D${BARIS_IMPOR + 1}`, `Petunjuk!$A$${awalKode}:$A$${isi.length}`, "Toko", "Pilih kode toko dari daftar.");
  await simpan(wb, "WA Tracking IW - Format Impor Nomor Internal");
}
/** Baca file impor. Baris yang belum benar diberi keterangan salah dan tidak ikut disimpan. */
export async function bacaInternal(file, toko) {
  if (file.size > 2 * 1024 * 1024) throw new Error("Ukuran file lebih dari 2 MB.");
  const wb = await buku();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.getWorksheet("Nomor Internal") || wb.worksheets[0];
  if (!ws) throw new Error("Tidak ada sheet di file ini.");
  const judul = {};
  ws.getRow(1).eachCell((c, i) => (judul[isiSel(c).toLowerCase()] = i));
  const kurang = KOLOM_INTERNAL.slice(0, 2).map(([n]) => n).filter((n) => !judul[n.toLowerCase()]);
  if (kurang.length) throw new Error(`Kolom ${kurang.join(" dan ")} tidak ada. Pakai Format Excel dari aplikasi.`);
  const bagian = Object.fromEntries(Object.entries(BAGIAN).flatMap(([k, n]) => [[n.toLowerCase(), k], [k, k]]));
  const sudah = new Map();
  const hasil = [];
  let lebih = false;
  ws.eachRow((baris, no) => {
    if (no === 1) return;
    const v = (n) => (judul[n] ? isiSel(baris.getCell(judul[n])) : "");
    const [nama, asli] = [v("nama").slice(0, 60), v("nomor whatsapp")];
    if (!nama && !asli) return;
    if (hasil.length >= BARIS_IMPOR) return void (lebih = true);
    const tulisBagian = v("bagian").toLowerCase();
    const tulisToko = v("toko").toLowerCase();
    const t = tulisToko && toko.find((x) => [x.kode, x.nama, x.pendek].some((n) => (n || "").toLowerCase() === tulisToko));
    // Daftar yang diunduh dari aplikasi bisa memuat nomor yang disembunyikan WhatsApp, disimpan sebagai "lid…".
    const nomor = nomorTersembunyi(asli) ? asli : rapikanNomor(asli);
    const d = { baris: no, nama, nomor, bagian: tulisBagian ? bagian[tulisBagian] || "" : "lain", toko: t ? t.kode : "", salah: "" };
    if (!nama) d.salah = "Nama wajib diisi.";
    else if (!nomorSah(nomor) && !/^lid\d{5,20}$/.test(nomor)) d.salah = `Nomor "${asli || "kosong"}" belum benar.`;
    else if (sudah.has(nomor)) d.salah = `Nomor sama dengan baris ${sudah.get(nomor)}.`;
    else if (!d.bagian) d.salah = `Bagian "${v("bagian")}" tidak dikenal.`;
    else if (tulisToko && !t) d.salah = `Toko "${v("toko")}" tidak ada di daftar.`;
    else sudah.set(nomor, no);
    hasil.push(d);
  });
  if (lebih) throw new Error(`Paling banyak ${BARIS_IMPOR} nomor dalam satu file. Bagi menjadi beberapa file.`);
  return hasil;
}
