// Dashboard: target dan aktual, temuan utama, pola jam ramai, dan perbandingan antar toko.
import { $, $$, angka, durasi, esc, ikon, kepala, kosong, namaHari, persen, rupiah, sibuk, tgl, tglPendek, titik, toast, ubin } from "../ui.js";
import { gantiKonteks, judulKonteks, sekarang, st, tokoKonteks } from "../state.js";
import { jamBuka, namaWaktu, rekap, rekapAlasan, rekapHarian, rekapInternal, rekapJam, rekapKru, sebaranRespon, selisihHari } from "../../../shared/engine.mjs";
import { BAGIAN } from "../../../shared/defaults.mjs";
import { batangUrut, bingkai, garisPersen, kilas, kolom, meter, pasangTombolTabel, sembunyikanTip, terbagi } from "../grafik.js";
import { pasangPeriode, pilihanPeriode, rentang, rentangSebelum, teksRentang } from "../periode.js";
import { muatSesi, pencatatMuat } from "../muat.js";
import { bukaLeads } from "./leads.js";

const saringan = { periode: "bulan", dari: "", sampai: "" };
const dua = (n) => String(n).padStart(2, "0");

/** Kalimat pembanding: "Naik 5 poin", "Turun 2 mnt", dan apakah itu baik. */
function beda(kini, lalu, { jenis = "angka", turunBagus = false } = {}) {
  if (kini === null || lalu === null || kini === undefined || lalu === undefined || !Number.isFinite(kini) || !Number.isFinite(lalu)) return "";
  const d = kini - lalu;
  let besar;
  if (jenis === "persen") besar = Math.round(Math.abs(d) * 100) ? `${Math.round(Math.abs(d) * 100)} poin` : "";
  else if (jenis === "durasi") besar = Math.abs(d) >= 30 ? durasi(Math.abs(d)) : "";
  else if (jenis === "relatif") besar = lalu && Math.round(Math.abs(d / lalu) * 100) ? `${Math.round(Math.abs(d / lalu) * 100)}%` : "";
  else besar = Math.round(Math.abs(d)) ? angka(Math.round(Math.abs(d))) : "";
  if (!besar) return `<small>Sama dengan sebelumnya</small>`;
  const naik = d > 0;
  return `<small class="${naik !== turunBagus ? "baik" : "bahaya"}">${naik ? "Naik" : "Turun"} ${besar}</small>`;
}

function temuan(r, jam, alasan) {
  const S = st.setelan;
  const t = [];
  if (r.slaPersen !== null) {
    const kurang = r.slaPersen < S.targetSla;
    t.push({
      ikon: "jam", judul: `${persen(r.slaPersen)} chat customer dibalas dalam ${S.slaMenit} menit, target ${persen(S.targetSla)}`,
      ket: kurang ? `Respon pertama ${durasi(r.responMedian)} (median). Tunjuk satu orang per waktu yang memegang HP toko, mulai dari toko paling bawah di tabel Per toko.` : `Respon pertama ${durasi(r.responMedian)} (median). Sudah sesuai target, pertahankan.`,
      aksi: kurang ? ["Lihat yang lambat", { status: "lambat" }] : null,
    });
  }
  const puncak = [...jam].sort((a, b) => b.leads - a.leads)[0];
  if (puncak?.leads)
    t.push({ ikon: "chat", judul: `Paling ramai pukul ${dua(puncak.jam)}.00 sampai ${dua(puncak.jam + 1)}.00 (${angka(puncak.leads)} leads)`, ket: `Respon di jam itu ${durasi(puncak.responMedian)}. Pastikan ada yang siap membalas, jangan jadwalkan istirahat bersamaan.` });
  if (r.tidakDibalas) t.push({ ikon: "peringatan", judul: `${angka(r.tidakDibalas)} customer tidak dibalas sama sekali`, ket: `${persen(r.tidakDibalas / r.chat, 1)} dari chat customer. Calon pembeli ini datang sendiri lalu dibiarkan.`, aksi: ["Lihat chatnya", { status: "tidak" }] });
  if (r.cek) t.push({ ikon: "cekOrang", judul: `${angka(r.cek)} chat perlu dicek: customer atau internal?`, ket: "Belum dihitung leads sampai dipastikan. Cukup sekali untuk setiap nomor.", aksi: ["Cek sekarang", { jenis: "cek" }] });
  if (r.leads) {
    const kurang = r.konversi < S.targetKonversi;
    t.push({
      ikon: "target", judul: `Konversi ${persen(r.konversi, 1)}, target ${persen(S.targetKonversi)}`,
      ket: r.belum ? `${angka(r.belum)} leads (${persen(r.belum / r.leads)}) belum ditandai, jadi angka sebenarnya bisa lebih tinggi.` : kurang ? "Semua leads sudah ditandai, jadi selisih ini nyata." : "Semua leads sudah ditandai.",
      aksi: r.perluTandai ? ["Tandai hasil", { status: "tandai" }] : null,
    });
  }
  if (alasan.length) {
    const a = alasan[0];
    const saran = { stok: "Cocokkan dengan stok kosong di toko, lalu ajukan ke Purchasing.", harga: "Siapkan pembanding harga per meter, bukan hanya harga per kaleng.", diam: "Buat jadwal follow up sehari setelah chat berhenti.", lambat: "Masalah di kecepatan kita, bukan di customer.", ongkir: "Tawarkan ambil di toko terdekat atau gabung kirim.", warna: "Tawarkan warna terdekat yang bisa dibuat.", tanya: "Latih kru mengajak beli di setiap jawaban harga." };
    t.push({ ikon: "keranjang", judul: `Alasan tidak closing terbanyak: ${esc(a.nama)} (${angka(a.n)})`, ket: `${persen(a.persen)} dari yang tidak closing. ${saran[a.kode] || ""}`, aksi: ["Lihat chatnya", { hasil: "tidak", lain: true }] });
  }
  const tanpa = r.prospek - r.prospekDiajak;
  if (tanpa > 0) t.push({ ikon: "kirim", judul: `${angka(tanpa)} leads Hot atau Warm belum diajak beli`, ket: "Kru menjawab pertanyaan, tetapi tidak menawarkan kirim, nota, atau datang ke toko.", aksi: ["Lihat chatnya", { status: "ajak" }] });
  return t;
}

