// Pengaturan, bagian Laporan grup: nomor pengirim, grup tujuan, jam kirim, pratinjau, dan riwayat kirim.
import { $, $$, esc, ikon, kapan, kapanKalimat, kosong, pil, sibuk, tanya, titik, toast } from "../ui.js";
import { cariToko, sekarang, st, tanggalIni, tokoKu } from "../state.js";
import { muatSesi } from "../muat.js";
import { JENIS, penghubungHidup, tautkan } from "./whatsapp.js";
import { KODE_PENGIRIM, MAKS_GRUP_REKAP, MAKS_JAM_LAPORAN, POLA, STATUS_PERANGKAT } from "../../../shared/defaults.mjs";
import { keMenit, tambahHari, tampilNomor, wib } from "../../../shared/engine.mjs";
import { belumTaut, daftarJam, grupRekap, jadwalKirim, kirimanBerikutnya, rentangKini, teksLaporanManajemen, teksLaporanPagi, teksLaporanToko } from "../../../shared/laporan.mjs";
import { angkaTren, rentangTren } from "../../../shared/harian.mjs";
import { svgTren } from "../../../shared/grafik-tren.mjs";

const PENGIRIM = { kode: KODE_PENGIRIM, nama: "Nomor pengirim laporan" };
const kalimat = (sesudah) => ({
  hp: "HP nomor pengirim",
  nomor: "Nomor WhatsApp pengirim",
  awal: "Pakai nomor yang sudah menjadi anggota grup tujuan, bukan nomor WhatsApp toko. Cukup sekali, setelah itu tersambung terus.",
  kecil: "Aplikasi membaca nama grup di nomor ini dan mengirim laporan ke grup yang dipilih. Chat di nomor ini tidak disimpan dan tidak dihitung leads.",
  berhasil: "Nomor pengirim tersambung",
  lanjut: "Daftar grupnya sedang dibaca. Setelah itu pilih grup tujuan, lalu tekan Simpan.",
  tutup: "Pilih grup tujuan",
  sesudah,
});
const jamTitik = (hhmm) => hhmm.replace(":", ".");
const gabung = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} dan ${a[a.length - 1]}` : a.join(""));
const pengirim = () => st.perangkat[KODE_PENGIRIM] || {};
const statusPengirim = () => pengirim().status || "belum";
/** Grup yang paling mungkin dimaksud, bila hanya satu yang namanya cocok. */
function tebakGrup(daftar) {
  const leader = daftar.filter((g) => /leader/i.test(g.nama));
  const iw = leader.filter((g) => /inti ?warna|\biw\b/i.test(g.nama));
  return iw.length === 1 ? iw[0].id : leader.length === 1 ? leader[0].id : "";
}

/**
 * Bagian Laporan grup di dalam `induk`. kotor() dan aturKotor(ya) = ada perubahan yang belum disimpan.
 * Hasilnya { tutup, perbarui }.
 */
export function bagianLaporan(induk, { kotor, aturKotor }) {
  // Wadah sendiri, supaya pendengarnya ikut hilang saat pindah ke bagian lain.
  const el = document.createElement("div");
  induk.replaceChildren(el);
  el.innerHTML = kosong("Memuat laporan grup...");
  const toko = tokoKu();
  let cfg = null; // yang tersimpan, ditambah daftar grup dan riwayat
  let draf = null; // yang sedang diisi di layar
  let ditebak = false; // grupnya dipilihkan aplikasi, belum disimpan
  let sesi = null; // untuk pratinjau: hari ini dan 2 hari sebelumnya, seperti yang dibaca penghubung
  let sesiPagi = null; // untuk pratinjau rekap pagi: sejak sehari sebelum rentang grafik tren, baru dimuat waktu pratinjaunya dipilih
  let pratinjau = "manajemen";
  const REKAP = ["manajemen", "pagi"]; // pratinjau yang dikirim ke grup rekap semua toko
  let tesKe = ""; // grup yang menerima Kirim tes, bila rekapnya dikirim ke beberapa grup

  // Rekap semua toko bisa ke beberapa grup: yang pertama di grupManajemen, sisanya di grupTambahan.
  const dari = (x) => {
    const rekap = grupRekap(x);
    return structuredClone({ aktif: x.aktif, lewat: x.lewat, jadwal: x.jadwal, jam: daftarJam(x.jam), jamPagi: POLA.jam.test(x.jamPagi || "") ? x.jamPagi : "", grupManajemen: rekap[0] || "", grupTambahan: rekap.slice(1), grupToko: x.grupToko || {}, nilai: x.nilai === true });
  };
  const berubah = () => { ditebak = false; aturKotor(true); };
  const cariGrup = (id) => cfg.grup.find((g) => g.id === id);
  const adaTujuan = (x) => !!(grupRekap(x).length || Object.keys(x.grupToko || {}).length);
  const rekapDraf = () => grupRekap(draf);
  /** Pengaturannya dikunci pemilik untuk akun lain: di layar ini hanya bisa dilihat. */
  const dikunci = () => !!cfg?.kunci && !cfg.kunci.milikku;
  function ketKunci() {
    const diubah = cfg.diubahAt ? `Terakhir diubah ${kapanKalimat(cfg.diubahAt, sekarang())}${cfg.diubahOleh ? ` oleh ${esc(cfg.diubahOleh)}` : ""}.` : "";
    if (!cfg.kunci) return diubah ? `<p class="kecil redup-teks" id="l-diubah">${diubah}</p>` : "";
    const siapa = esc(cfg.kunci.nama || "pemilik aplikasi");
    return `<div class="kabar kunci-laporan" id="l-kunci">${ikon("kunci", 18)}<p>${cfg.kunci.tutup ? "<b>Dikunci untuk semua akun.</b> Jam kirim, grup tujuan, dan cara kirim tidak bisa diubah dari aplikasi. Perubahannya lewat pemilik aplikasi." : cfg.kunci.milikku ? "<b>Dikunci untuk akun Anda.</b> Admin lain hanya bisa melihat jam kirim dan grup tujuan." : `<b>Dikunci oleh ${siapa}.</b> Jam kirim, grup tujuan, dan cara kirim hanya bisa diubah dari akun itu.`} ${diubah}</p></div>`;
  }

  /* ---------- kesiapan ---------- */
  function siapPengirim(hidup) {
    if (cfg.lewat === "fonnte") return { ok: !!cfg.tokenAda, teks: cfg.tokenAda ? "Lewat Fonnte, token sudah diisi" : "Lewat Fonnte, tetapi tokennya belum diisi. Isi di bagian Cara kirim lain" };
    const s = statusPengirim();
    const p = pengirim();
    const mati = hidup ? "" : "disabled";
    const tombol = [];
    if (["belum", "dikeluarkan", "kendala"].includes(s)) tombol.push(`<button type="button" class="btn btn-utama btn-kecil" data-wa="taut" ${mati}>${ikon("tautan", 16)}Tautkan nomor</button>`);
    if (["menyambung-ulang", "kendala"].includes(s)) tombol.push(`<button type="button" class="btn btn-garis btn-kecil" data-wa="sambung" ${mati}>${ikon("ulang", 16)}Sambung ulang</button>`);
    if (["tunggu-qr", "tunggu-kode", "menyambung"].includes(s)) tombol.push(`<button type="button" class="btn btn-garis btn-kecil" data-wa="batal">Batalkan</button>`);
    if (["tersambung", "menyambung-ulang"].includes(s)) tombol.push(`<button type="button" class="btn btn-teks merah" data-wa="putus" ${mati}>Putuskan</button>`);
    const ket = s === "tersambung" ? "" : p.galat || (s === "belum" ? "Nomor WhatsApp lain yang sudah menjadi anggota grup, bukan nomor toko" : "");
    return { ok: s === "tersambung", teks: [p.nomor && tampilNomor(p.nomor), ket].filter(Boolean).join(". "), pil: s === "belum" ? "" : pil(STATUS_PERANGKAT[s] || s, JENIS[s]), tombol: tombol.join("") };
  }
  function siapGrup() {
    const rekap = grupRekap(cfg);
    const g = rekap.map(cariGrup);
    if (!adaTujuan(cfg)) {
      const pilihan = ditebak && cariGrup(draf.grupManajemen);
      return { ok: false, teks: pilihan ? `${pilihan.nama} sudah dipilihkan di bawah. Tekan Simpan` : cfg.grup.length ? "Pilih di bawah, lalu tekan Simpan" : cfg.lewat === "fonnte" ? "Tekan Perbarui daftar grup di bawah, lalu pilih" : "Dipilih setelah nomor pengirim ditautkan" };
    }
    if (!rekap.length) return { ok: true, teks: `${Object.keys(cfg.grupToko).length} grup toko` };
    const tutup = g.find((x) => x?.tutup);
    if (tutup) return { ok: false, teks: `${tutup.nama}. Di grup ini hanya admin yang bisa mengirim, jadi jadikan nomor pengirim admin grupnya` };
    if (g.some((x) => !x) && cfg.grup.length) return { ok: false, teks: `Nomor pengirim tidak ada lagi di ${rekap.length > 1 ? "salah satu grup" : "grup"} yang dipilih. Pilih grup lagi di bawah` };
    return { ok: true, teks: g.every(Boolean) ? gabung(g.map((x) => x.nama)) : "Sudah dipilih" };
  }
  function siapToko() {
    const n = toko.filter((t) => st.perangkat[t.kode]?.status === "tersambung").length;
    const pernah = st.sesi.length > 0 || toko.some((t) => !belumTaut(st.perangkat[t.kode]));
    return {
      ok: n > 0,
      cukup: pernah,
      teks: n ? `${n} dari ${toko.length} toko tersambung` : pernah ? "Tidak ada yang tersambung sekarang. Laporan tetap dikirim, tetapi angkanya tidak bertambah" : "Belum ada yang ditautkan. Laporan dikirim setelah ada minimal satu toko",
      tombol: n < toko.length ? `<a class="btn btn-garis btn-kecil" href="#whatsapp" data-wa="toko">Tautkan toko</a>` : "",
    };
  }
  let siapLama = "";
  function gambarSiap() {
    const kotak = $("#l-siap", el);
    if (!kotak) return;
    const hidup = penghubungHidup();
    const baris = [["Nomor pengirim", siapPengirim(hidup)], ["Grup tujuan", siapGrup()], ["WhatsApp toko", siapToko()]];
    const siap = hidup && baris.every(([, x]) => x.cukup ?? x.ok);
    const berikut = kirimanBerikutnya(cfg, st.setelan, sekarang());
    const w = berikut && wib(berikut.pada);
    const kabar = !cfg.aktif ? "Laporan otomatis sedang dimatikan."
      : !hidup ? "Penghubung WhatsApp sedang tidak menyala. Laporan dikirim lagi setelah menyala."
      : !siap ? "Laporan mulai dikirim setelah semua bagian di atas siap."
      : w ? `Kiriman berikutnya ${w.tanggal === tanggalIni() ? "hari ini" : "besok"} jam ${jamTitik(w.hhmm)}.` : "Jadwal kirimnya belum diatur.";
    const html = `<header class="kartu-kepala"><div><h2>Laporan otomatis ke grup</h2><p>${cfg.jadwal === "waktu" ? "Dikirim sendiri setiap akhir pembagian waktu" : `Dikirim sendiri setiap hari jam ${gabung(daftarJam(cfg.jam).map(jamTitik))} WIB`}${POLA.jam.test(cfg.jamPagi || "") ? `, ditambah rekap pagi dengan grafik jam ${jamTitik(cfg.jamPagi)}` : ""}</p></div>${!cfg.aktif ? pil("Mati") : siap ? pil("Menyala", "baik") : pil("Belum lengkap", "awas")}</header>
      <ul class="siap">${baris.map(([judul, x]) => `<li class="${x.ok ? "sudah" : ""}">${ikon(x.ok ? "centangBulat" : "peringatan", 22)}<div><b>${judul}</b> ${x.pil || ""}<p>${esc(x.teks)}</p></div>${x.tombol ? `<div class="deret">${x.tombol}</div>` : ""}</li>`).join("")}</ul>
      <p class="siap-kabar"><b>${esc(kabar)}</b></p>`;
    if (html === siapLama && kotak.childElementCount) return;
    siapLama = html;
    const fokus = document.activeElement?.dataset?.wa;
    kotak.innerHTML = html;
    if (fokus) $(`[data-wa="${fokus}"]`, kotak)?.focus({ preventScroll: true });
  }

  /* ---------- pratinjau ---------- */
  const tebal = (t) => esc(t).replace(/\*([^*\n]+)\*/g, "<b>$1</b>");
  function teks(ke) {
    // Jam chat yang dihitung mengikuti jadwal yang tersimpan, sama dengan yang dipakai Kirim tes.
    const umum = { sesi, tanggal: tanggalIni(), rentang: rentangKini(cfg, st.setelan, sekarang()), setelan: st.setelan, now: sekarang(), nilai: draf.nilai };
    return ke === "manajemen" ? teksLaporanManajemen({ ...umum, toko, perangkat: st.perangkat }) : teksLaporanToko({ ...umum, toko: cariToko(ke), putus: st.perangkat[ke]?.status !== "tersambung" });
  }
  /** Rekap pagi: sehari penuh kemarin dan gambar tren, sama dengan yang dikirim penghubung. */
  function isiPagi() {
    const umum = { toko, sesi: sesiPagi, hari: tambahHari(tanggalIni(), -1), setelan: st.setelan, now: sekarang() };
    const tren = angkaTren(umum);
    return { gambar: svgTren(tren, { target: st.setelan.slaMenit }).svg, teks: teksLaporanPagi({ ...umum, tren, perangkat: st.perangkat, nilai: draf.nilai }) };
  }
  function gambarPratinjau() {
    const kotak = $("#p-teks", el);
    const foto = $("#p-gambar", el);
    if (!kotak) return;
    if (pratinjau !== "pagi") {
      foto.hidden = true;
      foto.innerHTML = "";
      kotak.innerHTML = sesi ? tebal(teks(pratinjau)) : "Memuat angka hari ini...";
      return;
    }
    if (!sesiPagi) {
      foto.hidden = true;
      kotak.textContent = "Memuat angka sejak awal rentang grafik...";
      return void muatPagi();
    }
    const isi = isiPagi();
    foto.hidden = false;
    foto.innerHTML = isi.gambar; // SVG buatan aplikasi sendiri: nama toko di dalamnya sudah diamankan
    kotak.innerHTML = tebal(isi.teks);
  }
  let muatKe = 0;
  async function muatPagi() {
    const ke = ++muatKe;
    const hari = tanggalIni();
    try {
      const x = await muatSesi({ dari: tambahHari(rentangTren(tambahHari(hari, -1)).dari, -1), sampai: hari });
      if (ke !== muatKe) return;
      sesiPagi = x;
      if (pratinjau === "pagi") gambarPratinjau();
    } catch (e) {
      if (ke === muatKe && pratinjau === "pagi" && $("#p-teks", el)) $("#p-teks", el).textContent = `Pratinjau gagal dimuat: ${e.message}`;
    }
  }
  let muat = 0;
  async function muatAngka() {
    const ke = ++muat;
    const hari = tanggalIni();
    try {
      const x = await muatSesi({ dari: tambahHari(hari, -2), sampai: hari });
      if (ke !== muat) return;
      sesi = x;
      gambarPratinjau();
    } catch (e) {
      if (ke === muat && $("#p-teks", el)) $("#p-teks", el).textContent = `Pratinjau gagal dimuat: ${e.message}`;
    }
  }

  /* ---------- isian ---------- */
  function pilihGrup(nama, nilai, label, { kosong = "Tidak dikirim", i } = {}) {
    return `<select class="inp" name="${nama}"${i === undefined ? "" : ` data-i="${i}"`} aria-label="${esc(label)}"><option value="">${kosong}</option>${cfg.grup.map((g) => `<option value="${esc(g.id)}" ${g.id === nilai ? "selected" : ""}>${esc(g.nama)}${g.tutup ? " (khusus admin grup)" : ""}</option>`).join("")}${nilai && !cariGrup(nilai) ? `<option value="${esc(nilai)}" selected>Grup yang tidak ada di daftar</option>` : ""}</select>`;
  }
  function ketGrup() {
    const rekap = rekapDraf();
    const tutup = rekap.map(cariGrup).find((g) => g?.tutup);
    if (tutup) return `<span class="teks-bahaya">Di grup ${rekap.length > 1 ? esc(tutup.nama) : "ini"} hanya admin yang bisa mengirim. Jadikan nomor pengirim admin grupnya, lalu tekan Perbarui daftar grup.</span>`;
    if (ditebak) return "<b>Dipilihkan karena namanya cocok. Tekan Simpan supaya laporan dikirim ke sini.</b>";
    if (!cfg.grup.length) return draf.lewat === "fonnte" ? "Tekan Perbarui daftar grup setelah token Fonnte diisi." : statusPengirim() === "tersambung" ? "Daftar grup sedang dibaca, biasanya kurang dari satu menit." : "Daftar grup muncul setelah nomor pengirim ditautkan.";
    return "Isinya angka saja. Nama dan nomor customer tidak ditulis.";
  }
  /** Chat jam berapa yang dimuat setiap kiriman, supaya akibat jam yang dipilih langsung kelihatan. */
  function ketJam() {
    const jam = draf.jam.filter((x) => POLA.jam.test(x));
    if (!jam.length) return "";
    const isi = jadwalKirim({ jadwal: "harian", jam }, st.setelan, tanggalIni()).map(({ rentang: r }) => `jam ${jamTitik(r.akhir)} berisi chat ${jamTitik(r.awal)}-${jamTitik(r.akhir)}`);
    const akhir = daftarJam(jam).at(-1);
    const { jamBuka, jamTutup } = st.setelan;
    const sisa = keMenit(jamBuka) < keMenit(jamTutup) && keMenit(akhir) < keMenit(jamTutup) ? ` Chat setelah jam ${jamTitik(akhir)} tidak ikut laporan grup hari itu.` : "";
    return `Laporan ${gabung(isi)}.${sisa}`;
  }
  function gambarJam() {
    $("#l-jam", el).innerHTML = `${draf.jam.map((j, i) => `<span class="satu-jam"><input class="inp" type="time" name="jam" data-i="${i}" value="${esc(j)}" aria-label="Jam kirim ${i + 1}">${draf.jam.length > 1 ? `<button type="button" class="tbl-ikon" data-hapus-jam="${i}" aria-label="Hapus jam kirim ${i + 1}">${ikon("x", 18)}</button>` : ""}</span>`).join("")}
      ${draf.jam.length < MAKS_JAM_LAPORAN ? `<button type="button" class="btn btn-garis btn-kecil" data-tambah-jam>${ikon("tambah", 16)}Tambah jam</button>` : ""}`;
    $("#l-ket-jam", el).textContent = ketJam();
  }
  /** Grup lain yang menerima rekap yang sama. Baris yang belum dipilih dan grup yang kembar dibuang saat disimpan. */
  function gambarGrupLain() {
    const kotak = $("#l-grup-lain", el);
    if (!kotak) return;
    const lain = draf.grupTambahan;
    const bolehTambah = (draf.grupManajemen || lain.length) && lain.length < MAKS_GRUP_REKAP - 1;
    kotak.hidden = !lain.length && !bolehTambah;
    kotak.innerHTML = `${lain.length ? "<span>Grup lain yang menerima rekap yang sama</span>" : ""}
      ${lain.map((id, i) => `<span class="satu-grup">${pilihGrup("g-lain", id, `Grup lain ke-${i + 1}`, { kosong: "Pilih grup", i })}<button type="button" class="tbl-ikon" data-hapus-grup="${i}" aria-label="Hapus grup lain ke-${i + 1}">${ikon("x", 18)}</button></span>`).join("")}
      ${bolehTambah ? `<div><button type="button" class="btn btn-garis btn-kecil" data-tambah-grup>${ikon("tambah", 16)}Tambah grup</button></div>` : ""}`;
  }
  /** Kirim tes hanya ke satu grup. Bila rekapnya dikirim ke beberapa grup, grupnya dipilih di samping tombolnya. */
  let tesLama = null;
  function gambarTes() {
    const kotak = $("#p-grup", el);
    if (!kotak) return;
    const rekap = REKAP.includes(pratinjau) ? rekapDraf() : [];
    if (!rekap.includes(tesKe)) tesKe = rekap[0] || "";
    kotak.hidden = rekap.length < 2;
    const html = rekap.map((id) => `<option value="${esc(id)}" ${id === tesKe ? "selected" : ""}>${esc(cariGrup(id)?.nama || "Grup yang tidak ada di daftar")}</option>`).join("");
    if (html === tesLama && kotak.childElementCount) return; // pilihan yang sedang dibuka tidak diganggu
    tesLama = html;
    kotak.innerHTML = html;
  }
  function gambarForm() {
    const kotak = $("#l-form", el);
    if (!kotak) return;
    const f = kotak.contains(document.activeElement) ? document.activeElement : null;
    const fokus = f?.name ? `[name="${f.name}"]${f.dataset.i ? `[data-i="${f.dataset.i}"]` : ""}` : "";
    const perToko = Object.keys(draf.grupToko).length;
    const buka = (k, bawaan) => ($(`[data-lipat="${k}"]`, kotak)?.open ?? bawaan ? "open" : "");
    const kunci = dikunci();
    kotak.innerHTML = `<section class="kartu"><header class="kartu-kepala tumpuk-hp"><div><h2>Grup dan jam kirim</h2><p>${kunci ? "Hanya bisa dilihat dari akun ini" : "Berlaku setelah ditekan Simpan"}</p></div><button type="button" class="btn btn-garis btn-kecil" data-grup>${ikon("ulang", 16)}Perbarui daftar grup</button></header>
      ${ketKunci()}
      <fieldset class="form polos" ${kunci ? "disabled" : ""}>
        <label class="centang"><input type="checkbox" name="aktif" ${draf.aktif ? "checked" : ""}><span><b>Kirim laporan ke grup secara otomatis</b></span></label>
        <label class="isian"><span>Grup untuk rekap semua toko</span>${pilihGrup("g-manajemen", draf.grupManajemen, "Grup untuk rekap semua toko")}<small id="l-ket-grup">${ketGrup()}</small></label>
        <div class="isian" id="l-grup-lain"></div>
        <div class="form-2"><label class="isian"><span>Jadwal</span><select class="inp" name="jadwal"><option value="harian" ${draf.jadwal !== "waktu" ? "selected" : ""}>Setiap hari di jam tertentu</option><option value="waktu" ${draf.jadwal === "waktu" ? "selected" : ""}>Setiap akhir pembagian waktu (${esc(st.setelan.waktu.map((w) => w.nama).join(", "))})</option></select></label>
          <div class="isian" data-jam ${draf.jadwal === "waktu" ? "hidden" : ""}><span>Jam kirim (WIB)</span><div class="deret-jam" id="l-jam"></div><small id="l-ket-jam"></small></div></div>
        <div class="form-2"><label class="centang"><input type="checkbox" name="pagi" ${draf.jamPagi ? "checked" : ""}><span><b>Rekap pagi dengan grafik</b><small>Sehari penuh kemarin dan gambar tren rata-rata respon harian per toko, ke grup rekap semua toko</small></span></label>
          <label class="isian" data-pagi ${draf.jamPagi ? "" : "hidden"}><span>Jam rekap pagi (WIB)</span><input class="inp" type="time" name="jamPagi" value="${esc(draf.jamPagi)}" aria-label="Jam rekap pagi"></label></div>
        <label class="centang"><input type="checkbox" name="nilai" ${draf.nilai ? "checked" : ""}><span><b>Tulis nilai rupiah closing</b><small>Biasanya tidak untuk grup leader</small></span></label>
        <details class="definisi" data-lipat="toko" ${buka("toko", perToko > 0)}><summary>Laporan satu toko ke grup tokonya sendiri${perToko ? ` (${perToko})` : ", tidak wajib"}</summary>
          <p class="kecil redup-teks lipat-ket">Laporan per toko memuat nama customer yang menunggu dan 4 angka terakhir nomornya, jadi pilih grup yang isinya kru toko itu saja.</p>
          <div class="grup-tujuan">${toko.map((t) => `<div class="atur-baris"><span class="nama-toko">${titik(t)}<b>${esc(t.nama)}</b></span>${pilihGrup(`g-${t.kode}`, draf.grupToko[t.kode], `Grup ${t.nama}`)}</div>`).join("")}</div></details>
        <details class="definisi" data-lipat="cara" ${buka("cara", draf.lewat === "fonnte")}><summary>Cara kirim lain</summary>
          <div class="pilihan tegak lipat-ket" role="radiogroup" aria-label="Cara kirim">
            <label><input type="radio" name="lewat" value="nomor" ${draf.lewat !== "fonnte" ? "checked" : ""}><span><b>Nomor pengirim yang ditautkan</b><small>Ditautkan di aplikasi ini seperti WhatsApp Web, tanpa biaya langganan</small></span></label>
            <label><input type="radio" name="lewat" value="fonnte" ${draf.lewat === "fonnte" ? "checked" : ""}><span><b>Fonnte</b><small>Nomor yang disambungkan di fonnte.com, memakai kuota paketnya</small></span></label></div>
          <div class="isian lipat-ket" data-fonnte ${draf.lewat === "fonnte" ? "" : "hidden"}><span>Token Fonnte ${cfg.tokenAda ? pil("Sudah diisi", "baik") : pil("Belum diisi", "awas")}</span>
            <div class="deret-isian"><input class="inp" type="password" id="l-token" aria-label="Token Fonnte" placeholder="${cfg.tokenAda ? "Ganti token" : "Tempel token di sini"}" autocomplete="new-password" maxlength="100"><button type="button" class="btn btn-garis" data-token>Simpan token</button></div><small>Disimpan di server, tidak bisa dibaca lagi dari aplikasi.</small></div></details>
        <div class="salah" role="alert"></div>
        ${kunci ? "" : `<div class="aksi" style="margin:0"><button class="btn btn-utama">Simpan laporan grup</button></div>`}
      </fieldset></section>`;
    gambarJam();
    gambarGrupLain();
    if (fokus) $(fokus, kotak)?.focus({ preventScroll: true });
  }
  function gambarRiwayat() {
    const now = sekarang();
    const tanda = (x) => (x.lewati ? pil("Dilewati") : x.ok ? pil("Berhasil", "baik") : pil("Gagal", "bahaya"));
    $("#l-riwayat", el).innerHTML = `<header class="kartu-kepala"><div><h2>Riwayat kirim</h2></div></header>${cfg.log.length ? `<ul class="riwayat-kirim">${cfg.log.slice(0, 12).map((x) => `<li>${tanda(x)}<span>${esc(x.teks)}<small>${kapan(x.at, now)}</small></span></li>`).join("")}</ul>` : kosong("Belum ada kiriman")}`;
  }
  function gambar() {
    el.innerHTML = `<div class="form"><section class="kartu" id="l-siap"></section><form id="l-form" novalidate autocomplete="off"></form>
      <div class="kolom-2"><section class="kartu"><header class="kartu-kepala"><div><h2>Pratinjau</h2><p>Isi yang sama dengan yang dikirim, memakai angka sekarang</p></div></header>
        <select class="inp" id="p-ke" aria-label="Laporan yang dilihat"><option value="manajemen">Rekap semua toko</option><option value="pagi">Rekap pagi dengan grafik (kemarin)</option>${toko.map((t) => `<option value="${esc(t.kode)}">${esc(t.nama)}</option>`).join("")}</select>
        <div class="pratinjau-gambar lipat-ket" id="p-gambar" hidden></div><div class="pratinjau lipat-ket" id="p-teks"></div><div class="aksi"><select class="inp" id="p-grup" aria-label="Grup yang menerima tes" hidden></select><button type="button" class="btn btn-garis" data-tes>${ikon("kirim", 18)}Kirim tes ke grup ini</button></div></section>
      <section class="kartu" id="l-riwayat"></section></div></div>`;
    tesLama = null;
    gambarForm();
    gambarPratinjau();
    gambarTes();
  }

  /* ---------- perubahan di layar ---------- */
  el.oninput = el.onchange = (e) => {
    const x = e.target;
    if (x.id === "p-ke") {
      pratinjau = x.value;
      gambarTes();
      return gambarPratinjau();
    }
    if (x.id === "p-grup") return void (tesKe = x.value);
    if (!x.name || !x.closest("#l-form")) return;
    if (x.name === "aktif" || x.name === "nilai") draf[x.name] = x.checked;
    else if (x.name === "pagi") {
      draf.jamPagi = x.checked ? draf.jamPagi || "08:00" : "";
      $("[data-pagi]", el).hidden = !x.checked;
      $('[name="jamPagi"]', el).value = draf.jamPagi;
    } else if (x.name === "jam") draf.jam[Number(x.dataset.i)] = x.value;
    else if (x.name === "g-manajemen") draf.grupManajemen = x.value;
    else if (x.name === "g-lain") draf.grupTambahan[Number(x.dataset.i)] = x.value;
    else if (x.name.startsWith("g-")) {
      if (x.value) draf.grupToko[x.name.slice(2)] = x.value;
      else delete draf.grupToko[x.name.slice(2)];
    } else draf[x.name] = x.value; // jadwal, lewat
    berubah();
    $("[data-jam]", el).hidden = draf.jadwal === "waktu";
    $("[data-fonnte]", el).hidden = draf.lewat !== "fonnte";
    $("#l-ket-grup", el).innerHTML = ketGrup();
    gambarSiap();
    gambarTes();
    if (x.name === "jam") $("#l-ket-jam", el).textContent = ketJam();
    if (x.name === "g-manajemen") gambarGrupLain(); // tombol Tambah grup baru muncul setelah grup pertama dipilih
    if (x.name === "nilai") gambarPratinjau();
  };
  async function simpan(e) {
    const salah = $(".salah", el);
    const tolak = (x) => void (salah.textContent = x);
    tolak("");
    if (dikunci()) return tolak(cfg.kunci.tutup ? "Pengaturan ini dikunci untuk semua akun. Perubahannya lewat pemilik aplikasi." : "Pengaturan ini dikunci. Hanya akun pemegang kuncinya yang bisa mengubah.");
    if (draf.jadwal !== "waktu" && (draf.jam.some((x) => !POLA.jam.test(x)) || new Set(draf.jam).size !== draf.jam.length)) return tolak("Jam kirim belum benar. Isi semua jam, dan jangan ada yang sama.");
    if (draf.jamPagi && !POLA.jam.test(draf.jamPagi)) return tolak("Jam rekap pagi belum benar.");
    if (draf.aktif && draf.jamPagi && !rekapDraf().length) return tolak("Rekap pagi dikirim ke grup rekap semua toko. Pilih grupnya dulu, atau hilangkan centang Rekap pagi dengan grafik.");
    if (draf.aktif && !adaTujuan(draf)) return tolak("Pilih grup tujuannya dulu, atau hilangkan centang Kirim laporan ke grup.");
    if (draf.aktif && draf.lewat === "fonnte" && !cfg.tokenAda) return tolak("Isi token Fonnte dulu.");
    const rekap = rekapDraf();
    const baru = { ...structuredClone(draf), jam: daftarJam(draf.jam), grupManajemen: rekap[0] || "", grupTambahan: rekap.slice(1) };
    const kapanKirim = `${baru.jadwal === "waktu" ? "setiap akhir pembagian waktu" : `jam ${gabung(baru.jam.map(jamTitik))}`}${baru.jamPagi ? `, rekap pagi jam ${jamTitik(baru.jamPagi)}` : ""}`;
    const grup = [rekap.length && `rekap semua toko ke ${gabung(rekap.map((id) => cariGrup(id)?.nama || "grup yang dipilih"))}`, Object.keys(baru.grupToko).length && `${Object.keys(baru.grupToko).length} grup toko`].filter(Boolean).join(", ");
    try {
      await sibuk(e.submitter || $(".btn-utama", $("#l-form", el)), "Menyimpan", () => st.data.simpanLaporan({ ...baru, ringkas: (baru.aktif ? `Menyala, ${kapanKirim}, ${grup}` : "Laporan otomatis mati").slice(0, 280) }));
      ditebak = false;
      aturKotor(false);
      const siap = baru.lewat === "fonnte" || statusPengirim() === "tersambung";
      toast(!baru.aktif ? "Laporan grup dimatikan." : siap ? `Tersimpan. Laporan dikirim ${kapanKirim}.` : "Tersimpan. Tautkan nomor pengirimnya supaya laporan bisa dikirim.", "ok", 5000);
      if (!el.isConnected) return;
      draf = baru;
      gambarForm();
      gambarSiap();
      gambarTes();
    } catch (x) {
      tolak(`Gagal disimpan: ${x.message}`);
    }
  }
  el.onsubmit = (e) => {
    e.preventDefault();
    if (!cfg) return;
    if (document.activeElement?.id === "l-token") return simpanToken($("[data-token]", el)); // Enter di isian token
    return simpan(e);
  };
  const gagal = (x) => toast(`Gagal: ${x.message}`, "galat", 6000);
  async function simpanToken(b) {
    const v = $("#l-token", el).value.trim();
    if (v.length < 8) return toast("Token terlalu pendek.", "awas");
    try {
      await sibuk(b, "Menyimpan", () => st.data.simpanToken(v));
      toast("Token disimpan.", "ok");
    } catch (x) {
      gagal(x);
    }
  }
  async function aturWa(b) {
    const aksi = b.dataset.wa;
    if (aksi === "taut") return tautkan(PENGIRIM, kalimat(() => $("#l-form", el)?.scrollIntoView({ behavior: "smooth", block: "start" })));
    if (aksi === "putus" && !(await tanya("Nomor pengirim dilepas dari aplikasi. Laporan tidak terkirim sampai ada nomor pengirim yang ditautkan lagi.", { judul: "Putuskan nomor pengirim", ya: "Putuskan", bahaya: true }))) return;
    try {
      await sibuk(b, "Memproses", () => st.data.perintah({ sambung: "sambung", putus: "putus", batal: "batal-taut" }[aksi], { toko: KODE_PENGIRIM }));
      toast({ putus: "Nomor pengirim dilepas.", sambung: "Nomor pengirim sedang disambungkan lagi.", batal: "Tautan dibatalkan." }[aksi], "ok");
    } catch (x) {
      gagal(x);
    }
  }
  async function kirimTes(b) {
    const ke = pratinjau;
    const rekap = rekapDraf();
    const id = REKAP.includes(ke) ? (rekap.includes(tesKe) ? tesKe : rekap[0]) : draf.grupToko[ke];
    if (!id) return toast(REKAP.includes(ke) ? "Pilih grup untuk rekap semua toko dulu." : "Pilih grup untuk toko ini dulu.", "awas");
    if (draf.lewat !== "fonnte" && statusPengirim() !== "tersambung") return toast("Tautkan nomor pengirimnya dulu.", "awas");
    const nama = cariGrup(id)?.nama || "grup yang dipilih";
    if (!(await tanya(`Laporan ini dikirim sekarang ke grup "${nama}". Semua anggota grup akan membacanya.`, { judul: "Kirim tes", ya: "Kirim sekarang" }))) return;
    try {
      await sibuk(b, "Mengirim", () => st.data.tesLaporan({ ke, grup: id, nama, lewat: draf.lewat, nilai: draf.nilai }));
      toast(`Terkirim ke ${nama}.`, "ok");
    } catch (x) {
      gagal(x);
    }
  }
  el.onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b || !cfg) return;
    if (b.dataset.wa) return aturWa(b);
    if ("tes" in b.dataset) return kirimTes(b);
    if ("token" in b.dataset) return simpanToken(b);
    if ("tambahJam" in b.dataset) {
      draf.jam.push("");
      berubah();
      gambarJam();
      return $$('[name="jam"]', el).at(-1).focus();
    }
    if (b.dataset.hapusJam) {
      draf.jam.splice(Number(b.dataset.hapusJam), 1);
      berubah();
      return gambarJam();
    }
    if ("tambahGrup" in b.dataset) {
      draf.grupTambahan.push("");
      berubah();
      gambarGrupLain();
      return $$('[name="g-lain"]', el).at(-1).focus();
    }
    if (b.dataset.hapusGrup) {
      draf.grupTambahan.splice(Number(b.dataset.hapusGrup), 1);
      berubah();
      gambarGrupLain();
      $("#l-ket-grup", el).innerHTML = ketGrup();
      gambarSiap();
      return gambarTes();
    }
    if ("grup" in b.dataset)
      try {
        const n = await sibuk(b, "Membaca", () => st.data.ambilGrup(draf.lewat));
        toast(n ? `${n} grup ditemukan.` : "Nomor ini belum masuk grup mana pun.", n ? "ok" : "awas");
      } catch (x) {
        gagal(x);
      }
  };

  const isiForm = () => JSON.stringify([dari(cfg), cfg.grup, !!cfg.tokenAda, cfg.kunci, cfg.diubahAt, cfg.diubahOleh]);
  const lepas = st.data.tontonLaporan((x) => {
    const awal = !cfg;
    const lama = awal ? "" : isiForm();
    cfg = { ...x, grup: x.grup || [], log: x.log || [] };
    if (awal || !kotor()) draf = dari(cfg);
    else if (dikunci()) {
      // Dikunci selagi layar ini terbuka: isian yang belum disimpan dibuang, yang tampil adalah yang tersimpan.
      draf = dari(cfg);
      ditebak = false;
      aturKotor(false);
    }
    // Baru pertama kali diatur: grup yang namanya cocok dipilihkan, tinggal ditekan Simpan.
    const tebakan = !cfg.pernahDisimpan && !draf.grupManajemen && tebakGrup(cfg.grup);
    if (tebakan) {
      draf.grupManajemen = tebakan;
      aturKotor(true);
      ditebak = true;
    }
    if (awal) gambar();
    else if (lama !== isiForm()) gambarForm(); // selain itu isian yang sedang diketik tidak diganggu
    gambarSiap();
    gambarRiwayat();
    gambarTes();
    if (awal) muatAngka();
  });
  return {
    tutup() {
      muat++;
      muatKe++;
      lepas();
    },
    perbarui(apa) {
      if (!cfg) return;
      if (apa === "sesi") {
        if (sesiPagi) muatPagi();
        return void muatAngka();
      }
      if (!["perangkat", "dasar", "waktu"].includes(apa)) return;
      gambarSiap();
      gambarPratinjau();
      $("#l-ket-grup", el).innerHTML = ketGrup();
    },
  };
}
