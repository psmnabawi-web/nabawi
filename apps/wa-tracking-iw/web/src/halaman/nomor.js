// Nomor Internal: nomor yang bukan customer (kru, SCM, gudang, toko lain, supplier). Chatnya tetap tercatat, tetapi tidak dihitung leads.
import { $, $$, angka, dialog, esc, ikon, kapanKalimat, kepala, kosong, pil, pilihFile, sibuk, tanya, titik, toast, tunda } from "../ui.js";
import { boleh, cariToko, namaToko, sekarang, st, tokoKu } from "../state.js";
import { BAGIAN } from "../../../shared/defaults.mjs";
import { nomorSah, nomorTersembunyi, rapikanNomor, tampilNomor, tebakBagian } from "../../../shared/engine.mjs";
import { pilihBagian, tandaiNomor } from "../tandai.js";
import { bukaLeads } from "./leads.js";

const SEKALI = 50;
const saringan = { daftar: "internal", bagian: "", cari: "" };

/** Isi daftar sebagai baris, yang terakhir ditandai paling atas. */
const baris = (isi) => Object.entries(isi || {}).map(([nomor, x]) => ({ nomor, ...x })).sort((a, b) => (b.at || 0) - (a.at || 0) || String(a.nama).localeCompare(String(b.nama)));

/** Tambah atau ubah satu nomor. */
function sunting(x) {
  const baru = !x;
  const t = x || { nama: "", nomor: "", bagian: "kru", toko: "" };
  const d = dialog({
    judul: baru ? "Tambah nomor internal" : `Ubah ${t.nama || "nomor ini"}`,
    lebar: "lebar",
    isi: `<form class="form" novalidate><div class="form-2">
        <label class="isian"><span>Nama</span><input class="inp" name="nama" maxlength="60" value="${esc(t.nama)}" autocomplete="off" ${baru ? "autofocus" : ""}></label>
        <label class="isian"><span>Nomor WhatsApp</span>${baru ? `<input class="inp" name="nomor" inputmode="tel" maxlength="20" autocomplete="off" placeholder="0812 3456 7890">` : `<input class="inp" value="${esc(tampilNomor(t.nomor))}" disabled><small>Nomor salah? Hapus lalu tambah lagi</small>`}</label></div>
      <div class="isian"><span>Bagian</span><div class="pilihan rapat" role="radiogroup" aria-label="Bagian">${Object.entries(BAGIAN).map(([k, n]) => `<label><input type="radio" name="bagian" value="${k}" ${t.bagian === k ? "checked" : ""}><span>${esc(n)}</span></label>`).join("")}</div></div>
      <label class="isian"><span>Toko</span><select class="inp" name="toko"><option value="">Bukan orang toko, atau semua toko</option>${st.toko.filter((y) => y.aktif !== false || y.kode === t.toko).map((y) => `<option value="${esc(y.kode)}" ${t.toko === y.kode ? "selected" : ""}>${esc(y.nama)}</option>`).join("")}</select><small>Hanya keterangan. Nomor ini dianggap internal di semua toko</small></label>
      <div class="salah" role="alert"></div>
      <div class="aksi" style="margin:0"><button type="button" class="btn btn-garis" data-tutup>Batal</button><button class="btn btn-utama">${baru ? "Tambah nomor" : "Simpan perubahan"}</button></div></form>`,
  });
  const f = $("form", d.isi);
  // Bagian ditebak dari nama selama belum dipilih sendiri, misalnya "SCM" atau "Gudang".
  let dipilih = !baru;
  $$('[name="bagian"]', f).forEach((r) => (r.onchange = () => (dipilih = true)));
  f.nama.oninput = () => {
    const tebakan = tebakBagian(f.nama.value);
    if (!dipilih && tebakan) f.bagian.value = tebakan;
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const salah = $(".salah", f);
    const nama = f.nama.value.trim();
    const nomor = baru ? rapikanNomor(f.nomor.value) : t.nomor;
    const ada = baru && st.internal.isi[nomor];
    salah.textContent = !nama ? "Nama wajib diisi." : baru && !nomorSah(nomor) ? "Nomor belum benar. Contoh: 0812 3456 7890." : ada ? `Nomor ini sudah ada: ${ada.nama || "Tanpa nama"} (${BAGIAN[ada.bagian]}).` : "";
    if (salah.textContent) return;
    if (await tandaiNomor({ nomor, nama, toko: "" }, { jenis: "internal", bagian: f.bagian.value, tokoAsal: f.toko.value }, $(".btn-utama", f))) d.tutup();
  };
}