export const dashboard = {
  judul: "Dashboard",
  buka(el) {
    let semua = [];
    let lalu = null;
    let siap = false;
    let giliran = 0;
    const pemuatan = pencatatMuat();

    el.innerHTML = `${kepala("Dashboard", `<span id="d-ket"></span>`, `<button class="btn btn-garis" data-excel>${ikon("unduh", 18)}Unduh Excel</button>`, { bawah: `<dl class="kepala-angka" id="d-ubin"></dl>` })}
      <div class="saring" id="d-saring">${pilihanPeriode(saringan, undefined, { segmen: true })}</div><div class="isi-halaman" id="d-isi">${kosong("Memuat angka...")}</div>`;

    const milik = (sesi) => {
      const kode = new Set(tokoKonteks().map((t) => t.kode));
      return sesi.filter((s) => kode.has(s.toko));
    };

    function gambar() {
      if (!siap) return;
      const S = st.setelan;
      const now = sekarang();
      const rent = rentang(saringan);
      const toko = tokoKonteks();
      const sesi = milik(semua);
      const r = rekap(sesi, S, now);
      const p = lalu ? rekap(milik(lalu), S, now) : {};
      const nHari = selisihHari(rent.dari, rent.sampai) + 1;
      $("#d-ket", el).innerHTML = `${esc(judulKonteks())}, ${esc(teksRentang(rent))}.${lalu ? ` Naik atau turun dibanding ${esc(teksRentang(rentangSebelum(rent)))}.` : ""}`;
      sembunyikanTip();
      if (!r.semua) {
        $("#d-ubin", el).innerHTML = "";
        $("#d-isi", el).innerHTML = kosong("Belum ada chat di periode ini", "Ganti periode, atau pastikan WhatsApp toko sudah tersambung.", `<a class="btn btn-garis" href="#whatsapp">Buka WhatsApp Toko</a>`);
        return;
      }
      const jam = rekapJam(sesi);
      const alasan = rekapAlasan(sesi, S);
      const sebaran = sebaranRespon(sesi);
      const totalSebaran = sebaran.reduce((a, b) => a + b.n, 0) || 1;
      const harian = nHari > 1 ? rekapHarian(sesi, rent.dari, rent.sampai, S, now) : [];
      const jb = jamBuka(toko.length === 1 ? toko[0] : null, S);
      const suhu = ["hot", "warm", "cold"].map((k) => {
        const x = sesi.filter((s) => (s.suhuManual || s.suhu) === k);
        const c = rekap(x, S, now);
        return { nama: k[0].toUpperCase() + k.slice(1), kelas: k, n: c.leads, ket: `${angka(c.closing)} closing (${persen(c.konversi)})`, closing: c.closing, konversi: c.konversi };
      });
      const perToko = toko.map((t) => ({ t, r: rekap(sesi.filter((s) => s.toko === t.kode), S, now) }));
      const urutToko = [...perToko].sort((a, b) => (b.r.slaPersen ?? -1) - (a.r.slaPersen ?? -1));
      const waktu = [...S.waktu.map((w) => w.kode), "luar"].map((k) => ({ k, r: rekap(sesi.filter((s) => s.waktu === k), S, now) }));
      const kru = toko.length === 1 ? rekapKru(sesi, S, now) : null;
      const mutu = S.targetSkor / 100;
      const barisKualitas = [
        [`Dibalas dalam ${S.slaMenit} menit`, r.slaPersen, S.targetSla],
        ["Ada salam pembuka", r.salamPersen, mutu],
        ["Hot dan Warm diajak beli", r.ajakPersen, mutu],
        ["Hasil sudah ditandai", r.ditandaiPersen, mutu],
      ];

      // Empat angka utama di kepala halaman, dengan pembanding periode sebelumnya, status terhadap target, dan garis per hari.
      const capai = (v, target) => (v === null || v === undefined ? "" : `<b>${v >= target ? "Tercapai" : "Di bawah target"}</b> · `);
      $("#d-ubin", el).innerHTML = [
        ubin({ nama: "Leads", nilai: angka(r.leads), banding: beda(r.leads, p.leads, { jenis: "relatif" }), ket: `Dari <b>${angka(r.semua)}</b> chat, ${angka(r.kontakBaru)} nomor baru`, garis: kilas(harian.map((h) => h.leads), "Leads per hari") }),
        ubin({ nama: "Respon pertama", nilai: durasi(r.responMedian), status: Number.isFinite(r.responMedian) ? (r.responMedian <= S.slaMenit * 60 ? "baik" : "bahaya") : "", banding: beda(r.responMedian, p.responMedian, { jenis: "durasi", turunBagus: true }), ket: `Semua balasan rata-rata ${durasi(r.balasRata)}`, garis: kilas(harian.map((h) => h.responMedian), "Respon pertama per hari") }),
        ubin({ nama: `Dalam ${S.slaMenit} menit`, nilai: persen(r.slaPersen), status: r.slaPersen === null ? "" : r.slaPersen >= S.targetSla ? "baik" : "bahaya", banding: beda(r.slaPersen, p.slaPersen, { jenis: "persen" }), ket: `${capai(r.slaPersen, S.targetSla)}target ${persen(S.targetSla)}`, garis: kilas(harian.map((h) => h.slaPersen), "Dibalas dalam target per hari") }),
        ubin({ nama: "Konversi", nilai: persen(r.konversi, 1), status: r.leads ? (r.konversi >= S.targetKonversi ? "baik" : "bahaya") : "", banding: beda(r.konversi, p.konversi, { jenis: "persen" }), ket: `${r.leads ? capai(r.konversi, S.targetKonversi) : ""}target ${persen(S.targetKonversi)}`, garis: kilas(harian.map((h) => (h.leads ? h.closing / h.leads : 0)), "Konversi per hari") }),
      ].join("");

      $("#d-isi", el).innerHTML = `
        <dl class="angka-angka delapan">
          <div><dt>Tidak dibalas</dt><dd>${angka(r.tidakDibalas)}</dd>${beda(r.tidakDibalas, p.tidakDibalas, { turunBagus: true })}<small>${persen(r.chat ? r.tidakDibalas / r.chat : null, 1)} dari chat customer</small></div>
          <div><dt>Prospek (Hot dan Warm)</dt><dd>${angka(r.prospek)}</dd>${beda(r.prospek, p.prospek, { jenis: "relatif" })}<small>${angka(r.hot)} Hot, ${angka(r.warm)} Warm</small></div>
          <div><dt>Closing</dt><dd>${angka(r.closing)}</dd>${beda(r.closing, p.closing, { jenis: "relatif" })}<small>${rupiah(r.nilai)}</small></div>
          <div><dt>Skor review</dt><dd>${angka(r.skorReview ?? NaN)}</dd>${beda(r.skorReview, p.skorReview)}<small>${angka(r.direview)} chat, target ${S.targetSkor}</small></div>
        </dl>
        <section class="kartu"><header class="kartu-kepala"><div><h2>Temuan utama</h2><p>Dibaca dari data periode ini</p></div></header>
          <ol class="tugas">${temuan(r, jam, alasan).map((x, i) => `<li>${ikon(x.ikon, 22)}<div><b>${x.judul}</b><small>${esc(x.ket)}</small></div>${x.aksi ? `<button class="btn btn-garis btn-kecil" data-buka-leads="${i}">${esc(x.aksi[0])}</button>` : ""}</li>`).join("")}</ol></section>
        <div class="kolom-2 rata">
          ${bingkai({ id: "siapa", judul: "Siapa yang chat", ket: `Dari ${angka(r.semua)} chat, yang dihitung leads hanya customer yang bertanya`, isi: batangUrut([["Leads (customer bertanya)", r.leads], ["Customer belum bertanya", r.sapa], ["Follow up dari toko", r.followUp], ["Bukan calon pembeli", r.bukan], ["Perlu dicek", r.cek], ["Internal", r.internal]].map(([nama, n]) => ({ nama, n, kanan: `(${persen(n / r.semua)})` }))) })}
          ${bingkai({ id: "internal", judul: "Chat internal", ket: r.internal ? `${angka(r.internal)} chat, tidak dihitung leads, respon, dan konversi` : "Kru, SCM, gudang, toko IW lain, dan supplier", isi: batangUrut(rekapInternal(sesi).map((b) => ({ nama: BAGIAN[b.bagian], n: b.n, kanan: `(${persen(b.n / r.internal)})` })), { kosong: "Belum ada chat internal di periode ini." }) })}</div>
        ${harian.length ? `<div class="kolom-2 rata">
          ${bingkai({ id: "harian", judul: "Leads per hari", ket: `Rata-rata ${angka(r.leads / nHari)} leads per hari`, tabel: { kepala: ["Tanggal", "Leads", "Nomor baru", "Closing"], baris: harian.map((h) => [`${namaHari(h.tanggal)}, ${tglPendek(h.tanggal)}`, angka(h.leads), angka(h.kontakBaru), angka(h.closing)]) } })}
          ${bingkai({ id: "sla", judul: `Dibalas dalam ${S.slaMenit} menit, per hari`, ket: "Dari chat customer yang dibalas", tabel: { kepala: ["Tanggal", "Dalam target", "Respon pertama"], baris: harian.map((h) => [`${namaHari(h.tanggal)}, ${tglPendek(h.tanggal)}`, persen(h.slaPersen), durasi(h.responMedian)]) } })}</div>` : ""}
        <div class="kolom-2 rata">
          ${bingkai({ id: "jam", judul: "Jam ramai", ket: "Leads masuk per jam. Buka Tabel untuk melihat kecepatan respon tiap jam", tabel: { kepala: ["Jam", "Leads", "Respon pertama"], baris: jam.filter((j) => j.leads).map((j) => [`${dua(j.jam)}.00`, angka(j.leads), durasi(j.responMedian)]) } })}
          ${bingkai({ id: "sebaran", judul: "Sebaran respon pertama", ket: "Berapa lama customer menunggu balasan pertama di jam buka", isi: batangUrut(sebaran.map((b) => ({ nama: b.nama, n: b.n, kanan: `chat (${Math.round((b.n / totalSebaran) * 100)}%)` }))) })}</div>
        <div class="kolom-2 rata">
          ${bingkai({ id: "corong", judul: "Dari bertanya sampai jadi beli", ket: "Persen dihitung dari semua leads", isi: batangUrut([["Leads", r.leads], ["Prospek (Hot, Warm)", r.prospek], ["Prospek diajak beli", r.prospekDiajak], ["Closing", r.closing]].map(([nama, n]) => ({ nama, n, kanan: `(${persen(r.leads ? n / r.leads : null)})` }))) })}
          ${bingkai({ id: "alasan", judul: "Alasan tidak closing", ket: r.tidak ? `${angka(r.tidak)} leads, diurutkan dari yang terbanyak` : "Muncul setelah hasil chat ditandai", isi: batangUrut(alasan.map((a) => ({ nama: a.nama, n: a.n, kanan: `(${persen(a.persen)})` })), { kosong: "Belum ada leads yang ditandai Tidak closing." }) })}</div>
        <div class="kolom-2 rata">
          ${bingkai({ id: "suhu", judul: "Suhu leads dan closing", ket: "Hot yang tidak closing adalah peluang paling mahal yang hilang", isi: terbagi(suhu) })}
          ${bingkai({ id: "mutu", judul: "Kualitas chat", ket: "Dibaca otomatis dari isi chat. Garis tegak = target", isi: `<ul class="poin">${barisKualitas.map(([n, v, t]) => `<li><span>${esc(n)}</span>${meter(v, t, persen(v))}</li>`).join("")}</ul>` })}</div>
        ${toko.length > 1 ? `<section class="kartu"><header class="kartu-kepala"><div><h2>Per toko</h2><p>Diurutkan dari respon paling sesuai target. Klik nama toko untuk membukanya</p></div></header><div class="gulung"><table class="tbl susun tiga-hp"><thead><tr><th>Toko</th><th class="ka">Leads</th><th class="ka">Respon</th><th>Dalam ${S.slaMenit} menit</th><th class="ka">Tidak dibalas</th><th class="ka">Prospek</th><th class="ka">Closing</th><th class="ka">Konversi</th><th class="ka">Nilai closing</th><th class="ka">Review</th><th class="ka">Internal</th></tr></thead><tbody>
          ${urutToko.map(({ t, r: x }) => `<tr><td class="penuh"><button class="tautan-baris" data-toko="${esc(t.kode)}">${titik(t)}<b>${esc(t.pendek || t.nama)}</b></button></td><td class="ka" data-l="Leads">${angka(x.leads)}</td><td class="ka" data-l="Respon">${durasi(x.responMedian)}</td><td class="dua" data-l="Dalam ${S.slaMenit} menit">${meter(x.slaPersen, S.targetSla, persen(x.slaPersen))}</td><td class="ka akhir-hp" data-l="Tidak dibalas">${angka(x.tidakDibalas)}</td><td class="ka hanya-lebar" data-l="Prospek">${angka(x.prospek)}</td><td class="ka hanya-lebar" data-l="Closing">${angka(x.closing)}</td><td class="ka" data-l="Konversi"><b class="${x.konversi !== null && x.konversi < S.targetKonversi ? "teks-bahaya" : ""}">${persen(x.konversi, 1)}</b></td><td class="ka hanya-lebar" data-l="Nilai closing">${rupiah(x.nilai)}</td><td class="ka hanya-lebar" data-l="Skor review">${angka(x.skorReview ?? NaN)}</td><td class="ka hanya-lebar redup-teks" data-l="Internal">${angka(x.internal)}</td></tr>`).join("")}</tbody>
          <tfoot><tr><td class="penuh">Total</td><td class="ka" data-l="Leads">${angka(r.leads)}</td><td class="ka" data-l="Respon">${durasi(r.responMedian)}</td><td class="dua" data-l="Dalam ${S.slaMenit} menit">${meter(r.slaPersen, S.targetSla, persen(r.slaPersen))}</td><td class="ka akhir-hp" data-l="Tidak dibalas">${angka(r.tidakDibalas)}</td><td class="ka hanya-lebar" data-l="Prospek">${angka(r.prospek)}</td><td class="ka hanya-lebar" data-l="Closing">${angka(r.closing)}</td><td class="ka" data-l="Konversi">${persen(r.konversi, 1)}</td><td class="ka hanya-lebar" data-l="Nilai closing">${rupiah(r.nilai)}</td><td class="ka hanya-lebar" data-l="Skor review">${angka(r.skorReview ?? NaN)}</td><td class="ka hanya-lebar" data-l="Internal">${angka(r.internal)}</td></tr></tfoot></table></div></section>` : ""}
        ${kru ? `<section class="kartu"><header class="kartu-kepala"><div><h2>Per kru</h2><p>${kru.tanpa ? `${angka(kru.tanpa)} leads belum ada nama kru. Biasakan menulis nama di akhir chat, misalnya "-Nama"` : "Semua leads sudah ada nama krunya"}</p></div></header>${kru.daftar.length ? `<div class="gulung"><table class="tbl susun tiga-hp"><thead><tr><th>Kru</th><th class="ka">Leads</th><th class="ka">Respon</th><th>Dalam ${S.slaMenit} menit</th><th class="ka">Closing</th><th class="ka">Konversi</th><th class="ka">Nilai closing</th><th class="ka">Review</th></tr></thead><tbody>${kru.daftar.map((x) => `<tr><td class="penuh"><b>${esc(x.nama)}</b></td><td class="ka" data-l="Leads">${angka(x.leads)}</td><td class="ka" data-l="Respon">${durasi(x.responMedian)}</td><td class="dua" data-l="Dalam ${S.slaMenit} menit">${meter(x.slaPersen, S.targetSla, persen(x.slaPersen))}</td><td class="ka hanya-lebar" data-l="Closing">${angka(x.closing)}</td><td class="ka" data-l="Konversi">${persen(x.konversi, 1)}</td><td class="ka hanya-lebar" data-l="Nilai closing">${rupiah(x.nilai)}</td><td class="ka hanya-lebar" data-l="Skor review">${angka(x.skorReview ?? NaN)}</td></tr>`).join("")}</tbody></table></div>` : ""}</section>` : ""}
        <div class="kolom-2 rata">
          <section class="kartu"><header class="kartu-kepala"><div><h2>Per waktu</h2><p>Menurut jam chat pertama masuk</p></div></header><div class="gulung"><table class="tbl"><thead><tr><th>Waktu</th><th class="ka">Leads</th><th class="ka hanya-lebar">Respon</th><th class="ka">Dalam target</th><th class="ka">Konversi</th></tr></thead><tbody>${waktu.map(({ k, r: x }) => `<tr><td><b>${esc(namaWaktu(k, S))}</b></td><td class="ka">${angka(x.leads)}</td><td class="ka hanya-lebar">${durasi(x.responMedian)}</td><td class="ka">${persen(x.slaPersen)}</td><td class="ka">${persen(x.konversi, 1)}</td></tr>`).join("")}</tbody></table></div></section>
          <section class="kartu"><header class="kartu-kepala"><div><h2>Follow up dari toko</h2><p>Percakapan yang dimulai kru, tidak masuk hitungan leads</p></div></header>
            <dl class="fakta"><div><dt>Follow up</dt><dd>${angka(r.followUp)}</dd></div><div><dt>Rata-rata per toko per hari</dt><dd>${(r.followUp / toko.length / nHari).toLocaleString("id-ID", { maximumFractionDigits: 1 })}</dd></div><div><dt>Dibalas customer</dt><dd>${angka(r.followUpDibalas)} (${persen(r.followUp ? r.followUpDibalas / r.followUp : null)})</dd></div><div><dt>Closing</dt><dd>${angka(r.followUpClosing)}</dd></div></dl>
            <p class="kecil redup-teks" style="margin-top:12px">Standar Modul M1: minimal 15 follow up WhatsApp per sales per hari.</p></section></div>
        <section class="kartu"><details class="definisi"><summary>Arti setiap angka</summary><dl>
          <dt>Leads</dt><dd>Customer yang chat lebih dulu dan bertanya. Chat internal, yang belum bertanya, dan yang ditandai Bukan calon pembeli tidak dihitung.</dd>
          <dt>Internal</dt><dd>Nomor WhatsApp toko IW, anggota grup WhatsApp internal, nama kontak seperti "SCM" atau "IW", dan nomor yang ditandai di menu Nomor Internal.</dd>
          <dt>Perlu dicek</dt><dd>Ada tanda bukan customer, tetapi belum pasti. Tidak dihitung leads sampai Kepala Toko memilih Customer atau Internal.</dd>
          <dt>Belum bertanya</dt><dd>Customer yang baru menulis "Halo", atau hanya memberi kabar seperti "saya sudah di parkiran". Tetap harus dibalas, dihitung leads begitu bertanya.</dd>
          <dt>Percakapan baru</dt><dd>Customer yang sama dihitung lagi bila chatnya berjeda lebih dari ${S.jedaSesiJam} jam.</dd>
          <dt>Respon pertama</dt><dd>Dari chat pertama customer sampai balasan pertama kru, hanya di jam buka. Angkanya median, jadi satu chat yang sangat lama tidak merusak hasil.</dd>
          <dt>Dalam ${S.slaMenit} menit</dt><dd>Chat customer yang dibalas dalam ${S.slaMenit} menit dibagi semua chat customer yang dibalas.</dd>
          <dt>Tidak dibalas</dt><dd>Chat customer yang belum pernah dibalas kru. Balasan otomatis WhatsApp Business tidak dihitung sebagai balasan.</dd>
          <dt>Hot, Warm, Cold</dt><dd>Hot sudah bicara pesan, bayar, atau kirim. Warm bertanya harga, stok, warna, atau pesanannya. Cold bertanya hal lain.</dd>
          <dt>Konversi</dt><dd>Closing dibagi leads.</dd></dl></details></section>`;

      const catatan = temuan(r, jam, alasan);
      $$("[data-buka-leads]", el).forEach((b) => (b.onclick = () => bukaLeads({ ...saringan, ...catatan[Number(b.dataset.bukaLeads)].aksi[1] })));
      $$("[data-toko]", el).forEach((b) => (b.onclick = () => { gantiKonteks(b.dataset.toko); scrollTo({ top: 0 }); }));
      pasangTombolTabel(el);
      if (harian.length) {
        kolom($('[data-grafik="harian"]', el), { data: harian.map((h) => ({ label: `${namaHari(h.tanggal)}, ${tgl(h.tanggal)}`, pendek: tglPendek(h.tanggal), nilai: h.leads, ket: `${angka(h.closing)} closing` })), nama: "Leads", ringkas: `Leads per hari, total ${angka(r.leads)}` });
        garisPersen($('[data-grafik="sla"]', el), { data: harian.map((h) => ({ label: `${namaHari(h.tanggal)}, ${tgl(h.tanggal)}`, pendek: tglPendek(h.tanggal), nilai: h.slaPersen, ket: `${angka(h.slaOk)} dari ${angka(h.slaDasar)} chat customer` })), target: S.targetSla, namaTarget: `Target ${persen(S.targetSla)}`, nama: "Dalam target", ringkas: `Dibalas dalam ${S.slaMenit} menit, rata-rata ${persen(r.slaPersen)}` });
      }
      kolom($('[data-grafik="jam"]', el), { data: jam.map((j) => ({ label: `${dua(j.jam)}.00 sampai ${dua(j.jam + 1)}.00`, pendek: dua(j.jam), nilai: j.leads, ket: j.leads ? `Respon ${durasi(j.responMedian)}` : "" })), nama: "Leads", pita: jb.penuh || jb.tutup <= jb.buka ? null : [Math.floor(jb.buka / 60), Math.ceil(jb.tutup / 60)], namaPita: "Jam buka", ringkas: "Leads per jam" });
    }

    async function muat() {
      const g = ++giliran;
      const rent = rentang(saringan);
      try {
        const hasil = await pemuatan.catat(muatSesi(rent));
        if (g !== giliran) return;
        semua = hasil;
        siap = true;
        gambar();
        // Pembanding diambil setelah angka utama tampil, dan hanya untuk periode sampai 31 hari supaya hemat kuota baca.
        if (selisihHari(rent.dari, rent.sampai) <= 31) {
          const sebelum = await muatSesi(rentangSebelum(rent));
          if (g !== giliran) return;
          lalu = sebelum.length ? sebelum : null;
          gambar();
        }
      } catch (e) {
        if (g === giliran && !siap) $("#d-isi", el).innerHTML = kosong("Angka gagal dimuat", e.message, `<button class="btn btn-garis" data-ulangi>${ikon("ulang", 18)}Coba lagi</button>`);
      }
    }
    pasangPeriode($("#d-saring", el), saringan, () => { siap = false; lalu = null; $("#d-isi", el).innerHTML = kosong("Memuat angka..."); muat(); });
    el.onclick = async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if ("ulangi" in b.dataset) muat();
      if ("excel" in b.dataset)
        await sibuk(b, "Menyiapkan", async () => {
          try {
            await pemuatan.selesai();
            const isi = milik(semua);
            if (!isi.length) return toast("Tidak ada data untuk diunduh.", "awas");
            const { excelDashboard } = await import("../excel.js");
            await excelDashboard(isi, { ...rentang(saringan), cakupan: judulKonteks(), toko: tokoKonteks() });
            toast("File Excel siap.", "ok");
          } catch (x) {
            toast(`Gagal membuat Excel: ${x.message}`, "galat");
          }
        });
    };
    muat();
    // Chat baru masuk terus, jadi grafik cukup disegarkan paling sering tiap 60 detik supaya tidak berkedip saat dibaca.
    let terakhir = Date.now();
    return {
      perbarui(apa) {
        if (apa === "konteks" || apa === "tema") return gambar();
        if (apa === "dasar" || (apa === "sesi" && Date.now() - terakhir > 60e3)) {
          terakhir = Date.now();
          muat();
        }
      },
      tutup: sembunyikanTip,
    };
  },
};
