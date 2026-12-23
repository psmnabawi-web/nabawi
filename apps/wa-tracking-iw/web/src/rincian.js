// Panel rincian satu sesi: isi chat, tandai hasil, review chat, dan riwayat pelanggan.
import { $, $$, angka, dialog, durasi, esc, ikon, inisial, jamTitik, kapanKalimat, kelasToko, pil, rupiah, salin, sibuk, tanya, tgl, tglPendek, toast } from "./ui.js";
import { boleh, cariToko, dengar, namaToko, sekarang, st } from "./state.js";
import { TANDA, dalamSla, hitungSesi, kruSesi, menungguBalasan, namaAlasan, namaWaktu, nomorTersembunyi, skorReview, suhuSesi, tampilNomor, tandaSesi, wib } from "../../shared/engine.mjs";
import { HASIL, SUHU } from "../../shared/defaults.mjs";

const NAMA_TIPE = { foto: "Foto", video: "Video", suara: "Pesan suara", dokumen: "Dokumen", stiker: "Stiker", lokasi: "Lokasi", kontak: "Kontak", telepon: "Panggilan", katalog: "Katalog", pesanan: "Pesanan", lain: "Pesan lain" };

export const suhuHtml = (s) => {
  const k = suhuSesi(s);
  return `<span class="suhu"><i class="${k}"></i>${SUHU[k]}</span>`;
};
export function hasilHtml(s) {
  if (s.abaikan) return pil("Diabaikan");
  if (s.hasil === "closing") return pil("Closing", "baik");
  if (s.hasil === "tidak") return pil("Tidak closing");
  if (s.hasil === "bukan") return pil("Bukan calon pembeli");
  return s.indikasi && s.lead ? pil("Sepertinya closing", "awas") : pil("Belum ditandai", "awas");
}
/** Respon pertama yang mudah dibaca, dengan status target. */
export function responHtml(s) {
  if (!s.lead) return `<span class="redup-teks">Follow up toko</span>`;
  if (s.respon === null || s.respon === undefined) return s.menunggu ? `<span class="lama lewat">Belum dibalas</span>` : `<span class="redup-teks">Tidak perlu dibalas</span>`;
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
const namaKru = (toko) => [...new Set(st.sesi.filter((s) => s.toko === toko).map(kruSesi).filter(Boolean))].sort();

export function bukaRincian(awal, { fokus = "", saatUbah } = {}) {
  let s = { ...awal };
  const t = cariToko(s.toko) || { nama: s.toko, pendek: s.toko, warna: "#5A6781" };
  const nomor = tampilNomor(s.nomor);

  const d = dialog({
    samping: true,
    kepala: `<div class="kepala-orang ${kelasToko(t)}"><i>${esc(inisial(s.nama || "?"))}</i><div><h2>${esc(s.nama || "Tanpa nama")}</h2><p>${esc(nomor)} · ${esc(t.nama)}</p></div></div>`,
    isi: `<div class="rinci"><section id="r-fakta"></section><section id="r-chat"><div class="chat" tabindex="0" aria-label="Isi chat"><span class="hari">Memuat chat...</span></div>
      ${nomorTersembunyi(s.nomor) ? "" : `<div class="aksi" style="margin:0"><button class="btn btn-garis btn-kecil" data-salin>${ikon("salin", 16)}Salin nomor</button><a class="btn btn-garis btn-kecil" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(s.nomor)}">${ikon("luar", 16)}Buka di WhatsApp</a></div>`}</section>
      <section id="r-hasil"></section><section id="r-review"></section><section id="r-riwayat" hidden></section>
      <section id="r-abaikan"></section></div>`,
    saatTutup: () => lepas(),
  });
  const tombolSalin = $("[data-salin]", d.isi);
  if (tombolSalin) tombolSalin.onclick = () => salin(`+${s.nomor}`);

  const terapkan = (baru) => {
    s = { ...s, ...baru };
    const i = st.sesi.findIndex((x) => x.id === s.id);
    if (i >= 0) st.sesi[i] = { ...st.sesi[i], ...baru };
    saatUbah && saatUbah(s);
    fakta();
    hasil();
    review();
    abaikan();
  };

  /* ---------- fakta ---------- */
  function fakta() {
    const sla = dalamSla(s, st.setelan);
    const ketSla = !s.lead ? "Dimulai toko, tidak dihitung" : sla === null ? "Belum dibalas" : sla ? `Sesuai, paling lama ${st.setelan.slaMenit} menit` : `Lewat dari ${st.setelan.slaMenit} menit`;
    const tanda = tandaHtml(s, ["tunggu", "lama"]);
    $("#r-fakta", d.isi).innerHTML = `<dl class="fakta">
      <div><dt>Mulai</dt><dd>${esc(tgl(s.tanggal))}, ${jamTitik(s.mulai)}</dd></div>
      <div><dt>Respon pertama</dt><dd>${responHtml(s)}</dd></div>
      <div><dt>Target respon</dt><dd>${esc(ketSla)}</dd></div>
      <div><dt>Rata-rata balasan</dt><dd>${s.balasN ? durasi(s.balasTotal / s.balasN) : "-"}${s.balasN > 1 ? `<small class="kecil redup-teks" style="display:block;font-weight:400">Paling lama ${durasi(s.balasMaks)}</small>` : ""}</dd></div>
      <div><dt>Waktu masuk</dt><dd>${esc(namaWaktu(s.waktu, st.setelan))}</dd></div>
      <div><dt>Pelanggan</dt><dd>${s.kontakBaru ? "Nomor baru" : "Pernah chat"}</dd></div>
      <div><dt>Suhu</dt><dd>${suhuHtml(s)}</dd></div>
      <div><dt>Hasil</dt><dd>${hasilHtml(s)}</dd></div></dl>
      ${!s.dalamJam && s.lead ? `<p class="kecil redup-teks">Chat masuk di luar jam buka. Waktu respon baru dihitung sejak toko buka.</p>` : ""}
      ${s.alasanSuhu?.length || s.indikasiKet ? `<p class="kecil redup-teks">${s.alasanSuhu?.length ? `Label ${SUHU[s.suhu]} karena: ${esc(s.alasanSuhu.join(", "))}. ` : ""}${s.indikasiKet ? `Tanda closing dari ${esc(s.indikasiKet)}.` : ""}</p>` : ""}
      ${tanda ? `<div class="deret">${tanda}</div>` : ""}
      ${menungguBalasan(s, sekarang()) ? `<div class="peringatan">${ikon("balas", 20)}<p><b>Pelanggan menunggu balasan sejak ${kapanKalimat(s.menungguSejak, sekarang())}.</b> Balas lewat HP toko, aplikasi ini hanya membaca chat.</p></div>` : ""}`;
  }

  /* ---------- isi chat ---------- */
  let jumlah = 0;
  async function chat() {
    const kotak = $("#r-chat .chat", d.isi);
    try {
      const pesan = await st.data.ambilChat(s);
      if (!document.contains(kotak)) return;
      jumlah = (s.nMasuk || 0) + (s.nKeluar || 0);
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
          const balas = k.otomatis ? "Balasan otomatis, tidak dihitung · " : k.detik !== null && k.detik !== undefined ? `<b class="${k.detik > batas ? "lewat" : "tepat"}">Dibalas ${durasi(k.detik)}</b> · ` : "";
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
    if (!boleh("tandai")) return void (el.hidden = true);
    const ringkas = s.hasil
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
          <div class="aksi" style="margin:0">${s.hasil ? `<button type="button" class="btn btn-garis" data-hapus>Hapus tanda</button>` : ""}<button class="btn btn-utama">Simpan hasil</button></div>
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
    const bisa = boleh("review") && s.nKeluar > 0 && s.hasil !== "bukan" && !s.abaikan;
    if (!r && !bisa) return void (el.hidden = true);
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
    const otomatis = !s.lead ? "na" : sla ? "ya" : "tidak";
    const lama = r?.item || {};
    el.innerHTML = `<div class="kartu-kepala" style="margin:0"><div><h3>Review chat</h3><p>Jawab sesuai isi chat di atas.</p></div><span class="skor-besar" aria-live="polite">-</span></div>
      <form class="form" novalidate><div class="nilai-review">${st.setelan.review
        .map((it) => {
          const kunci = it.kode === "sla";
          const v = kunci ? otomatis : lama[it.kode];
          const op = [["ya", "Ya"], ["tidak", "Tidak"], ...(it.na || (kunci && otomatis === "na") ? [["na", "Tidak perlu"]] : [])];
          return `<div><span>${esc(it.nama)}<small>${kunci ? `Otomatis dari data: ${!s.lead ? "sesi dimulai toko" : s.respon === null || s.respon === undefined ? "belum dibalas" : durasi(s.respon)}` : esc(it.ket)}</small></span>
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

  /* ---------- riwayat dan abaikan ---------- */
  async function riwayat() {
    const el = $("#r-riwayat", d.isi);
    try {
      const lain = await st.data.riwayatKontak(s);
      if (!lain.length || !document.contains(el)) return;
      el.hidden = false;
      el.innerHTML = `<h3>Chat sebelumnya dari pelanggan ini</h3><div class="daftar">${lain.map((x) => `<button class="baris" data-id="${esc(x.id)}"><span class="b1"><b>${esc(tglPendek(x.tanggal))}, ${jamTitik(x.mulai)}</b></span><span class="b2">${esc(x.teksAkhir)}</span><span class="b3">${hasilHtml(x)}</span></button>`).join("")}</div>`;
      $$("[data-id]", el).forEach((b) => (b.onclick = () => { const x = lain.find((y) => y.id === b.dataset.id); d.tutup(); bukaRincian(x, { saatUbah }); }));
    } catch {
      /* riwayat hanya pelengkap */
    }
  }
  function abaikan() {
    const el = $("#r-abaikan", d.isi);
    if (!boleh("review")) return void (el.hidden = true);
    el.innerHTML = s.abaikan
      ? `<p class="redup-teks">Nomor ini diabaikan, jadi tidak masuk hitungan Leads.</p><div class="aksi" style="margin:0"><button class="btn btn-garis btn-kecil">Hitung lagi nomor ini</button></div>`
      : `<div class="aksi" style="margin:0"><button class="btn btn-teks">Selalu abaikan nomor ini</button></div><p class="kecil redup-teks">Untuk nomor internal, supplier, atau kurir. Chat berikutnya dari nomor ini tidak dihitung.</p>`;
    $("button", el).onclick = async () => {
      if (!s.abaikan && !(await tanya(`Semua chat dari ${s.nama || "nomor ini"} di ${namaToko(s.toko)} tidak lagi dihitung sebagai Leads. Bisa dibatalkan kapan saja.`, { judul: "Abaikan nomor ini", ya: "Abaikan" }))) return;
      try {
        const baru = await st.data.abaikanNomor(s, !s.abaikan);
        toast(baru.abaikan ? "Nomor diabaikan." : "Nomor dihitung lagi.", "ok");
        terapkan(baru);
      } catch (x) {
        toast(`Gagal: ${x.message}`, "galat");
      }
    };
  }

  // Bila ada chat baru saat panel terbuka, isi chat dan angkanya ikut diperbarui tanpa mengganggu isian.
  const lepas = dengar((apa) => {
    if (apa !== "sesi") return;
    const baru = st.sesi.find((x) => x.id === s.id);
    if (baru && (baru.nMasuk || 0) + (baru.nKeluar || 0) !== jumlah && jumlah) {
      s = { ...s, ...baru };
      fakta();
      chat();
    }
  });
  fakta();
  chat();
  hasil();
  review();
  abaikan();
  riwayat();
  return d;
}
