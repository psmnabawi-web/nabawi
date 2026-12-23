// Leads & Chat: semua sesi chat. Satu baris = satu percakapan. Klik untuk membaca chat dan menandai hasilnya.
import { $, $$, angka, esc, ikon, jamTitik, kepala, kosong, persen, rupiah, sibuk, tglPendek, titik, toast, tunda } from "../ui.js";
import { boleh, cariToko, judulKonteks, namaToko, sekarang, st, tokoKonteks } from "../state.js";
import { dalamSla, kruSesi, leadSah, menungguBalasan, normalTeks, perluDitandai, rekap, samarkanNomor, suhuSesi, tandaSesi, tidakDibalas } from "../../../shared/engine.mjs";
import { HASIL, SUHU } from "../../../shared/defaults.mjs";
import { bukaRincian, hasilHtml, responHtml, suhuHtml, tandaHtml } from "../rincian.js";
import { pasangPeriode, pilihanPeriode, rentang, teksRentang } from "../periode.js";
import { muatSesi, segarkan } from "../muat.js";

const SEKALI = 50;
const saringan = { periode: "7", dari: "", sampai: "", status: "", suhu: "", hasil: "", asal: "", waktu: "", cari: "", lain: false };
/** Dipakai Beranda, lonceng, dan Dashboard untuk membuka Leads dengan saringan tertentu. */
export function bukaLeads(isi = {}) {
  Object.assign(saringan, { status: "", suhu: "", hasil: "", asal: "", waktu: "", cari: "" }, isi);
  if (location.hash === "#leads") dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = "leads";
}

