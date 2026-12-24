// Catatan Aktivitas: siapa melakukan apa dan kapan. Tidak bisa diubah atau dihapus dari aplikasi.
import { $, angka, esc, ikon, jamTitik, kepala, kosong, sibuk, tgl, titik, toast, tunda } from "../ui.js";
import { cariToko, namaToko, st, tokoKonteks } from "../state.js";
import { wib } from "../../../shared/engine.mjs";
import { PERAN } from "../../../shared/defaults.mjs";
import { pencatatMuat } from "../muat.js";
import { pasangPeriode, pilihanPeriode, rentang } from "../periode.js";

const saringan = { periode: "7", dari: "", sampai: "", cari: "" };

export const audit = {
  judul: "Catatan Aktivitas",
  buka(el) {
    let semua = [];
    let siap = false;
    let tampil = 50;
    let giliran = 0;
    const pemuatan = pencatatMuat();
    el.innerHTML = `${kepala("Catatan Aktivitas", "Siapa melakukan apa dan kapan. Catatan ini tidak bisa diubah atau dihapus dari aplikasi.", `<button class="btn btn-garis" data-excel>${ikon("unduh", 18)}Unduh Excel</button>`)}
      <section class="kartu"><div class="saring" id="a-saring">${pilihanPeriode(saringan, ["hari", "kemarin", "7", "30", "bulan", "pilih"])}<label class="cari">${ikon("cari", 18)}<input class="inp" type="search" name="cari" placeholder="Cari nama, aksi, atau isi" aria-label="Cari catatan" value="${esc(saringan.cari)}" autocomplete="off"></label></div>
      <div id="a-isi" style="margin-top:12px">${kosong("Memuat catatan...")}</div></section>`;
    const terpilih = () => {
      const c = saringan.cari.trim().toLowerCase();
      return semua.filter((a) => !c || `${a.nama} ${a.aksi} ${a.ringkas} ${a.toko ? namaToko(a.toko) : ""}`.toLowerCase().includes(c));
    };
    function gambar() {
      if (!siap) return;
      const isi = terpilih();
      $("#a-isi", el).innerHTML = isi.length
        ? `<div class="gulung"><table class="tbl susun"><thead><tr><th>Waktu</th><th>Siapa</th><th>Aksi</th><th>Toko</th><th>Isi</th></tr></thead><tbody>${isi
            .slice(0, tampil)
            .map((a) => `<tr><td class="jaga" data-l="Waktu">${esc(tgl(wib(a.at).tanggal))}, ${jamTitik(a.at)}</td><td data-l="Siapa"><b>${esc(a.nama)}</b> <span class="kecil redup-teks">${esc(PERAN[a.peran] || a.peran || "")}</span></td><td data-l="Aksi">${esc(a.aksi)}</td><td data-l="Toko">${a.toko ? `<span class="nama-toko">${titik(cariToko(a.toko))}${esc(namaToko(a.toko))}</span>` : "-"}</td><td class="penuh">${esc(a.ringkas)}</td></tr>`)
            .join("")}</tbody></table></div>${isi.length > tampil ? `<div class="lagi"><button class="btn btn-garis" data-lagi>Tampilkan 50 lagi dari ${angka(isi.length - tampil)}</button></div>` : ""}`
        : kosong(semua.length ? "Tidak ada catatan yang cocok" : "Belum ada catatan di periode ini");
    }
    async function muat() {
      const g = ++giliran;
      try {
        // Konteks "Semua toko" ikut memuat catatan umum (pengaturan, pengguna) untuk yang melihat semua toko.
        const hasil = await pemuatan.catat(st.data.ambilAudit({ ...rentang(saringan), toko: st.konteks === "ALL" ? null : tokoKonteks().map((t) => t.kode) }));
        if (g !== giliran) return;
        semua = hasil;
        siap = true;
        gambar();
      } catch (e) {
        if (g === giliran) $("#a-isi", el).innerHTML = kosong("Catatan gagal dimuat", e.message, `<button class="btn btn-garis" data-ulangi>${ikon("ulang", 18)}Coba lagi</button>`);
      }
    }
    pasangPeriode($("#a-saring", el), saringan, () => { tampil = 50; muat(); });
    $('[name="cari"]', el).oninput = tunda((e) => { saringan.cari = e.target.value; tampil = 50; gambar(); }, 200);
    el.onclick = async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if ("lagi" in b.dataset) { tampil += 50; gambar(); }
      if ("ulangi" in b.dataset) muat();
      if ("excel" in b.dataset)
        await sibuk(b, "Menyiapkan", async () => {
          try {
            await pemuatan.selesai();
            const isi = terpilih();
            if (!isi.length) return toast("Tidak ada catatan untuk diunduh.", "awas");
            const { excelAudit } = await import("../excel.js");
            await excelAudit(isi, rentang(saringan));
            toast("File Excel siap.", "ok");
          } catch (x) {
            toast(`Gagal membuat Excel: ${x.message}`, "galat");
          }
        });
    };
    muat();
    return { perbarui: (apa) => apa === "konteks" && muat() };
  },
};