async function impor() {
  const file = await pilihFile(".xlsx");
  if (!file) return;
  let isi;
  try {
    const { bacaInternal } = await import("../excel.js");
    isi = await bacaInternal(file, st.toko);
  } catch (e) {
    return toast(`File tidak terbaca: ${e.message}`, "galat", 6000);
  }
  const siap = isi.filter((b) => !b.salah);
  const ket = (b) => (b.salah ? `<span class="teks-bahaya">${esc(b.salah)}</span>` : st.internal.isi[b.nomor] ? pil("Diperbarui", "awas") : pil("Baru", "baik"));
  const d = dialog({
    judul: "Periksa sebelum menyimpan",
    lebar: "lebar",
    isi: isi.length
      ? `<div class="form"><p><b>${angka(siap.length)}</b> nomor siap disimpan${isi.length > siap.length ? `, <b>${angka(isi.length - siap.length)}</b> perlu diperbaiki di Excel dan tidak ikut disimpan` : ""}.</p>
        <div class="gulung" style="max-height:44vh;overflow:auto"><table class="tbl"><thead><tr><th>Baris</th><th>Nama</th><th>Nomor</th><th>Bagian</th><th>Toko</th><th>Keterangan</th></tr></thead><tbody>${isi.map((b) => `<tr><td>${b.baris}</td><td>${esc(b.nama)}</td><td class="jaga">${esc(tampilNomor(b.nomor))}</td><td>${esc(BAGIAN[b.bagian] || "-")}</td><td>${esc(b.toko ? namaToko(b.toko) : "-")}</td><td>${ket(b)}</td></tr>`).join("")}</tbody></table></div>
        <div class="aksi" style="margin:0"><button class="btn btn-garis" data-tutup>Batal</button><button class="btn btn-utama" ${siap.length ? "" : "disabled"}>Simpan ${angka(siap.length)} nomor</button></div></div>`
      : kosong("Tidak ada baris yang terisi", "Unduh format Excel, isi mulai baris ke-2, lalu unggah lagi."),
  });
  const b = $(".btn-utama", d.isi);
  if (b)
    b.onclick = async () => {
      try {
        await sibuk(b, "Menyimpan", () => st.data.imporInternal(siap.map(({ nomor, nama, bagian, toko }) => ({ nomor, nama, bagian, toko }))));
        d.tutup();
        toast(`${siap.length} nomor disimpan sebagai internal.`, "ok");
      } catch (e) {
        toast(`Gagal disimpan: ${e.message}`, "galat", 6000);
      }
    };
}

