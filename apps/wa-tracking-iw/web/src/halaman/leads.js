// Leads & Chat: semua sesi chat, dipisah menjadi Customer, Perlu dicek, dan Internal. Satu baris = satu percakapan.
import { $, $$, angka, esc, ikon, jamTitik, kepala, kosong, persen, rupiah, sibuk, tglPendek, titik, toast, tunda } from "../ui.js";
import { boleh, cariToko, judulKonteks, namaToko, sekarang, st, tokoKonteks } from "../state.js";
import { belumBertanya, dalamSla, kruSesi, leadSah, menungguBalasan, normalTeks, perluDitandai, rekap, rekapInternal, samarkanNomor, suhuSesi, tandaSesi, tidakDibalas } from "../../../shared/engine.mjs";
import { BAGIAN, HASIL, JENIS, SUHU } from "../../../shared/defaults.mjs";
import { bukaRincian, hasilHtml, responHtml, suhuHtml, tandaHtml } from "../rincian.js";
import { pasangPeriode, pilihanPeriode, rentang, teksRentang } from "../periode.js";
import { muatSesi, pencatatMuat, segarkan } from "../muat.js";
import { klikKenali, tombolKenali } from "../tandai.js";

const SEKALI = 50;
const saringan = { periode: "7", dari: "", sampai: "", jenis: "customer", bagian: "", status: "", suhu: "", hasil: "", asal: "", waktu: "", cari: "", lain: false };
/** Dipakai Beranda, lonceng, dan Dashboard untuk membuka Leads dengan saringan tertentu. */
export function bukaLeads(isi = {}) {
  Object.assign(saringan, { jenis: "customer", bagian: "", status: "", suhu: "", hasil: "", asal: "", waktu: "", cari: "" }, isi);
  if (location.hash === "#leads") dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = "leads";
}

const STATUS = [
  ["", "Semua"],
  ["leads", "Leads"],
  ["menunggu", "Menunggu balasan"],
  ["tidak", "Tidak dibalas"],
  ["lambat", "Balas lambat"],
  ["tandai", "Perlu ditandai"],
  ["indikasi", "Sepertinya closing"],
  ["ajak", "Tanpa ajakan beli"],
  ["sapa", "Belum bertanya"],
];
/** Saringan suhu, hasil, asal, dan waktu. Hanya untuk chat customer. */
function lolos(s) {
  if (saringan.suhu && suhuSesi(s) !== saringan.suhu) return false;
  if (saringan.hasil && (saringan.hasil === "belum" ? s.hasil || !leadSah(s) : s.hasil !== saringan.hasil)) return false;
  if (saringan.asal && (saringan.asal === "customer") !== !!s.awalMasuk) return false;
  return !saringan.waktu || s.waktu === saringan.waktu;
}
function cocok(s, status, now) {
  // Yang perlu dicek tetap ikut di Menunggu balasan, karena bisa saja customer.
  if (s.jenis !== "customer" && (status !== "menunggu" || !lolos(s))) return false;
  if (status === "leads") return leadSah(s);
  if (status === "sapa") return belumBertanya(s);
  if (status === "menunggu") return menungguBalasan(s, now);
  if (status === "tidak") return tidakDibalas(s);
  if (status === "lambat") return dalamSla(s, st.setelan) === false;
  if (status === "tandai") return perluDitandai(s, st.setelan, now);
  if (status === "indikasi") return leadSah(s) && !!s.indikasi && !s.hasil;
  if (status === "ajak") return tandaSesi(s, st.setelan, now, cariToko(s.toko)).includes("ajak");
  return true;
}

