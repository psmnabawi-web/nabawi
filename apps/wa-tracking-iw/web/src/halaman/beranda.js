// Beranda: yang harus dikerjakan sekarang. Gambar utamanya kartu warna, satu kartu untuk setiap toko.
import { $, $$, angka, durasi, esc, ikon, kelasToko, kapan, kapanKalimat, kepala, kosong, lamanya, persen, tglPanjang, titik, ubin } from "../ui.js";
import { awalLive, boleh, cariToko, gantiKonteks, judulKonteks, namaToko, sekarang, sesiKonteks, st, tanggalIni, tokoKonteks } from "../state.js";
import { lamaMenunggu, menungguBalasan, perluDitandai, rekap, rekapHarian, samarkanNomor } from "../../../shared/engine.mjs";
import { kilas } from "../grafik.js";
import { rataResponHari } from "../rata-respon.js";
import { STATUS_PERANGKAT } from "../../../shared/defaults.mjs";
import { bukaRincian, suhuHtml } from "../rincian.js";
import { bukaLeads } from "./leads.js";
import { klikKenali, tombolKenali } from "../tandai.js";
import { kabarLaporan } from "../kabar-laporan.js";

const BANYAK = 7;

export const sapa = () => {
  const j = new Date(sekarang() + 7 * 3600e3).getUTCHours();
  return j < 11 ? "Selamat pagi" : j < 15 ? "Selamat siang" : j < 18 ? "Selamat sore" : "Selamat malam";
};
const statusWa = (kode) => st.perangkat[kode]?.status || "belum";
export const putus = (kode) => statusWa(kode) !== "tersambung";
const belumTaut = (t) => statusWa(t.kode) === "belum";
const sebut = (daftar) => (daftar.length > 4 ? `${daftar.length} toko` : daftar.map((t) => t.pendek || t.nama).join(", "));
const lewat = (s, now) => lamaMenunggu(s, now, cariToko(s.toko), st.setelan) > (st.setelan.slaMenit || 5) * 60;

// Nama toko hanya ditulis bila yang tampil lebih dari satu toko.
const siapa = (s, banyak) => `<span class="b1">${banyak ? titik(cariToko(s.toko)) : ""}<b>${esc(s.nama || "Tanpa nama")}</b>${banyak ? `<span>${esc(namaToko(s.toko))}</span>` : ""}</span>`;
function barisTunggu(s, now, banyak) {
  return `<button class="baris" data-id="${esc(s.id)}" data-kunci="t-${esc(s.id)}">${siapa(s, banyak)}
    <span class="b2">${s.jenis === "cek" ? "Perlu dicek, customer atau internal. " : ""}${esc(s.teksAkhir)}</span><span class="b3"><span class="lama ${lewat(s, now) ? "lewat" : ""}">${lamanya(now - s.menungguSejak)}</span><span class="redup-teks">sejak ${kapanKalimat(s.menungguSejak, now)}</span></span></button>`;
}
function barisTandai(s, now, banyak) {
  return `<button class="baris" data-id="${esc(s.id)}" data-kunci="d-${esc(s.id)}">${siapa(s, banyak)}
    <span class="b2">${s.indikasi ? "Sepertinya closing. " : ""}${esc(s.teksAkhir)}</span><span class="b3">${suhuHtml(s)}<span class="redup-teks" style="display:block">${kapan(s.akhir, now)}</span></span></button>`;
}
/** Satu baris untuk satu nomor, supaya cukup sekali memilih. */
function barisCek(s, banyak) {
  return `<div class="baris-cek"><button class="tautan-baris" data-id="${esc(s.id)}" data-kunci="c-${esc(s.id)}">${banyak ? titik(cariToko(s.toko)) : ""}<span><b>${esc(s.nama || "Tanpa nama")}</b><small>${esc(samarkanNomor(s.nomor))}${banyak ? `, ${esc(namaToko(s.toko))}` : ""}. ${esc(s.sebabJenis)}</small></span></button>${tombolKenali(s.id)}</div>`;
}
/** Semua chat hari ini masuk tepat satu kelompok, jadi angkanya bisa dicocokkan. */
const pecahan = (r) =>
  [[r.leads, "leads"], [r.sapa, "belum bertanya"], [r.followUp, "follow up toko"], [r.bukan, "bukan calon pembeli"], [r.cek, "perlu dicek"], [r.internal, "internal"]]
    .filter(([n]) => n)
    .map(([n, nama]) => `<b>${angka(n)}</b> ${nama}`)
    .join(", ");