export const nomor = {
  judul: "Nomor Internal",
  buka(el) {
    const admin = boleh("atur");
    const lihatCustomer = admin || st.user.peran === "manager"; // berisi nama customer dari semua toko
    let grup = null;
    let tampil = SEKALI;
    if (!lihatCustomer) saringan.daftar = "internal";

    el.innerHTML = `${kepala("Nomor Internal", "Nomor yang bukan customer: kru, SCM, gudang, kantor pusat, toko lain, supplier. Chatnya tetap tercatat, tetapi tidak dihitung leads, respon, dan konversi.", `<button class="btn btn-utama" data-tambah>${ikon("tambah", 18)}Tambah nomor</button>`)}
      <dl class="angka-angka" id="n-angka"></dl>
      <section class="kartu"><div class="saring"><label class="cari">${ikon("cari", 18)}<input class="inp" type="search" placeholder="Cari nama, nomor, atau bagian" aria-label="Cari nomor" value="${esc(saringan.cari)}" autocomplete="off"></label>
        <select class="inp" name="bagian" aria-label="Bagian"><option value="">Semua bagian</option>${Object.entries(BAGIAN).map(([k, n]) => `<option value="${k}" ${saringan.bagian === k ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
        ${admin ? `<button class="btn btn-garis" data-format>${ikon("unduh", 18)}Format Excel</button><button class="btn btn-garis" data-impor>${ikon("unggah", 18)}Impor Excel</button>` : ""}<button class="btn btn-garis" data-ekspor>${ikon("unduh", 18)}Unduh daftar</button></div>
        <div class="tab" role="tablist" aria-label="Daftar nomor" id="n-tab" style="margin-top:12px"></div><div id="n-isi"></div></section>
      ${admin ? `<section class="kartu" id="n-grup"></section>` : ""}`;

    function gambarAngka() {
      const I = st.internal;
      const kode = new Set(tokoKu().map((t) => t.kode));
      const cek = new Set(st.sesi.filter((s) => s.jenis === "cek" && kode.has(s.toko)).map((s) => s.nomor)).size;
      const n = (x) => angka(Object.keys(x || {}).length);
      // Satu orang bisa tercatat dua kali: nomor aslinya dan alamat tersembunyi dari WhatsApp.
      const orang = (x) => {
        const semua = Object.keys(x || {});
        const lid = semua.filter(nomorTersembunyi).length;
        return angka(Math.max(lid, semua.length - lid));
      };
      $("#n-angka", el).innerHTML = `<div><dt>Ditandai orang</dt><dd>${n(I.isi)}</dd><small>Dari daftar ini dan dari menu Leads</small></div>
        <div><dt>Nomor WhatsApp toko</dt><dd>${angka(new Set(Object.values(I.tokoIw || {})).size)}</dd><small>Otomatis, chat antar toko tidak dihitung leads</small></div>
        <div><dt>Anggota grup internal</dt><dd>${orang(I.grup)}</dd><small>Otomatis, dibaca dari grup WhatsApp di HP toko</small></div>
        <div><dt>Perlu dicek, 7 hari terakhir</dt><dd>${angka(cek)}</dd><small>${cek ? `<button class="btn btn-teks" data-cek>Pilih customer atau internal</button>` : "Semua nomor sudah jelas"}</small></div>`;
    }
    const terpilih = () => {
      const c = saringan.cari.trim().toLowerCase();
      const angkaCari = c.replace(/\D/g, "").replace(/^0/, "");
      const isi = baris(saringan.daftar === "customer" ? st.internal.customer : st.internal.isi);
      return isi.filter((x) => (!saringan.bagian || saringan.daftar === "customer" || x.bagian === saringan.bagian)
        && (!c || `${x.nama} ${BAGIAN[x.bagian] || ""} ${x.toko ? namaToko(x.toko) : ""} ${x.oleh}`.toLowerCase().includes(c) || (angkaCari.length > 2 && x.nomor.includes(angkaCari))));
    };
    function gambar() {
      const now = sekarang();
      const customer = saringan.daftar === "customer";
      gambarAngka();
      $('[name="bagian"]', el).hidden = customer;
      $("#n-tab", el).hidden = !lihatCustomer;
      $("#n-tab", el).innerHTML = [["internal", "Internal", st.internal.isi], ["customer", "Dipastikan customer", st.internal.customer]]
        .map(([k, nama, x]) => `<button role="tab" data-daftar="${k}" aria-selected="${saringan.daftar === k}">${nama} <b>${angka(Object.keys(x || {}).length)}</b></button>`).join("");
      const isi = terpilih();
      const punya = Object.keys((customer ? st.internal.customer : st.internal.isi) || {}).length;
      $("#n-isi", el).innerHTML = isi.length
        ? `<div class="gulung"><table class="tbl susun"><thead><tr><th>Nama</th><th>Nomor</th>${customer ? "" : "<th>Bagian</th><th>Toko</th>"}<th>Ditandai</th><th></th></tr></thead><tbody>${isi
            .slice(0, tampil)
            .map((x) => `<tr><td class="penuh"><b>${esc(x.nama || "Tanpa nama")}</b></td><td class="jaga" data-l="Nomor">${esc(nomorTersembunyi(x.nomor) ? "Disembunyikan WhatsApp" : tampilNomor(x.nomor))}</td>
              ${customer ? "" : `<td data-l="Bagian">${esc(BAGIAN[x.bagian] || BAGIAN.lain)}</td><td data-l="Toko">${x.toko ? `<span class="nama-toko">${titik(cariToko(x.toko))}${esc(namaToko(x.toko))}</span>` : "-"}</td>`}
              <td data-l="Ditandai">${esc(x.oleh || "-")}<span class="kecil redup-teks" style="display:block">${x.at ? kapanKalimat(x.at, now) : ""}</span></td>
              <td class="penuh"><div class="aksi-baris">${customer ? `<button class="btn btn-garis btn-kecil" data-internal="${esc(x.nomor)}">Jadikan internal</button>` : `<button class="btn btn-garis btn-kecil" data-ubah="${esc(x.nomor)}">${ikon("pensil", 16)}Ubah</button>`}<button class="btn btn-teks merah" data-hapus="${esc(x.nomor)}">Hapus</button></div></td></tr>`)
            .join("")}</tbody></table></div>${isi.length > tampil ? `<div class="lagi"><button class="btn btn-garis" data-lagi>Tampilkan ${Math.min(SEKALI, isi.length - tampil)} lagi dari ${angka(isi.length - tampil)}</button></div>` : ""}`
        : punya
          ? kosong("Tidak ada nomor yang cocok")
          : customer
            ? kosong("Belum ada nomor yang dipastikan customer", "Nomor masuk ke sini setelah dipilih Customer di menu Leads, bagian Perlu dicek.")
            : kosong("Belum ada nomor yang ditandai", admin ? "Tambah satu per satu, atau isi sekaligus lewat Format Excel lalu Impor Excel." : "Tambah nomor kru, SCM, gudang, atau supplier yang biasa chat ke toko.");
    }
    function gambarGrup() {
      const el2 = $("#n-grup", el);
      if (!el2) return;
      const nyala = (g) => grup.pilihan[g.id] ?? !!g.otomatis;
      const isi = [...(grup?.daftar || [])].sort((a, b) => Number(nyala(b)) - Number(nyala(a)) || a.nama.localeCompare(b.nama));
      el2.innerHTML = `<header class="kartu-kepala"><div><h2>Grup WhatsApp internal</h2><p>Semua anggota grup yang menyala dianggap internal. Grup yang berisi 2 nomor toko atau lebih menyala sendiri. Isi chat grup tidak dibaca</p></div></header>
        ${isi.length
          ? `<div>${isi.map((g) => `<div class="atur-baris grup-baris"><span><b>${esc(g.nama || "Grup tanpa nama")}</b><small>${angka(g.anggota || 0)} anggota. Ada di HP ${esc((g.toko || []).length > 3 ? `${g.toko.length} toko` : (g.toko || []).map(namaToko).join(", "))}</small></span><label class="centang rapat"><input type="checkbox" data-grup="${esc(g.id)}" ${nyala(g) ? "checked" : ""}><span>Internal</span></label></div>`).join("")}</div>`
          : kosong(grup ? "Belum ada grup yang terbaca" : "Memuat daftar grup...", grup ? "Daftar grup muncul sendiri setelah WhatsApp toko tersambung." : "")}`;
    }

    $('input[type="search"]', el).oninput = tunda((e) => { saringan.cari = e.target.value; tampil = SEKALI; gambar(); }, 200);
    $('[name="bagian"]', el).onchange = (e) => { saringan.bagian = e.target.value; tampil = SEKALI; gambar(); };
    el.addEventListener("change", async (e) => {
      const c = e.target.closest("[data-grup]");
      if (!c) return;
      const g = grup.daftar.find((x) => x.id === c.dataset.grup);
      c.disabled = true;
      try {
        await st.data.pilihGrup(g, c.checked);
        toast(c.checked ? `Anggota ${g.nama} dianggap internal.` : `Anggota ${g.nama} tidak lagi dianggap internal.`, "ok");
      } catch (x) {
        toast(`Gagal: ${x.message}`, "galat", 6000);
        gambarGrup();
      } finally {
        c.disabled = false;
      }
    });
    el.onclick = async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const n = b.dataset.ubah || b.dataset.hapus || b.dataset.internal;
      const x = n && { nomor: n, ...(st.internal.isi[n] || st.internal.customer[n]) };
      if (b.dataset.daftar) { saringan.daftar = b.dataset.daftar; tampil = SEKALI; return gambar(); }
      if ("cek" in b.dataset) return bukaLeads({ jenis: "cek", periode: "7" });
      if ("tambah" in b.dataset) return sunting(null);
      if ("lagi" in b.dataset) { tampil += SEKALI; return gambar(); }
      if (b.dataset.ubah) return sunting(x);
      if (b.dataset.internal) return pilihBagian({ ...x, bagian: tebakBagian(x.nama), toko: "" });
      if (b.dataset.hapus) {
        const pesan = saringan.daftar === "customer" ? `Tanda customer untuk ${x.nama || "nomor ini"} dihapus. Aplikasi menilai lagi dari nama kontak, grup, dan isi chatnya.` : `${x.nama || "Nomor ini"} dihapus dari daftar internal. Chatnya dihitung sebagai customer lagi, kecuali masih dikenali dari nama kontak atau grup.`;
        if (await tanya(pesan, { judul: "Hapus tanda", ya: "Hapus", bahaya: true })) await tandaiNomor({ ...x, toko: "" }, { jenis: "" });
        return;
      }
      if ("impor" in b.dataset) return impor();
      if ("format" in b.dataset || "ekspor" in b.dataset)
        return sibuk(b, "Menyiapkan", async () => {
          try {
            const { excelInternal, formatInternal } = await import("../excel.js");
            await ("format" in b.dataset ? formatInternal(st.toko) : excelInternal());
            toast("File Excel siap.", "ok");
          } catch (y) {
            toast(`Gagal membuat Excel: ${y.message}`, "galat");
          }
        });
    };
    gambar();
    gambarGrup();
    const lepas = admin ? st.data.tontonGrupInternal((x) => { grup = x; gambarGrup(); }) : () => {};
    return {
      perbarui(apa) {
        if (apa === "dasar") gambar();
        if (apa === "sesi") gambarAngka();
      },
      tutup: lepas,
    };
  },
};
