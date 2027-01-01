// Review Chat: menilai cara kru melayani, mencari poin yang paling lemah, lalu jadi bahan coaching.
import { $, angka, esc, ikon, jamTitik, kepala, kosong, pil, sibuk, tglPendek, titik, toast } from "../ui.js";
import { boleh, cariToko, judulKonteks, namaToko, sekarang, st, tokoKonteks } from "../state.js";
import { kruSesi, leadSah, prioritasReview, rekapPoin, rekapReview, selisihHari } from "../../../shared/engine.mjs";
import { bukaRincian, hasilHtml, suhuHtml, tandaHtml } from "../rincian.js";
import { pasangPeriode, pilihanPeriode, rentang, teksRentang } from "../periode.js";
import { muatSesi, segarkan } from "../muat.js";
import { meter } from "../grafik.js";

const saringan = { periode: "7", dari: "", sampai: "" };
const BANYAK = 8;
const adaReview = (s) => !!s.review && Number.isFinite(s.review.skor);
const kruReview = (s) => kruSesi(s) || "Belum ada nama kru";

export const review = {
  judul: "Review Chat",
  buka(el) {
    const bisa = boleh("review");
    let semua = [];
    let acak = null; // id chat yang terpilih acak
    let siap = false;
    let giliran = 0;
    const SEKALI = innerWidth < 640 ? 6 : 20;
    let tampilSudah = SEKALI;

    el.innerHTML = `${kepala("Review Chat", bisa ? `Nilai cara kru melayani dengan ${st.setelan.review.length} pertanyaan Ya atau Tidak, lalu pakai hasilnya untuk coaching.` : "Hasil penilaian chat di toko Anda. Lihat poin yang perlu diperbaiki.")}
      <div class="saring" id="r-saring">${pilihanPeriode(saringan, undefined, { segmen: true })}</div><div class="isi-halaman" id="r-isi">${kosong("Memuat chat...")}</div>`;

    function baris(s) {
      const banyak = tokoKonteks().length > 1;
      return `<button class="baris" data-id="${esc(s.id)}"><span class="b1">${banyak ? titik(cariToko(s.toko)) : ""}<b>${esc(s.nama || "Tanpa nama")}</b><span>${banyak ? `${esc(namaToko(s.toko))}, ` : ""}${esc(kruReview(s))}</span></span>
        <span class="b2 lipat">${tandaHtml(s) || pil("Tidak ada masalah", "baik")}</span><span class="b3">${suhuHtml(s)}<span class="redup-teks" style="display:block">${tglPendek(s.tanggal)}, ${jamTitik(s.mulai)}</span></span></button>`;
    }
    function gambar() {
      if (!siap) return;
      const now = sekarang();
      const daftarToko = tokoKonteks();
      const kode = new Set(daftarToko.map((t) => t.kode));
      const isi = semua.filter((s) => kode.has(s.toko) && s.jenis === "customer");
      const sudah = isi.filter(adaReview).sort((a, b) => b.review.at - a.review.at);
      const prio = new Map();
      const belum = isi.filter((s) => leadSah(s) && !adaReview(s) && s.nKeluar + s.nMasuk > 0);
      for (const s of belum) prio.set(s.id, prioritasReview(s, st.setelan, now, cariToko(s.toko)));
      const bermasalah = belum.filter((s) => prio.get(s.id) > 0);
      const urut = [...belum].sort((a, b) => prio.get(b.id) - prio.get(a.id) || b.akhir - a.akhir);
      const terpilih = acak ? acak.map((id) => belum.find((s) => s.id === id)).filter(Boolean) : urut.slice(0, BANYAK);
      const S = st.setelan;
      const rent = rentang(saringan);
      const minggu = (selisihHari(rent.dari, rent.sampai) + 1) / 7;
      const target = Math.max(1, Math.round(S.targetReview * daftarToko.length * minggu));
      const skor = sudah.length ? Math.round(sudah.reduce((a, s) => a + s.review.skor, 0) / sudah.length) : null;
      const perKru = rekapReview(sudah, (s) => `${s.toko}|${kruReview(s)}`, S);
      const poin = rekapPoin(sudah, S);
      const batas = S.targetSkor / 100;
      const perToko = new Map(rekapReview(sudah, (s) => s.toko, S).map((x) => [x.kunci, x]));
      const targetToko = Math.max(1, Math.round(S.targetReview * minggu));

      $("#r-isi", el).innerHTML = `<dl class="angka-angka tiga">
          <div><dt>Sudah direview</dt><dd>${angka(sudah.length)}</dd><small class="${sudah.length >= target ? "baik" : ""}">Target ${angka(target)} chat, ${S.targetReview} per toko per minggu</small></div>
          <div><dt>Skor rata-rata</dt><dd>${angka(skor ?? NaN)}</dd><small class="${skor === null ? "" : skor >= S.targetSkor ? "baik" : "bahaya"}">Target ${S.targetSkor} dari 100</small></div>
          <div><dt>Bermasalah, belum direview</dt><dd>${angka(bermasalah.length)}</dd><small>Tidak dibalas, lambat, tanpa ajakan, atau tanpa salam</small></div></dl>
        ${bisa ? `<section class="kartu"><header class="kartu-kepala"><div><h2>Perlu direview</h2><p>${acak ? "5 chat dipilih acak, supaya penilaian adil" : "Yang paling bermasalah lebih dulu"}</p></div>
            <span class="deret">${acak ? `<button class="btn btn-garis btn-kecil" data-urut>Urut masalah</button>` : ""}<button class="btn btn-garis btn-kecil" data-acak>${ikon("ulang", 16)}Ambil 5 acak</button></span></header>
          ${terpilih.length ? `<div class="daftar">${terpilih.map(baris).join("")}</div>${!acak && belum.length > BANYAK ? `<p class="kecil redup-teks" style="margin-top:10px">${angka(belum.length)} chat belum direview di periode ini. Tidak harus semua, cukup sesuai target.</p>` : ""}` : kosong("Semua chat sudah direview", "Ganti periode untuk melihat chat lain.")}</section>` : ""}
        <div class="kolom-2">
          <section class="kartu"><header class="kartu-kepala"><div><h2>Skor per kru</h2><p>Poin terlemah = bahan coaching berikutnya</p></div></header>
            ${perKru.length ? `<div class="gulung"><table class="tbl"><thead><tr><th>Kru</th><th class="ka">Chat</th><th class="ka">Skor</th><th>Poin terlemah</th></tr></thead><tbody>${perKru
              .map((x) => {
                const [toko, ...nama] = x.kunci.split("|");
                return `<tr><td><span class="nama-toko">${daftarToko.length > 1 ? titik(cariToko(toko)) : ""}<b>${esc(nama.join("|"))}</b></span></td><td class="ka">${x.n}</td><td class="ka"><b class="${x.skor < S.targetSkor ? "teks-bahaya" : ""}">${x.skor}</b></td><td>${x.lemah ? `${esc(x.lemah)} (${Math.round(x.lemahPersen * 100)}%)` : "Tidak ada"}</td></tr>`;
              })
              .join("")}</tbody></table></div>` : kosong("Belum ada review", "Skor muncul setelah ada chat yang dinilai.")}</section>
          <section class="kartu"><header class="kartu-kepala"><div><h2>Poin yang terpenuhi</h2><p>Garis tegak = target ${S.targetSkor}%</p></div></header>
            <ul class="poin">${poin.map((p) => `<li><span>${esc(p.nama)}</span>${meter(p.persen, batas, p.persen === null ? "-" : `${Math.round(p.persen * 100)}%`)}</li>`).join("")}</ul></section>
        </div>
        ${daftarToko.length > 1 ? `<section class="kartu"><header class="kartu-kepala"><div><h2>Per toko</h2><p>Target ${angka(targetToko)} chat per toko di periode ini</p></div></header><div class="gulung"><table class="tbl susun tiga-hp"><thead><tr><th>Toko</th><th class="ka">Direview</th><th>Skor</th><th>Poin terlemah</th></tr></thead><tbody>${daftarToko
          .map((t) => {
            const x = perToko.get(t.kode);
            return `<tr><td class="penuh"><span class="nama-toko">${titik(t)}<b>${esc(t.pendek || t.nama)}</b></span></td><td class="ka" data-l="Direview">${x ? x.n : 0} dari ${targetToko}</td><td class="dua" data-l="Skor">${x ? meter(x.skor / 100, batas, String(x.skor)) : `<span class="redup-teks">Belum ada</span>`}</td><td class="penuh akhir-hp" data-l="Poin terlemah">${x?.lemah ? esc(x.lemah) : "-"}</td></tr>`;
          })
          .join("")}</tbody></table></div></section>` : ""}
        <section class="kartu"><header class="kartu-kepala"><div><h2>Sudah direview</h2><p>${esc(judulKonteks())}, ${esc(teksRentang(rent))}</p></div>${sudah.length ? `<button class="btn btn-garis btn-kecil" data-excel>${ikon("unduh", 16)}Excel</button>` : ""}</header>
          ${sudah.length ? `<div class="gulung"><table class="tbl susun"><thead><tr><th>Customer</th><th>Kru</th><th class="ka">Skor</th><th>Catatan coaching</th><th>Reviewer</th><th>Hasil</th></tr></thead><tbody>${sudah
            .slice(0, tampilSudah)
            .map((s) => `<tr data-buka="${esc(s.id)}"><td class="penuh"><button class="tautan-baris" data-id="${esc(s.id)}">${daftarToko.length > 1 ? titik(cariToko(s.toko)) : ""}<b>${esc(s.nama || "Tanpa nama")}</b></button><span class="kecil redup-teks bawah-nama">${tglPendek(s.tanggal)}${daftarToko.length > 1 ? `, ${esc(namaToko(s.toko))}` : ""}</span></td>
              <td data-l="Kru">${esc(kruReview(s))}</td><td class="ka" data-l="Skor"><b class="${s.review.skor < S.targetSkor ? "teks-bahaya" : ""}">${s.review.skor}</b></td><td class="penuh" data-l="Catatan coaching">${esc(s.review.catatan || "-")}</td><td data-l="Reviewer">${esc(s.review.oleh || "-")}</td><td data-l="Hasil">${hasilHtml(s)}</td></tr>`)
            .join("")}</tbody></table></div>${sudah.length > tampilSudah ? `<div class="lagi"><button class="btn btn-garis" data-lagi>Tampilkan lebih banyak</button></div>` : ""}` : kosong("Belum ada chat yang direview", bisa ? "Mulai dari daftar Perlu direview di atas." : "Kepala toko atau manajemen yang menilai.")}</section>`;
    }
    async function muat() {
      const g = ++giliran;
      try {
        const hasil = await muatSesi(rentang(saringan));
        if (g !== giliran) return;
        semua = hasil;
        siap = true;
        gambar();
      } catch (e) {
        if (g === giliran) $("#r-isi", el).innerHTML = kosong("Chat gagal dimuat", e.message, `<button class="btn btn-garis" data-ulangi>${ikon("ulang", 18)}Coba lagi</button>`);
      }
    }
    pasangPeriode($("#r-saring", el), saringan, () => { acak = null; tampilSudah = SEKALI; siap = false; $("#r-isi", el).innerHTML = kosong("Memuat chat..."); muat(); });
    el.onclick = async (e) => {
      const b = e.target.closest("button");
      const id = e.target.closest("[data-id]")?.dataset.id || e.target.closest("[data-buka]")?.dataset.buka;
      if (id) {
        const s = semua.find((x) => x.id === id);
        if (s) bukaRincian(s, { fokus: bisa && !adaReview(s) ? "review" : "", saatUbah: (baru) => { segarkan(baru); const i = semua.findIndex((x) => x.id === baru.id); if (i >= 0) semua[i] = { ...semua[i], ...baru }; gambar(); } });
        return;
      }
      if (!b) return;
      if ("acak" in b.dataset) {
        const kode = new Set(tokoKonteks().map((t) => t.kode));
        const calon = semua.filter((s) => kode.has(s.toko) && leadSah(s) && !adaReview(s) && s.nKeluar > 0);
        if (!calon.length) return toast("Tidak ada chat yang belum direview.", "awas");
        for (let i = calon.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [calon[i], calon[j]] = [calon[j], calon[i]]; }
        acak = calon.slice(0, 5).map((s) => s.id);
        gambar();
      }
      if ("urut" in b.dataset) { acak = null; gambar(); }
      if ("lagi" in b.dataset) { tampilSudah += 40; gambar(); }
      if ("ulangi" in b.dataset) muat();
      if ("excel" in b.dataset)
        await sibuk(b, "Menyiapkan", async () => {
          try {
            const kode = new Set(tokoKonteks().map((t) => t.kode));
            const { excelReview } = await import("../excel.js");
            await excelReview(semua.filter((s) => kode.has(s.toko) && s.jenis === "customer" && adaReview(s)), { ...rentang(saringan), cakupan: judulKonteks() });
            toast("File Excel siap.", "ok");
          } catch (x) {
            toast(`Gagal membuat Excel: ${x.message}`, "galat");
          }
        });
    };
    muat();
    return {
      perbarui(apa) {
        if (apa === "konteks") { acak = null; return gambar(); }
        if (apa === "sesi" || apa === "dasar") muat();
      },
    };
  },
};