export const leads = {
  judul: "Leads & Chat",
  buka(el) {
    let semua = [];
    let tampil = SEKALI;
    let giliran = 0;
    let siap = false;
    const pemuatan = pencatatMuat();

    const pilihan = (nama, nilai, isi) => `<select class="inp" name="${nama}" aria-label="${esc(isi[0][1])}">${isi.map(([k, n]) => `<option value="${esc(k)}" ${nilai === k ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
    el.innerHTML = `${kepala("Leads & Chat", `<span class="hanya-lebar">Satu baris = satu percakapan. Hanya customer yang bertanya yang dihitung leads.</span>`, `<button class="btn btn-garis" data-excel>${ikon("unduh", 18)}Unduh Excel</button>`)}
      <section class="kartu"><div class="pilihan rapat segmen" role="radiogroup" aria-label="Siapa yang chat">${Object.entries(JENIS).map(([k, n]) => `<label><input type="radio" name="jenis" value="${k}" ${saringan.jenis === k ? "checked" : ""}><span>${esc(n)} <b data-jumlah="${k}"></b></span></label>`).join("")}</div>
      <div class="saring" id="l-saring">
        ${pilihanPeriode(saringan)}
        <label class="cari">${ikon("cari", 18)}<input class="inp" type="search" name="cari" placeholder="Cari nama, nomor, kru, isi chat" aria-label="Cari chat" value="${esc(saringan.cari)}" autocomplete="off"></label>
        <button class="btn btn-garis" data-lain aria-expanded="${saringan.lain}">${ikon("saring", 18)}Saringan lain<span class="lencana" hidden></span></button>
      </div>
      <div class="saring saring-lain" id="l-lain" ${saringan.lain ? "" : "hidden"}>
        ${pilihan("suhu", saringan.suhu, [["", "Semua suhu"], ...Object.entries(SUHU)])}
        ${pilihan("hasil", saringan.hasil, [["", "Semua hasil"], ["belum", "Belum ditandai"], ["closing", HASIL.closing], ["tidak", HASIL.tidak], ["bukan", HASIL.bukan]])}
        ${pilihan("asal", saringan.asal, [["", "Dimulai siapa saja"], ["customer", "Dimulai customer"], ["toko", "Dimulai toko (follow up)"]])}
        ${pilihan("waktu", saringan.waktu, [["", "Semua waktu"], ...st.setelan.waktu.map((w) => [w.kode, w.nama]), ["luar", "Luar jam buka"]])}
        <button class="btn btn-teks" data-kosongkan>Kosongkan saringan</button>
      </div>
      <div class="tab" role="tablist" aria-label="Status chat" id="l-status"></div>
      <p class="ringkas" id="l-ringkas" aria-live="polite"></p>
      <div id="l-tabel">${kosong("Memuat chat...")}</div></section>`;

    const hitungLain = () => {
      const n = ["suhu", "hasil", "asal", "waktu"].filter((k) => saringan[k]).length;
      const l = $("[data-lain] .lencana", el);
      l.hidden = !n;
      l.textContent = n;
    };
    function dasar() {
      const kode = new Set(tokoKonteks().map((t) => t.kode));
      const cari = normalTeks(saringan.cari);
      return semua.filter((s) => {
        if (!kode.has(s.toko)) return false;
        if (cari && !normalTeks(`${s.nama} ${boleh("nomorPenuh") ? s.nomor : String(s.nomor).slice(-4)} ${kruSesi(s)} ${s.teksAkhir} ${s.catatan} ${namaToko(s.toko)} ${s.bagian ? BAGIAN[s.bagian] : ""}`).includes(cari)) return false;
        return s.jenis !== "customer" || lolos(s);
      });
    }
    function terpilih() {
      const now = sekarang();
      const { jenis, bagian, status } = saringan;
      return dasar()
        .filter((s) => (jenis === "customer" ? cocok(s, status, now) : s.jenis === jenis && (jenis !== "internal" || !bagian || s.bagian === bagian)))
        .sort(jenis === "customer" && status === "menunggu" ? (a, b) => a.menungguSejak - b.menungguSejak : (a, b) => b.mulai - a.mulai);
    }

    const bisa = boleh("kenali");
    const siapaKolom = (s, banyakToko) => `<td class="penuh"><button class="tautan-baris" data-id="${esc(s.id)}">${banyakToko ? titik(cariToko(s.toko)) : ""}<b>${esc(s.nama || "Tanpa nama")}</b></button>
      <span class="kecil redup-teks bawah-nama jaga">${esc(samarkanNomor(s.nomor))}${banyakToko ? `, ${esc(namaToko(s.toko))}` : ""}${s.jenis === "customer" && s.kontakBaru ? ", nomor baru" : ""}</span></td>`;
    const masukKolom = (s) => `<td class="jaga" data-l="Masuk">${esc(tglPendek(s.tanggal))}, ${jamTitik(s.mulai)}</td>`;
    // Setiap bagian punya kolom sendiri: customer = pelayanan dan hasil, perlu dicek dan internal = dasar pemisahannya.
    const KOLOM = {
      customer: [["Customer", "Chat terakhir", "Masuk", "Respon pertama", "Suhu", "Hasil"], (s, banyak) => {
        const tanda = tandaHtml(s, s.awalMasuk ? ["lambat"] : ["lambat", "salam"]);
        return `${siapaKolom(s, banyak)}<td class="penuh"><span class="teks-chat">${esc(s.teksAkhir)}</span>${tanda ? `<span class="deret">${tanda}</span>` : ""}</td>${masukKolom(s)}
          <td data-l="Respon pertama">${responHtml(s)}</td><td data-l="Suhu">${suhuHtml(s)}</td><td data-l="Hasil">${hasilHtml(s)}</td>`;
      }],
      cek: [["Kontak", "Chat terakhir", "Masuk", "Kenapa perlu dicek", ""], (s, banyak) =>
        `${siapaKolom(s, banyak)}<td class="penuh"><span class="teks-chat pendek">${esc(s.teksAkhir)}</span></td>${masukKolom(s)}<td class="penuh" data-l="Kenapa perlu dicek">${esc(s.sebabJenis)}</td><td class="penuh">${bisa ? `<div class="aksi-baris">${tombolKenali(s.id)}</div>` : ""}</td>`],
      internal: [["Kontak", "Chat terakhir", "Masuk", "Bagian", "Dasar", ""], (s, banyak) =>
        `${siapaKolom(s, banyak)}<td class="penuh"><span class="teks-chat pendek">${esc(s.teksAkhir)}</span></td>${masukKolom(s)}<td data-l="Bagian">${esc(BAGIAN[s.bagian] || BAGIAN.lain)}</td><td class="penuh" data-l="Dasar">${esc(s.sebabJenis)}</td>
          <td class="penuh">${bisa ? `<div class="aksi-baris"><button class="btn btn-garis btn-kecil" data-kenali="customer" data-untuk="${esc(s.id)}">Ini customer</button></div>` : ""}</td>`],
    };
    function gambar() {
      hitungLain();
      const { jenis } = saringan;
      const customer = jenis === "customer";
      $("[data-lain]", el).hidden = !customer;
      $("#l-lain", el).hidden = !customer || !saringan.lain;
      if (!siap) return;
      const now = sekarang();
      const isi = dasar();
      const per = { customer: isi.filter((s) => s.jenis === "customer"), cek: isi.filter((s) => s.jenis === "cek"), internal: isi.filter((s) => s.jenis === "internal") };
      $$("[data-jumlah]", el).forEach((b) => (b.textContent = angka(per[b.dataset.jumlah].length)));
      const fokus = document.activeElement?.closest?.("#l-tabel [data-id]")?.dataset.id;
      const geser = $("#l-status", el).scrollLeft;
      const tab = (k, n, jumlah, aktif) => `<button role="tab" aria-selected="${aktif}" data-status="${k}">${esc(n)} <b>${angka(jumlah)}</b></button>`;
      const bagian = customer ? [] : rekapInternal(per.internal);
      $("#l-status", el).hidden = jenis === "cek" || (jenis === "internal" && bagian.length < 2);
      $("#l-status", el).innerHTML = customer
        ? STATUS.map(([k, n]) => tab(k, n, k ? isi.filter((s) => cocok(s, k, now)).length : per.customer.length, saringan.status === k)).join("")
        : [tab("", "Semua", per.internal.length, !saringan.bagian), ...bagian.map((b) => tab(b.bagian, BAGIAN[b.bagian], b.n, saringan.bagian === b.bagian))].join("");
      $("#l-status", el).scrollLeft = geser;
      const daftar = terpilih();
      const r = rekap(daftar, st.setelan, now);
      const nomor = new Set(daftar.map((s) => s.nomor)).size;
      const di = `di ${esc(judulKonteks())}, ${esc(teksRentang(rentang(saringan)))}`;
      $("#l-ringkas", el).innerHTML = !daftar.length
        ? ""
        : customer
          ? `<b>${angka(daftar.length)}</b> chat ${di}. <b>${angka(r.leads)}</b> leads, <b>${angka(r.closing)}</b> closing${r.leads ? ` (${persen(r.konversi)})` : ""}${r.nilai ? `, ${rupiah(r.nilai)}` : ""}.`
          : jenis === "cek"
            ? `<b>${angka(daftar.length)}</b> chat dari <b>${angka(nomor)}</b> nomor ${di}. Belum dihitung leads. ${bisa ? "Pilih Customer atau Internal cukup sekali, berlaku untuk nomor itu di semua toko." : "Kepala Toko yang memastikan customer atau internal."}`
            : `<b>${angka(daftar.length)}</b> chat dari <b>${angka(nomor)}</b> nomor ${di}. Tidak dihitung leads, respon, dan konversi.`;
      const banyakToko = tokoKonteks().length > 1;
      const [kepalaKolom, barisKolom] = KOLOM[jenis];
      const kosongan = !semua.length
        ? ["Belum ada chat di periode ini", "Chat muncul di sini setelah WhatsApp toko tersambung."]
        : customer || saringan.cari
          ? ["Tidak ada chat yang cocok", "Ganti status, periode, atau kosongkan saringan."]
          : jenis === "cek"
            ? ["Tidak ada yang perlu dicek", "Semua nomor di periode ini sudah jelas, customer atau internal."]
            : ["Belum ada chat internal di periode ini", "Chat dari toko IW lain, kru, SCM, gudang, dan supplier masuk ke sini."];
      $("#l-tabel", el).innerHTML = daftar.length
        ? `<div class="gulung"><table class="tbl susun"><thead><tr>${kepalaKolom.map((k) => `<th>${esc(k)}</th>`).join("")}</tr></thead><tbody>${daftar.slice(0, tampil).map((s) => `<tr data-buka="${esc(s.id)}">${barisKolom(s, banyakToko)}</tr>`).join("")}</tbody></table></div>${daftar.length > tampil ? `<div class="lagi"><button class="btn btn-garis" data-lagi>Tampilkan ${Math.min(SEKALI, daftar.length - tampil)} lagi dari ${angka(daftar.length - tampil)}</button></div>` : ""}`
        : kosong(...kosongan);
      if (fokus) $(`#l-tabel [data-id="${CSS.escape(fokus)}"]`, el)?.focus({ preventScroll: true });
    }
    async function muat(tampilkan = true) {
      const g = ++giliran;
      if (tampilkan && !siap) $("#l-tabel", el).innerHTML = kosong("Memuat chat...");
      try {
        const hasil = await pemuatan.catat(muatSesi(rentang(saringan)));
        if (g !== giliran) return;
        semua = hasil;
        siap = true;
        gambar();
      } catch (e) {
        if (g !== giliran) return;
        $("#l-tabel", el).innerHTML = kosong("Chat gagal dimuat", e.message, `<button class="btn btn-garis" data-ulangi>${ikon("ulang", 18)}Coba lagi</button>`);
      }
    }

    pasangPeriode($("#l-saring", el), saringan, () => { tampil = SEKALI; siap = false; muat(); });
    $$('[name="jenis"]', el).forEach((x) => (x.onchange = () => { saringan.jenis = x.value; saringan.bagian = ""; tampil = SEKALI; $("#l-status", el).scrollLeft = 0; gambar(); }));
    $('[name="cari"]', el).oninput = tunda((e) => { saringan.cari = e.target.value; tampil = SEKALI; gambar(); }, 200);
    $$("#l-lain select", el).forEach((x) => (x.onchange = () => { saringan[x.name] = x.value; tampil = SEKALI; gambar(); }));
    el.onclick = async (e) => {
      if (klikKenali(e, (id) => semua.find((x) => x.id === id))) return;
      const b = e.target.closest("button");
      const baris = e.target.closest("[data-buka]");
      if (b?.dataset.status !== undefined) { saringan[saringan.jenis === "internal" ? "bagian" : "status"] = b.dataset.status; tampil = SEKALI; return gambar(); }
      if (b && "lain" in b.dataset) {
        saringan.lain = !saringan.lain;
        $("#l-lain", el).hidden = !saringan.lain;
        return b.setAttribute("aria-expanded", String(saringan.lain));
      }
      if (b && "kosongkan" in b.dataset) {
        Object.assign(saringan, { suhu: "", hasil: "", asal: "", waktu: "", cari: "", status: "" });
        $$("#l-lain select", el).forEach((x) => (x.value = ""));
        $('[name="cari"]', el).value = "";
        return gambar();
      }
      if (b && "lagi" in b.dataset) { tampil += SEKALI; return gambar(); }
      if (b && "ulangi" in b.dataset) return muat();
      if (b && "excel" in b.dataset) return unduh(b);
      if (baris) {
        const s = semua.find((x) => x.id === baris.dataset.buka);
        if (s) bukaRincian(s, { saatUbah: (baru) => { segarkan(baru); const i = semua.findIndex((x) => x.id === baru.id); if (i >= 0) semua[i] = { ...semua[i], ...baru }; gambar(); } });
      }
    };
    async function unduh(b) {
      await sibuk(b, "Menyiapkan", async () => {
        try {
          await pemuatan.selesai();
          const daftar = terpilih();
          if (!daftar.length) return toast("Tidak ada chat untuk diunduh.", "awas");
          const status = saringan.jenis === "customer" ? STATUS.find((x) => x[0] === saringan.status)[1] : `${JENIS[saringan.jenis]}${saringan.bagian ? `, ${BAGIAN[saringan.bagian]}` : ""}`;
          const { excelLeads } = await import("../excel.js");
          await excelLeads(daftar, { ...rentang(saringan), cakupan: judulKonteks(), status });
          toast("File Excel siap.", "ok");
        } catch (x) {
          toast(`Gagal membuat Excel: ${x.message}`, "galat");
        }
      });
    }
    muat();
    return {
      perbarui(apa) {
        if (apa === "konteks") { tampil = SEKALI; return gambar(); }
        if (apa === "sesi" || apa === "dasar") return muat(false);
        if (apa === "waktu" && saringan.status === "menunggu") gambar();
      },
    };
  },
};