export const beranda = {
  judul: "Beranda",
  buka(el) {
    function gambar() {
      const now = sekarang();
      const daftar = tokoKonteks();
      const semua = sesiKonteks();
      const hari = tanggalIni();
      const sesiHari = semua.filter((s) => s.tanggal === hari);
      const r = rekap(sesiHari, st.setelan, now);
      const tunggu = semua.filter((s) => menungguBalasan(s, now)).sort((a, b) => a.menungguSejak - b.menungguSejak);
      const tandai = semua.filter((s) => perluDitandai(s, st.setelan, now)).sort((a, b) => Number(!!b.indikasi) - Number(!!a.indikasi) || b.akhir - a.akhir);
      const cek = boleh("kenali") ? [...new Map(semua.filter((s) => s.jenis === "cek").sort((a, b) => a.akhir - b.akhir).map((s) => [s.nomor, s])).values()].reverse() : [];
      const mati = daftar.filter((t) => putus(t.kode));
      const fokus = document.activeElement?.dataset?.kunci;

      // Aplikasi yang baru dipasang: belum ada WhatsApp yang ditautkan dan belum ada chat sama sekali.
      const awal = st.sesiSiap && !semua.length && daftar.length > 0 && daftar.every(belumTaut);
      const judul = !st.sesiSiap ? "Memuat chat..." : awal ? "Belum ada chat yang tercatat" : tunggu.length ? `${tunggu.length} chat menunggu balasan` : "Semua chat sudah dibalas";
      const lama = tunggu[0];
      const ket = !st.sesiSiap ? "" : awal ? `${sapa()}, ${esc(st.user.nama.split(" ")[0])}. Chat mulai tercatat setelah WhatsApp toko ditautkan.` : lama ? `Paling lama ${lamanya(now - lama.menungguSejak)}${daftar.length > 1 ? ` di ${namaToko(lama.toko)}` : ""}: ${esc(lama.nama || "Tanpa nama")}.` : `${sapa()}, ${esc(st.user.nama.split(" ")[0])}. Lanjutkan dengan menandai hasil chat di bawah.`;

      // Kepala halaman: yang harus dikerjakan sekarang, lalu lima angka hari ini. Garis kecilnya tujuh hari terakhir.
      const sla = st.setelan.slaMenit || 5;
      const targetSla = st.setelan.targetSla;
      const tujuh = st.sesiSiap && !awal ? rekapHarian(semua, awalLive(), hari, st.setelan, now) : [];
      const capai = (v, target) => (v === null || v === undefined ? "" : `<b>${v >= target ? "Tercapai" : "Di bawah target"}</b> · `);
      // Rata-rata waktu respon hari ini, sama dengan hitungan laporan grup: chat yang belum dibalas ikut dihitung sampai sekarang.
      const rata = st.sesiSiap && !awal ? rataResponHari(semua, hari, cariToko, st.setelan, now) : { rata: null, n: 0, belum: 0 };
      const ketRata = !rata.n ? "Belum ada chat customer hari ini" : `Dari <b>${angka(rata.n)}</b> chat, ${rata.belum ? `<b>${angka(rata.belum)}</b> belum dibalas ikut dihitung` : "semua sudah dibalas"}`;
      const kartuAngka =
        st.sesiSiap && !awal
          ? `<dl class="kepala-angka lima">${[
              ubin({ nama: "Leads hari ini", nilai: angka(r.leads), ket: `Dari <b>${angka(r.semua)}</b> chat masuk hari ini`, garis: kilas(tujuh.map((h) => h.leads), "Leads 7 hari terakhir") }),
              ubin({ nama: "Respon pertama", nilai: durasi(r.responMedian), status: Number.isFinite(r.responMedian) ? (r.responMedian <= sla * 60 ? "baik" : "bahaya") : "", ket: "Median, dihitung di jam buka", garis: kilas(tujuh.map((h) => h.responMedian), "Respon pertama 7 hari terakhir") }),
              ubin({ nama: "Rata-rata respon", nilai: durasi(rata.rata), status: rata.n ? (rata.rata <= sla * 60 ? "baik" : "bahaya") : "", ket: ketRata, garis: kilas(tujuh.map((h) => rataResponHari(semua, h.tanggal, cariToko, st.setelan, now).rata), "Rata-rata respon 7 hari terakhir") }),
              ubin({ nama: `Dalam ${sla} menit`, nilai: persen(r.slaPersen), status: r.slaPersen === null ? "" : r.slaPersen >= targetSla ? "baik" : "bahaya", ket: `${capai(r.slaPersen, targetSla)}target ${persen(targetSla)}`, garis: kilas(tujuh.map((h) => h.slaPersen), "Dibalas dalam target 7 hari terakhir") }),
              ubin({ nama: "Closing hari ini", nilai: angka(r.closing), ket: `<b>${angka(r.belum)}</b> leads belum ditandai`, garis: kilas(tujuh.map((h) => h.closing), "Closing 7 hari terakhir") }),
            ].join("")}</dl><div class="kepala-kaki"><span>Garis di tiap kartu: 7 hari terakhir</span></div>`
          : "";
      const kepalaHalaman = kepala("Beranda", ket, "", { alis: `${esc(tglPanjang(hari))} · ${esc(judulKonteks())}`, judulHtml: esc(judul), bawah: kartuAngka, panduan: false });
      const kartuToko =
        daftar.length === 1
          ? ""
          : `<div class="judul-bagian"><h2>Per toko</h2><p>Pilih kartu untuk membuka satu toko</p></div>
             <div class="warna-warni ${daftar.length <= 4 ? "sedikit" : ""}">${daftar.map((t) => {
               const n = tunggu.filter((s) => s.toko === t.kode).length;
               const x = rekap(sesiHari.filter((s) => s.toko === t.kode), st.setelan, now);
               const p = st.perangkat[t.kode];
               const kosongan = belumTaut(t) && !semua.some((s) => s.toko === t.kode);
               return `<button class="chip ${kelasToko(t)} ${n ? "menunggu" : kosongan ? "sepi" : ""}" data-toko="${esc(t.kode)}" data-kunci="k-${esc(t.kode)}" aria-label="Buka ${esc(t.nama)}, ${n} chat menunggu">
                 <span class="chip-atas">${titik(t)}<b>${esc(t.pendek || t.nama)}</b>${putus(t.kode) ? `<span class="chip-putus">${ikon("putus", 12, 2.4)}${belumTaut(t) ? "Belum ditautkan" : "WA putus"}</span>` : ""}</span>
                 <span class="chip-nilai"><strong>${n}</strong><small>${n ? "menunggu balasan" : kosongan ? "chat masuk" : "terbalas semua"}</small></span>
                 <span class="chip-label">${p || x.semua ? `<b>${angka(x.leads)}</b> leads hari ini<br>${x.slaPersen === null ? "belum ada yang dibalas" : `<b>${persen(x.slaPersen)}</b> dalam ${sla} menit`}` : "Belum ada data hari ini<br>&nbsp;"}</span></button>`;
             }).join("")}</div>`;

      const terputus = mati.filter((t) => !belumTaut(t));
      const belum = mati.filter(belumTaut);
      const kabarWa = [
        terputus.length && `WhatsApp ${sebut(terputus)} ${terputus.length > 1 ? "tidak tersambung" : STATUS_PERANGKAT[statusWa(terputus[0].kode)].toLowerCase()}.`,
        belum.length && (daftar.length === 1 ? "WhatsApp toko ini belum ditautkan." : `${sebut(belum)} belum menautkan WhatsApp.`),
      ].filter(Boolean).join(" ");
      const peringatan = kabarWa
        ? `<div class="peringatan">${ikon("peringatan", 22)}<p><b>${esc(kabarWa)}</b> Chat baru belum tercatat sampai tersambung.</p><a class="btn btn-garis btn-kecil" href="#whatsapp">${boleh("tautkan") ? (terputus.length ? "Sambungkan" : "Tautkan") : "Lihat"}</a></div>`
        : "";
      const angkaHari = kartuAngka
        ? `<dl class="angka-angka tiga"><div><dt>Belum dibalas hari ini</dt><dd>${angka(r.tidakDibalas)}</dd><small>Dari ${angka(r.chat)} chat customer</small></div><div><dt>Hot hari ini</dt><dd>${angka(r.hot)}</dd><small>Sudah bicara pesan atau bayar</small></div><div><dt>Follow up dari toko</dt><dd>${angka(r.followUp)}</dd><small>${angka(r.followUpDibalas)} dibalas customer</small></div></dl>`
        : "";

      el.innerHTML = `${kepalaHalaman}${kartuToko}${peringatan}${kabarLaporan(now)}
        <div class="kolom-2">
          <section class="kartu"><header class="kartu-kepala"><div><h2>Menunggu balasan</h2><p>Balas dari yang paling lama</p></div>${tunggu.length > BANYAK ? `<button class="btn btn-garis btn-kecil" data-semua="menunggu">Lihat ${tunggu.length}</button>` : ""}</header>
            ${tunggu.length ? `<div class="daftar">${tunggu.slice(0, BANYAK).map((s) => barisTunggu(s, now, daftar.length > 1)).join("")}</div>` : kosong("Tidak ada yang menunggu", "Chat baru muncul di sini begitu masuk.")}</section>
          <section class="kartu"><header class="kartu-kepala"><div><h2>Perlu ditandai</h2><p>Jadi beli atau tidak? Pilih satu, selesai</p></div>${tandai.length > BANYAK ? `<button class="btn btn-garis btn-kecil" data-semua="tandai">Lihat ${tandai.length}</button>` : ""}</header>
            ${tandai.length ? `<div class="daftar">${tandai.slice(0, BANYAK).map((s) => barisTandai(s, now, daftar.length > 1)).join("")}</div>` : kosong("Semua sudah ditandai", "Chat yang diam lebih dari 2 jam akan muncul di sini.".replace("2 jam", `${st.setelan.tandaiSetelahJam} jam`))}</section>
        </div>
        ${cek.length ? `<section class="kartu" id="b-cek"><header class="kartu-kepala"><div><h2>Customer atau internal?</h2><p>${cek.length} nomor belum dihitung leads sampai dipastikan. Cukup sekali, berlaku di semua toko</p></div>${cek.length > BANYAK ? `<button class="btn btn-garis btn-kecil" data-semua-cek>Lihat ${cek.length}</button>` : ""}</header>
          <div class="daftar">${cek.slice(0, BANYAK).map((s) => barisCek(s, daftar.length > 1)).join("")}</div></section>` : ""}
        ${angkaHari}
        ${r.semua ? `<p class="kecil redup-teks pecahan">${angka(r.semua)} chat hari ini: ${pecahan(r)}. Yang dihitung leads hanya customer yang bertanya.</p>` : ""}`;

      $$("[data-toko]", el).forEach((b) => (b.onclick = () => { gantiKonteks(b.dataset.toko); scrollTo({ top: 0 }); }));
      $$("[data-id]", el).forEach((b) => (b.onclick = () => bukaRincian(st.sesi.find((s) => s.id === b.dataset.id))));
      $$("[data-semua]", el).forEach((b) => (b.onclick = () => bukaLeads({ status: b.dataset.semua, periode: "7" })));
      const semuaCek = $("[data-semua-cek]", el);
      if (semuaCek) semuaCek.onclick = () => bukaLeads({ jenis: "cek", periode: "7" });
      if (fokus) $(`[data-kunci="${CSS.escape(fokus)}"]`, el)?.focus({ preventScroll: true });
    }
    el.addEventListener("click", (e) => klikKenali(e, (id) => st.sesi.find((s) => s.id === id)));
    gambar();
    return { perbarui: gambar };
  },
};
