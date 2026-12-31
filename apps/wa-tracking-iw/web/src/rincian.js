// Panel rincian satu sesi: siapa yang chat, isi chat, tandai hasil, review chat, dan riwayat nomor itu.
import { $, $$, angka, dialog, durasi, esc, ikon, inisial, jamTitik, kapanKalimat, kelasToko, pil, rupiah, salin, sibuk, tanya, tgl, tglPendek, toast } from "./ui.js";
import { boleh, cariToko, dengar, kenali, sekarang, st } from "./state.js";
import { TANDA, belumBertanya, dalamSla, ditanganiLuar, hitungSesi, kruSesi, menungguBalasan, namaAlasan, namaWaktu, nomorTersembunyi, skorReview, suhuSesi, tampilNomor, tandaSesi, wib } from "../../shared/engine.mjs";
import { BAGIAN, HASIL, LUAR, SUHU } from "../../shared/defaults.mjs";
import { klikKenali, pilihBagian, tandaiNomor, tombolKenali } from "./tandai.js";

const NAMA_TIPE = { foto: "Foto", video: "Video", suara: "Pesan suara", dokumen: "Dokumen", stiker: "Stiker", lokasi: "Lokasi", kontak: "Kontak", telepon: "Panggilan", katalog: "Katalog", pesanan: "Pesanan", lain: "Pesan lain" };

export const suhuHtml = (s) => {
  const k = suhuSesi(s);
  return `<span class="suhu"><i class="${k}"></i>${SUHU[k]}</span>`;
};
export function hasilHtml(s) {
  if (s.jenis === "internal") return pil(`Internal: ${BAGIAN[s.bagian] || BAGIAN.lain}`);
  if (s.jenis === "cek") return pil("Perlu dicek", "awas");
  if (s.hasil === "closing") return pil("Closing", "baik");
  if (s.hasil === "tidak") return pil("Tidak closing");
  if (s.hasil === "bukan") return pil("Bukan calon pembeli");
  if (belumBertanya(s)) return pil("Belum bertanya");
  return s.indikasi && s.awalMasuk ? pil("Sepertinya closing", "awas") : pil("Belum ditandai", "awas");
}
/** Respon pertama yang mudah dibaca, dengan status target. */
export function responHtml(s) {
  if (s.jenis === "internal") return `<span class="redup-teks">Tidak dihitung</span>`;
  if (!s.awalMasuk) return `<span class="redup-teks">Follow up toko</span>`;
  if (s.respon === null || s.respon === undefined) return s.menunggu && s.dilanjutkan ? `<span class="redup-teks">Di chat berikutnya</span>` : s.menunggu && ditanganiLuar(s) ? `<span class="redup-teks">Di luar chat</span>` : s.menunggu ? `<span class="lama lewat">Belum dibalas</span>` : `<span class="redup-teks">Tidak perlu dibalas</span>`;
  return `<span class="lama ${dalamSla(s, st.setelan) === false ? "lewat" : ""}">${durasi(s.respon)}</span>`;
}
/** Penanda masalah: menunggu lama, balas lambat, tanpa ajakan beli, tanpa salam. */
export function tandaHtml(s, kecuali = []) {
  const jenis = { lama: "bahaya", tidak: "bahaya", lambat: "bahaya", tunggu: "awas" };
  return tandaSesi(s, st.setelan, sekarang(), cariToko(s.toko))
    .filter((k) => !kecuali.includes(k))
    .map((k) => pil(TANDA[k], jenis[k] || ""))
    .join(" ");
}
const kenaliSatu = (s) => kenali([s])[0];
const namaKru = (toko) => [...new Set(st.sesi.filter((s) => s.toko === toko).map(kruSesi).filter(Boolean))].sort();