const STATUS = [
  ["", "Semua"],
  ["menunggu", "Menunggu balasan"],
  ["tidak", "Tidak dibalas"],
  ["lambat", "Balas lambat"],
  ["tandai", "Perlu ditandai"],
  ["indikasi", "Sepertinya closing"],
  ["ajak", "Tanpa ajakan beli"],
];
function cocok(s, status, now) {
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

    const pilihan = (nama, nilai, isi) => `<select class="inp" name="${nama}" aria-label="${esc(isi[0][1])}">${isi.map(([k, n]) => `<option value="${esc(k)}" ${nilai === k ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
    el.innerHTML = `${kepala("Leads & Chat", `<span class="hanya-lebar">Satu baris = satu percakapan. Klik untuk membaca chat dan menandai hasilnya.</span>`, `<button class="btn btn-garis" data-excel>${ikon("unduh", 18)}Unduh Excel</button>`)}
      <section class="kartu"><div class="saring" id="l-saring">
        ${pilihanPeriode(saringan)}
        <label class="cari">${ikon("cari", 18)}<input class="inp" type="search" name="cari" placeholder="Cari nama, nomor, kru, isi chat" aria-label="Cari chat" value="${esc(saringan.cari)}" autocomplete="off"></label>
        <button class="btn btn-garis" data-lain aria-expanded="${saringan.lain}">${ikon("saring", 18)}Saringan lain<span class="lencana" hidden></span></button>
      </div>
      <div class="saring saring-lain" id="l-lain" ${saringan.lain ? "" : "hidden"}>
        ${pilihan("suhu", saringan.suhu, [["", "Semua suhu"], ...Object.entries(SUHU)])}
        ${pilihan("hasil", saringan.hasil, [["", "Semua hasil"], ["belum", "Belum ditandai"], ["closing", HASIL.closing], ["tidak", HASIL.tidak], ["bukan", HASIL.bukan]])}
        ${pilihan("asal", saringan.asal, [["", "Dimulai siapa saja"], ["pelanggan", "Dimulai pelanggan (leads)"], ["toko", "Dimulai toko (follow up)"]])}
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
        if (saringan.suhu && suhuSesi(s) !== saringan.suhu) return false;
        if (saringan.hasil && (saringan.hasil === "belum" ? s.hasil || !leadSah(s) : s.hasil !== saringan.hasil)) return false;
        if (saringan.asal && (saringan.asal === "pelanggan") !== !!s.lead) return false;
        if (saringan.waktu && s.waktu !== saringan.waktu) return false;
        if (cari && !normalTeks(`${s.nama} ${boleh("nomorPenuh") ? s.nomor : String(s.nomor).slice(-4)} ${kruSesi(s)} ${s.teksAkhir} ${s.catatan} ${namaToko(s.toko)}`).includes(cari)) return false;
        return true;
      });
    }
    function terpilih() {
      const now = sekarang();
      return dasar()
        .filter((s) => cocok(s, saringan.status, now))
        .sort(saringan.status === "menunggu" ? (a, b) => a.menungguSejak - b.menungguSejak : (a, b) => b.mulai - a.mulai);
    }

    function gambar() {
      hitungLain();
      if (!siap) return;
      const now = sekarang();
      const isi = dasar();
      const fokus = document.activeElement?.closest?.("#l-tabel [data-id]")?.dataset.id;
      const geser = $("#l-status", el).scrollLeft;
      $("#l-status", el).innerHTML = STATUS.map(([k, n]) => `<button role="tab" aria-selected="${saringan.status === k}" data-status="${k}">${n} <b>${angka(k ? isi.filter((s) => cocok(s, k, now)).length : isi.length)}</b></button>`).join("");
      $("#l-status", el).scrollLeft = geser;
      const daftar = terpilih();
      const r = rekap(daftar, st.setelan, now);
      $("#l-ringkas", el).innerHTML = daftar.length
        ? `<b>${angka(daftar.length)}</b> chat di ${esc(judulKonteks())}, ${esc(teksRentang(rentang(saringan)))}. <b>${angka(r.leads)}</b> leads, <b>${angka(r.closing)}</b> closing${r.leads ? ` (${persen(r.konversi)})` : ""}${r.nilai ? `, ${rupiah(r.nilai)}` : ""}.`
        : "";
      const banyakToko = tokoKonteks().length > 1;
      $("#l-tabel", el).innerHTML = daftar.length
        ? `<div class="gulung"><table class="tbl susun"><thead><tr><th>Pelanggan</th><th>Chat terakhir</th><th>Masuk</th><th>Respon pertama</th><th>Suhu</th><th>Hasil</th></tr></thead><tbody>${daftar
            .slice(0, tampil)
            .map((s) => {
              const tanda = tandaHtml(s, s.lead ? ["lambat"] : ["lambat", "salam"]);
              return `<tr data-buka="${esc(s.id)}"><td class="penuh"><button class="tautan-baris" data-id="${esc(s.id)}">${banyakToko ? titik(cariToko(s.toko)) : ""}<b>${esc(s.nama || "Tanpa nama")}</b></button>
                <span class="kecil redup-teks bawah-nama jaga">${esc(samarkanNomor(s.nomor))}${banyakToko ? `, ${esc(namaToko(s.toko))}` : ""}${s.kontakBaru ? ", nomor baru" : ""}</span></td>
              <td class="penuh"><span class="teks-chat">${esc(s.teksAkhir)}</span>${tanda ? `<span class="deret">${tanda}</span>` : ""}</td>
              <td class="jaga" data-l="Masuk">${esc(tglPendek(s.tanggal))}, ${jamTitik(s.mulai)}</td>
              <td data-l="Respon pertama">${responHtml(s)}</td>
              <td data-l="Suhu">${suhuHtml(s)}</td>
              <td data-l="Hasil">${hasilHtml(s)}</td></tr>`;
            })
            .join("")}</tbody></table></div>${daftar.length > tampil ? `<div class="lagi"><button class="btn btn-garis" data-lagi>Tampilkan ${Math.min(SEKALI, daftar.length - tampil)} lagi dari ${angka(daftar.length - tampil)}</button></div>` : ""}`
        : kosong(semua.length ? "Tidak ada chat yang cocok" : "Belum ada chat di periode ini", semua.length ? "Ganti status, periode, atau kosongkan saringan." : "Chat muncul di sini setelah WhatsApp toko tersambung.");
      if (fokus) $(`#l-tabel [data-id="${CSS.escape(fokus)}"]`, el)?.focus({ preventScroll: true });
    }
    async function muat(tampilkan = true) {
      const g = ++giliran;
      if (tampilkan && !siap) $("#l-tabel", el).innerHTML = kosong("Memuat chat...");
      try {
        const hasil = await muatSesi(rentang(saringan));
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
    $('[name="cari"]', el).oninput = tunda((e) => { saringan.cari = e.target.value; tampil = SEKALI; gambar(); }, 200);
    $$("#l-lain select", el).forEach((x) => (x.onchange = () => { saringan[x.name] = x.value; tampil = SEKALI; gambar(); }));
    el.onclick = async (e) => {
      const b = e.target.closest("button");
      const baris = e.target.closest("[data-buka]");
      if (b?.dataset.status !== undefined) { saringan.status = b.dataset.status; tampil = SEKALI; return gambar(); }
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
      const daftar = terpilih();
      if (!daftar.length) return toast("Tidak ada chat untuk diunduh.", "awas");
      await sibuk(b, "Menyiapkan", async () => {
        try {
          const { excelLeads } = await import("../excel.js");
          await excelLeads(daftar, { ...rentang(saringan), cakupan: judulKonteks(), status: STATUS.find((x) => x[0] === saringan.status)[1] });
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