export function bukaRincian(awal, { fokus = "", saatUbah } = {}) {
  let s = { ...awal };
  const t = cariToko(s.toko) || { nama: s.toko, pendek: s.toko, warna: "#5A6781" };
  const nomor = tampilNomor(s.nomor);

  const d = dialog({
    samping: true,
    kepala: `<div class="kepala-orang ${kelasToko(t)}"><i>${esc(inisial(s.nama || "?"))}</i><div><h2>${esc(s.nama || "Tanpa nama")}</h2><p>${esc(nomor)} · ${esc(t.nama)}</p></div></div>`,
    isi: `<div class="rinci"><section id="r-siapa"></section><section id="r-fakta"></section><section id="r-chat"><div class="chat" tabindex="0" aria-label="Isi chat"><span class="hari">Memuat chat...</span></div>
      ${nomorTersembunyi(s.nomor) ? "" : `<div class="aksi" style="margin:0"><button class="btn btn-garis btn-kecil" data-salin>${ikon("salin", 16)}Salin nomor</button><a class="btn btn-garis btn-kecil" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(s.nomor)}">${ikon("luar", 16)}Buka di WhatsApp</a></div>`}</section>
      <section id="r-hasil"></section><section id="r-review"></section><section id="r-riwayat" hidden></section>
      <section id="r-nomor"></section></div>`,
    saatTutup: () => lepas(),
  });
  const tombolSalin = $("[data-salin]", d.isi);
  if (tombolSalin) tombolSalin.onclick = () => salin(`+${s.nomor}`);

  const gambar = () => {
    siapa();
    fakta();
    hasil();
    review();
  };
  const terapkan = (baru) => {
    // Hasil yang ditandai kru ikut menentukan customer atau bukan, jadi jenisnya dibaca ulang.
    s = kenaliSatu({ ...s, ...baru });
    const i = st.sesi.findIndex((x) => x.id === s.id);
    if (i >= 0) st.sesi[i] = kenaliSatu({ ...st.sesi[i], ...baru });
    saatUbah && saatUbah(s);
    gambar();
  };

  /* ---------- customer atau internal ---------- */
  function siapa() {
    const atas = $("#r-siapa", d.isi);
    const bawah = $("#r-nomor", d.isi);
    const bisa = boleh("kenali");
    const customer = s.jenis === "customer";
    atas.hidden = customer;
    bawah.hidden = !customer || !bisa;
    if (s.jenis === "cek")
      atas.innerHTML = `<div class="siapa">${ikon("cekOrang", 24)}<div><h3>Customer atau internal?</h3><p>${esc(s.sebabJenis)}. Belum dihitung leads${s.awalMasuk ? "" : " dan menunggu balasan"} sampai dipastikan. ${bisa ? "Cukup sekali, berlaku untuk nomor ini di semua toko." : "Kepala Toko yang memastikan. Bila ini memang calon pembeli, Anda juga bisa langsung menandai hasilnya di bawah."}</p>${bisa ? tombolKenali(s.id, { kecil: false }) : ""}</div></div>`;
    else if (!customer)
      atas.innerHTML = `<div class="siapa dalam">${ikon("internal", 24)}<div><h3>Internal, ${esc(BAGIAN[s.bagian] || BAGIAN.lain)}</h3><p>${esc(s.sebabJenis)}. Tidak dihitung leads, respon, dan konversi.</p>${bisa ? `<span class="kenali"><button class="btn btn-garis btn-kecil" data-kenali="customer" data-untuk="${esc(s.id)}">${ikon("customer", 16)}Ini customer</button><button class="btn btn-teks" data-ganti-bagian>Ganti bagian</button></span>` : ""}</div></div>`;
    if (!bawah.hidden)
      bawah.innerHTML = `${s.jenisManual ? `<p class="kecil redup-teks">${esc(s.sebabJenis)}.</p>` : ""}<div class="aksi" style="margin:0"><button class="btn btn-garis btn-kecil" data-kenali="internal" data-untuk="${esc(s.id)}">${ikon("internal", 16)}Nomor ini internal</button>${s.jenisManual ? `<button class="btn btn-teks" data-hapus-tanda>Hapus tanda customer</button>` : ""}</div>
        <p class="kecil redup-teks">Untuk kru, SCM, gudang, toko lain, supplier, atau kurir. Semua chat dari nomor ini keluar dari hitungan leads.</p>`;
  }
  d.isi.addEventListener("click", (e) => {
    if (klikKenali(e, () => s)) return;
    if (e.target.closest("[data-ganti-bagian]")) pilihBagian(s);
    const b = e.target.closest("[data-hapus-tanda]");
    if (b) tandaiNomor(s, { jenis: "" }, b);
    if (e.target.closest("[data-luar]")) pilihLuar();
    const batal = e.target.closest("[data-luar-batal]");
    if (batal) simpanLuar("", batal);
  });

  /* ---------- sudah dilayani di luar chat ---------- */
  async function simpanLuar(kode, tombol) {
    try {
      const baru = await sibuk(tombol, "Menyimpan", () => st.data.simpanLuar(s, kode));
      toast(kode ? `${s.nama || "Chat"} ditandai tidak perlu dibalas lagi.` : "Tanda dibatalkan. Chat ini dihitung menunggu balasan lagi.", "ok");
      terapkan(baru);
      return true;
    } catch (x) {
      toast(`Gagal: ${x.message}`, "galat");
      return false;
    }
  }
  function pilihLuar() {
    const p = dialog({
      judul: "Kenapa tidak perlu dibalas lagi?",
      isi: `<p class="redup-teks">Pakai bila customer sudah dilayani di luar chat ini. Chatnya keluar dari daftar menunggu balasan. Kalau customer menulis lagi, chatnya dihitung menunggu lagi.</p>
        <div class="bagian-pilih">${Object.entries(LUAR).map(([k, n]) => `<button type="button" class="btn btn-garis" data-pilih-luar="${k}">${esc(n)}</button>`).join("")}</div>
        <p class="kecil redup-teks" style="margin-top:14px">Penipu, spam, atau salah sambung: pakai <b>Bukan calon pembeli</b> di bagian Hasil chat ini.</p>`,
    });
    p.isi.onclick = async (e) => {
      const b = e.target.closest("[data-pilih-luar]");
      if (b && (await simpanLuar(b.dataset.pilihLuar, b))) p.tutup();
    };
  }

  /* ---------- fakta ---------- */
  function fakta() {
    const sla = dalamSla(s, st.setelan);
    if (s.jenis === "internal")
      return void ($("#r-fakta", d.isi).innerHTML = `<dl class="fakta"><div><dt>Mulai</dt><dd>${esc(tgl(s.tanggal))}, ${jamTitik(s.mulai)}</dd></div><div><dt>Dimulai</dt><dd>${s.awalMasuk ? "Nomor ini" : "Toko"}</dd></div><div><dt>Pesan masuk</dt><dd>${angka(s.nMasuk || 0)}</dd></div><div><dt>Pesan keluar</dt><dd>${angka(s.nKeluar || 0)}</dd></div></dl>`);
    const ketSla = !s.awalMasuk ? "Dimulai toko, tidak dihitung" : s.jenis === "cek" ? "Belum dihitung" : sla === null ? "Belum dibalas" : sla ? `Sesuai, paling lama ${st.setelan.slaMenit} menit` : `Lewat dari ${st.setelan.slaMenit} menit`;
    const tanda = tandaHtml(s, ["tunggu", "lama"]);
    $("#r-fakta", d.isi).innerHTML = `<dl class="fakta">
      <div><dt>Mulai</dt><dd>${esc(tgl(s.tanggal))}, ${jamTitik(s.mulai)}</dd></div>
      <div><dt>Respon pertama</dt><dd>${responHtml(s)}</dd></div>
      <div><dt>Target respon</dt><dd>${esc(ketSla)}</dd></div>
      <div><dt>Rata-rata balasan</dt><dd>${s.balasN ? durasi(s.balasTotal / s.balasN) : "-"}${s.balasN > 1 ? `<small class="kecil redup-teks" style="display:block;font-weight:400">Paling lama ${durasi(s.balasMaks)}</small>` : ""}</dd></div>
      <div><dt>Waktu masuk</dt><dd>${esc(namaWaktu(s.waktu, st.setelan))}</dd></div>
      <div><dt>Customer</dt><dd>${s.kontakBaru ? "Nomor baru" : "Pernah chat"}</dd></div>
      <div><dt>Suhu</dt><dd>${suhuHtml(s)}</dd></div>
      <div><dt>Hasil</dt><dd>${hasilHtml(s)}</dd></div></dl>
      ${!s.dalamJam && s.awalMasuk ? `<p class="kecil redup-teks">Chat masuk di luar jam buka. Waktu respon baru dihitung sejak toko buka.</p>` : ""}
      ${s.alasanSuhu?.length || s.indikasiKet ? `<p class="kecil redup-teks">${s.alasanSuhu?.length ? `Label ${SUHU[s.suhu]} karena: ${esc(s.alasanSuhu.join(", "))}. ` : ""}${s.indikasiKet ? `Tanda closing dari ${esc(s.indikasiKet)}.` : ""}</p>` : ""}
      ${belumBertanya(s) ? `<p class="kecil redup-teks">Belum terbaca bertanya, jadi belum dihitung leads. Pesan suara tidak bisa dibaca aplikasi. Kalau ini memang calon pembeli, tandai hasilnya di bawah.</p>` : ""}
      ${tanda ? `<div class="deret">${tanda}</div>` : ""}
      ${s.menunggu && s.dilanjutkan ? `<p class="kecil redup-teks" id="r-lanjut">Percakapan ini berlanjut di chat berikutnya dari nomor ini, jadi tidak dihitung menunggu balasan. Lihat daftar chat lain di bawah.</p>` : ""}
      ${s.menunggu && !s.dilanjutkan && ditanganiLuar(s) ? `<p class="kecil redup-teks" id="r-luar">Tidak perlu dibalas lagi: <b>${esc(LUAR[s.luar] || LUAR.lain)}</b>. Ditandai ${esc(s.luarOleh || "admin")}, ${kapanKalimat(s.luarAt, sekarang())}. Tidak dihitung menunggu balasan, dan dihitung lagi bila customer menulis lagi.${boleh("kenali") ? ` <button type="button" class="btn-teks" data-luar-batal>Batalkan</button>` : ""}</p>` : ""}
      ${menungguBalasan(s, sekarang()) ? `<div class="peringatan">${ikon("balas", 20)}<p><b>${s.jenis === "cek" ? "Chat ini" : "Customer"} menunggu balasan sejak ${kapanKalimat(s.menungguSejak, sekarang())}.</b> Balas lewat HP toko, aplikasi ini hanya membaca chat.</p>${boleh("kenali") ? `<button type="button" class="btn btn-garis btn-kecil" data-luar>Tidak perlu dibalas lagi</button>` : ""}</div>` : ""}`;
  }

  /* ---------- isi chat ---------- */
  const jumlahPesan = (x) => (x.nMasuk || 0) + (x.nKeluar || 0);
  async function chat() {
    const kotak = $("#r-chat .chat", d.isi);
    try {
      const pesan = await st.data.ambilChat(s);
      if (!document.contains(kotak)) return;
      if (!pesan.length) {
        kotak.innerHTML = `<span class="hari">Isi chat sudah dihapus otomatis setelah ${angka(st.setelan.retensiHari)} hari. Angkanya tetap tersimpan.</span>`;
        return;
      }
      const ket = new Map();
      hitungSesi(pesan, cariToko(s.toko), st.setelan, { saatPesan: (p, k) => ket.set(p, k) });
      const batas = st.setelan.slaMenit * 60;
      let hari = "";
      kotak.innerHTML = pesan
        .map((p, i) => {
          const w = wib(p.at);
          const pemisah = w.tanggal !== hari ? `<span class="hari">${esc(tgl(w.tanggal))}</span>` : "";
          hari = w.tanggal;
          const lama = i && p.at - pesan[i - 1].at > 30 * 60e3 ? " jeda-lama" : "";
          const tipe = p.tipe && p.tipe !== "teks" ? `<em>[${esc(NAMA_TIPE[p.tipe] || "Pesan")}]</em> ` : "";
          const k = ket.get(p) || {};
          const balas = k.otomatis ? "Balasan otomatis, tidak dihitung · " : k.detik !== null && k.detik !== undefined ? `<b class="${k.detik > batas ? "lewat" : "tepat"}">${k.telepon ? (k.detik >= 1 ? `Dijawab lewat telepon setelah ${durasi(k.detik)}` : "Dijawab lewat telepon") : `Dibalas ${durasi(k.detik)}`}</b> · ` : "";
          return `${pemisah}<div class="gelembung ${p.arah === "keluar" ? "keluar" : ""}${lama}">${tipe}${esc(p.teks)}<time>${balas}${jamTitik(p.at)}</time></div>`;
        })
        .join("");
      kotak.scrollTop = kotak.scrollHeight;
    } catch (e) {
      kotak.innerHTML = `<span class="hari">Chat gagal dimuat: ${esc(e.message)}</span>`;
    }
  }

  /* ---------- tandai hasil ---------- */
  function hasil() {
    const el = $("#r-hasil", d.isi);
    el.hidden = !boleh("tandai") || s.jenis === "internal";
    if (el.hidden) return;
    const ringkas = s.hasilNota
      ? `<p class="redup-teks" id="r-nota">Closing otomatis${s.nilai ? `, ${rupiah(s.nilai)}` : ""}: toko mengirim nota belanja dari kasir di chat ini.</p><p class="kecil redup-teks">Tidak perlu ditandai lagi. Kalau ternyata bukan penjualan dari chat ini, pilih Tidak closing atau Bukan calon pembeli lalu simpan.</p>`
      : s.hasil
      ? `<p class="redup-teks">${esc(HASIL[s.hasil])}${s.hasil === "tidak" ? `, ${esc(namaAlasan(s.alasan, st.setelan))}` : ""}${s.nilai ? `, ${rupiah(s.nilai)}` : ""}${s.kru ? `. Kru: ${esc(s.kru)}` : ""}${s.catatan ? `. ${esc(s.catatan)}` : ""}</p><p class="kecil redup-teks">Ditandai ${esc(s.ditandaiOleh || "-")}, ${s.ditandaiAt ? kapanKalimat(s.ditandaiAt, sekarang()) : "-"}</p>`
      : s.indikasi ? `<p class="redup-teks">Di chat ada kata yang biasanya berarti jadi beli. Pastikan lalu tandai.</p>` : "";
    el.innerHTML = `<h3>Hasil chat ini</h3>${ringkas}
      <form class="form" novalidate>
        <div class="pilihan" role="radiogroup" aria-label="Hasil">
          ${["closing", "tidak", "bukan"].map((k) => `<label><input type="radio" name="hasil" value="${k}" ${s.hasil === k ? "checked" : ""}><span>${esc(HASIL[k])}</span></label>`).join("")}
        </div>
        <div class="form" data-lanjut hidden>
          <fieldset data-untuk="tidak" class="form" style="border:0;padding:0;margin:0"><span class="kecil"><b>Alasan tidak closing</b></span><div class="pilihan rapat">${st.setelan.alasan.filter((a) => a.aktif !== false || a.kode === s.alasan).map((a) => `<label><input type="radio" name="alasan" value="${esc(a.kode)}" ${s.alasan === a.kode ? "checked" : ""}><span>${esc(a.nama)}</span></label>`).join("")}</div></fieldset>
          <div class="form-2">
            <label class="isian" data-untuk="closing"><span>Nilai transaksi (Rp)</span><input class="inp" name="nilai" inputmode="numeric" autocomplete="off" placeholder="Boleh dikosongkan" value="${s.nilai ? angka(s.nilai) : ""}"></label>
            <label class="isian" data-untuk="closing tidak"><span>Kru yang melayani</span><input class="inp" name="kru" maxlength="40" list="kru-${esc(s.toko)}" autocomplete="off" value="${esc(kruSesi(s))}" placeholder="Nama kru"><datalist id="kru-${esc(s.toko)}">${namaKru(s.toko).map((n) => `<option value="${esc(n)}">`).join("")}</datalist></label>
          </div>
          <div class="isian" data-untuk="closing tidak"><span>Suhu</span><div class="pilihan rapat">${Object.entries(SUHU).map(([k, n]) => `<label><input type="radio" name="suhu" value="${k}" ${suhuSesi(s) === k ? "checked" : ""}><span>${n}${s.suhu === k ? " (otomatis)" : ""}</span></label>`).join("")}</div></div>
          <label class="isian"><span>Catatan</span><input class="inp" name="catatan" maxlength="300" autocomplete="off" value="${esc(s.catatan)}" placeholder="Boleh dikosongkan"></label>
          <div class="salah" role="alert"></div>
          <div class="aksi" style="margin:0">${s.hasil && !s.hasilNota ? `<button type="button" class="btn btn-garis" data-hapus>Hapus tanda</button>` : ""}<button class="btn btn-utama">Simpan hasil</button></div>
        </div>
      </form>`;
    const f = $("form", el);
    const atur = () => {
      const h = f.hasil.value;
      $("[data-lanjut]", f).hidden = !h;
      $$("[data-untuk]", f).forEach((x) => (x.hidden = !x.dataset.untuk.split(" ").includes(h)));
    };
    f.onchange = atur;
    atur();
    f.nilai.oninput = () => {
      const v = f.nilai.value.replace(/\D/g, "").slice(0, 12);
      f.nilai.value = v ? angka(Number(v)) : "";
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const h = f.hasil.value;
      const alasan = h === "tidak" ? f.alasan.value : "";
      const salah = $(".salah", f);
      salah.textContent = "";
      if (h === "tidak" && !alasan) return void (salah.textContent = "Pilih alasan tidak closing dulu. Alasan ini yang dipakai untuk mencari perbaikan.");
      const nilai = h === "closing" ? Number(f.nilai.value.replace(/\D/g, "")) || 0 : 0;
      const suhu = h === "bukan" ? "" : f.suhu.value;
      const data = { hasil: h, alasan, nilai, kru: h === "bukan" ? s.kru || "" : f.kru.value.trim(), catatan: f.catatan.value.trim(), suhuManual: suhu && suhu !== s.suhu ? suhu : "" };
      data.ringkas = HASIL[h] + (alasan ? `, ${namaAlasan(alasan, st.setelan)}` : "") + (nilai ? `, ${rupiah(nilai)}` : "");
      try {
        const baru = await sibuk($(".btn-utama", f), "Menyimpan", () => st.data.simpanHasil(s, data));
        toast(`${s.nama || "Chat"} ditandai ${HASIL[h].toLowerCase()}.`, "ok");
        terapkan(baru);
      } catch (x) {
        salah.textContent = `Gagal disimpan: ${x.message}`;
      }
    };
    const hapus = $("[data-hapus]", f);
    if (hapus)
      hapus.onclick = async () => {
        if (!(await tanya("Hasil chat ini dikembalikan ke Belum ditandai. Alasan, nilai, dan catatannya ikut dikosongkan.", { judul: "Hapus tanda hasil", ya: "Hapus tanda", bahaya: true }))) return;
        try {
          terapkan(await st.data.simpanHasil(s, { hasil: "", alasan: "", nilai: 0, kru: s.kru || "", catatan: "", suhuManual: "", ringkas: "Tanda dihapus" }));
          toast("Tanda hasil dihapus.", "ok");
        } catch (x) {
          toast(`Gagal: ${x.message}`, "galat");
        }
      };
  }

  /* ---------- review chat ---------- */
  let suntingReview = fokus === "review";
  function review() {
    const el = $("#r-review", d.isi);
    const r = s.review;
    const bisa = boleh("review") && s.nKeluar > 0 && s.hasil !== "bukan" && s.jenis === "customer";
    if ((!r && !bisa) || s.jenis === "internal") return void (el.hidden = true);
    el.hidden = false;
    if (r && !suntingReview) {
      el.innerHTML = `<div class="kartu-kepala" style="margin:0"><div><h3>Review chat</h3><p>Oleh ${esc(r.oleh || "-")}, ${kapanKalimat(r.at, sekarang())}${kruSesi(s) ? `. Kru: ${esc(kruSesi(s))}` : ""}</p></div><span class="skor-besar">${angka(r.skor)}</span></div>
        <div class="nilai-review">${st.setelan.review.map((it) => `<div><span>${esc(it.nama)}</span>${{ ya: pil("Ya", "baik"), tidak: pil("Tidak", "bahaya"), na: pil("Tidak perlu") }[r.item?.[it.kode]] || pil("-")}</div>`).join("")}</div>
        ${r.catatan ? `<p><b>Catatan:</b> ${esc(r.catatan)}</p>` : ""}
        ${bisa ? `<div class="aksi" style="margin:0"><button class="btn btn-garis btn-kecil" data-ubah>${ikon("pensil", 16)}Ubah review</button></div>` : ""}`;
      const b = $("[data-ubah]", el);
      if (b) b.onclick = () => { suntingReview = true; review(); };
      return;
    }
    if (!suntingReview) {
      el.innerHTML = `<h3>Review chat</h3><p class="redup-teks">Nilai cara kru melayani chat ini dengan ${st.setelan.review.length} pertanyaan Ya atau Tidak.</p><div class="aksi" style="margin:0"><button class="btn btn-garis" data-mulai>${ikon("review", 18)}Review chat ini</button></div>`;
      $("[data-mulai]", el).onclick = () => { suntingReview = true; review(); };
      return;
    }
    const sla = dalamSla(s, st.setelan);
    const otomatis = !s.awalMasuk ? "na" : sla ? "ya" : "tidak";
    const lama = r?.item || {};
    el.innerHTML = `<div class="kartu-kepala" style="margin:0"><div><h3>Review chat</h3><p>Jawab sesuai isi chat di atas.</p></div><span class="skor-besar" aria-live="polite">-</span></div>
      <form class="form" novalidate><div class="nilai-review">${st.setelan.review
        .map((it) => {
          const kunci = it.kode === "sla";
          const v = kunci ? otomatis : lama[it.kode];
          const op = [["ya", "Ya"], ["tidak", "Tidak"], ...(it.na || (kunci && otomatis === "na") ? [["na", "Tidak perlu"]] : [])];
          return `<div><span>${esc(it.nama)}<small>${kunci ? `Otomatis dari data: ${!s.awalMasuk ? "sesi dimulai toko" : s.respon === null || s.respon === undefined ? "belum dibalas" : durasi(s.respon)}` : esc(it.ket)}</small></span>
            <span class="pilihan rapat" role="radiogroup" aria-label="${esc(it.nama)}">${op.map(([k, n]) => `<label><input type="radio" name="i-${esc(it.kode)}" value="${k}" ${v === k ? "checked" : ""} ${kunci && k !== otomatis ? "disabled" : ""}><span>${n}</span></label>`).join("")}</span></div>`;
        })
        .join("")}</div>
      <div class="form-2"><label class="isian"><span>Kru yang melayani</span><input class="inp" name="kru" maxlength="40" list="kru2-${esc(s.toko)}" autocomplete="off" value="${esc(kruSesi(s))}" placeholder="Nama kru"><datalist id="kru2-${esc(s.toko)}">${namaKru(s.toko).map((n) => `<option value="${esc(n)}">`).join("")}</datalist></label>
      <label class="isian"><span>Catatan untuk kru</span><input class="inp" name="catatan" maxlength="300" autocomplete="off" value="${esc(r?.catatan || "")}" placeholder="Satu hal yang perlu diperbaiki"></label></div>
      <div class="salah" role="alert"></div>
      <div class="aksi" style="margin:0"><button type="button" class="btn btn-garis" data-batal>Batal</button><button class="btn btn-utama">Simpan review</button></div></form>`;
    const f = $("form", el);
    const baca = () => Object.fromEntries(st.setelan.review.map((it) => [it.kode, $(`[name="i-${it.kode}"]:checked`, f)?.value || ""]));
    const skor = () => ($(".skor-besar", el).textContent = skorReview(baca(), st.setelan) ?? "-");
    f.onchange = skor;
    skor();
    $("[data-batal]", f).onclick = () => { suntingReview = false; review(); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const item = baca();
      const kurang = st.setelan.review.filter((it) => !item[it.kode]);
      const kru = f.kru.value.trim();
      const salah = $(".salah", f);
      salah.textContent = kurang.length ? `Belum dijawab: ${kurang.map((x) => x.nama).join(", ")}.` : !kru ? "Isi nama kru supaya skornya masuk ke orang yang tepat." : "";
      if (salah.textContent) return;
      try {
        const baru = await sibuk($(".btn-utama", f), "Menyimpan", () => st.data.simpanReview(s, { item, kru, catatan: f.catatan.value.trim() }));
        suntingReview = false;
        toast(`Review disimpan, skor ${baru.review.skor}.`, "ok");
        terapkan(baru);
      } catch (x) {
        salah.textContent = `Gagal disimpan: ${x.message}`;
      }
    };
    if (fokus === "review") {
      fokus = "";
      setTimeout(() => el.scrollIntoView({ block: "start" }), 160);
    }
  }

  /* ---------- riwayat ---------- */
  async function riwayat() {
    const el = $("#r-riwayat", d.isi);
    try {
      const lain = kenali(await st.data.riwayatKontak(s));
      if (!lain.length || !document.contains(el)) return;
      el.hidden = false;
      el.innerHTML = `<h3>${lain.some((x) => x.mulai > s.mulai) ? "Chat lain dari nomor ini" : "Chat sebelumnya dari nomor ini"}</h3><div class="daftar">${lain.map((x) => `<button class="baris" data-id="${esc(x.id)}"><span class="b1"><b>${esc(tglPendek(x.tanggal))}, ${jamTitik(x.mulai)}</b></span><span class="b2">${esc(x.teksAkhir)}</span><span class="b3">${hasilHtml(x)}</span></button>`).join("")}</div>`;
      $$("[data-id]", el).forEach((b) => (b.onclick = () => { const x = lain.find((y) => y.id === b.dataset.id); d.tutup(); bukaRincian(x, { saatUbah }); }));
    } catch {
      /* riwayat hanya pelengkap */
    }
  }
  // Bila ada chat baru saat panel terbuka, isi chat dan angkanya ikut diperbarui tanpa mengganggu isian.
  const lepas = dengar((apa) => {
    if (apa === "dasar") {
      // Isian yang sedang diketik tidak diganggu kecuali jenis nomor ini memang berubah.
      const baru = kenaliSatu(s);
      if (["jenis", "bagian", "sebabJenis"].every((k) => baru[k] === s[k])) return;
      s = baru;
      return gambar();
    }
    if (apa !== "sesi") return;
    const baru = st.sesi.find((x) => x.id === s.id);
    if (baru && jumlahPesan(baru) !== jumlahPesan(s)) {
      s = { ...s, ...baru };
      fakta();
      chat();
    }
  });
  gambar();
  chat();
  riwayat();
  return d;
}
