// Halaman akun toko: satu akun dipakai di HP semua toko, gunanya hanya menautkan WhatsApp. Pilih toko, tautkan, pastikan nomornya, selesai.
// Yang tampil selalu dibaca dari status di database. Jadi kalau HP memuat ulang halaman ini waktu orangnya pindah ke WhatsApp,
// langkahnya berlanjut dari tempat yang sama.
import { $, esc, ikon, kelasToko, kosong, salin, sibuk, toast } from "../ui.js";
import { bacaLokal, cariToko, pasangWarna, sekarang, simpanLokal, st, tokoKu } from "../state.js";
import { gambarQr, langkah, langkahKode, langkahQr, penghubungHidup } from "./whatsapp.js";
import { nomorSah, rapikanNomor, tampilNomor, tokoLainDiNama } from "../../../shared/engine.mjs";

const HP = "HP toko";
const MILIKKU = 15 * 60e3;
const status = (kode) => st.perangkat[kode]?.status || "belum";

/* ---------- tautan yang dimulai dari HP ini ---------- */
// Akunnya dipakai banyak HP. Kode, QR, dan pertanyaan "benar nomor ini?" hanya untuk HP yang memulai tautannya.
const kunciLokal = () => `tautanku-${st.data.mode}`;
let ingatan = null; // cadangan bila penyimpanan di HP dimatikan
const tautanku = (kode) => {
  const x = ingatan || bacaLokal(kunciLokal());
  return x && x.kode === kode && sekarang() - x.at < MILIKKU ? x : null;
};
const ingat = (x) => {
  ingatan = x;
  simpanLokal(kunciLokal(), x);
};

/** Langkah yang sedang berjalan untuk toko ini, dilihat dari HP ini. */
function tahap(kode) {
  const p = st.perangkat[kode] || {};
  const s = status(kode);
  if (s === "tersambung") return tautanku(kode) && p.pastikanSampai ? "pastikan" : "selesai";
  if (["tunggu-qr", "tunggu-kode", "menyambung"].includes(s)) return tautanku(kode) ? "menautkan" : "orang-lain";
  if (["menyambung-ulang", "kendala"].includes(s)) return "terputus";
  return "mulai";
}

/* ---------- pilih toko ---------- */
const KET = { selesai: "Sudah tersambung", pastikan: "Sudah tersambung", menautkan: "Sedang ditautkan", "orang-lain": "Sedang ditautkan", terputus: "Sedang terputus", mulai: "Belum ditautkan" };
function daftarToko(el, tidakAda) {
  let lama = "";
  function gambar() {
    const semua = tokoKu();
    const belum = semua.filter((t) => tahap(t.kode) === "mulai").length;
    const isi = `<div><h1>Pilih toko Anda</h1><p class="redup-teks" style="margin-top:6px">${belum || !semua.length ? "Setiap toko menautkan nomor WhatsApp-nya sendiri, cukup sekali." : "Semua toko sudah ditautkan. Tidak ada yang perlu dikerjakan lagi."}</p></div>
      ${tidakAda ? `<div class="peringatan">${ikon("peringatan", 22)}<p>Toko di tautan itu tidak ditemukan. Pilih dari daftar ini.</p></div>` : ""}
      <div class="toko-daftar pilih-besar">${semua.map((t) => {
        const x = tahap(t.kode);
        return `<button class="${kelasToko(t)}" data-toko="${esc(t.kode)}">${["selesai", "pastikan"].includes(x) ? ikon("centangBulat", 22) : x === "terputus" ? ikon("putus", 20) : ""}<span>${esc(t.nama)}</span><small>${KET[x]}</small></button>`;
      }).join("") || kosong("Belum ada toko", "Minta admin menambahkannya di menu Toko.")}</div>`;
    if (isi === lama) return;
    lama = isi;
    const fokus = document.activeElement?.dataset?.toko;
    el.innerHTML = isi;
    if (fokus) $(`[data-toko="${CSS.escape(fokus)}"]`, el)?.focus({ preventScroll: true });
  }
  el.onclick = (e) => {
    const b = e.target.closest("[data-toko]");
    if (b) location.hash = `tautkan/${b.dataset.toko}`;
  };
  gambar();
  return { perbarui: gambar };
}

/* ---------- satu toko ---------- */
function satuToko(el, t) {
  const nama = esc(t.nama);
  let cara = matchMedia("(pointer: coarse)").matches ? "kode" : "qr"; // di HP biasanya halaman ini dibuka di HP toko itu sendiri
  let menunggu = ""; // perintah sedang dikirim
  let salah = "";
  let taut = null; // isi wtTaut: { qr } atau { kode }
  let lepasTaut = null;
  let terakhir = "";
  let sudahLama = false; // status toko biasanya datang kurang dari satu detik. Bila tidak, halamannya tetap dibuka
  const jam = setTimeout(() => { sudahLama = true; gambar(); }, 4000);

  el.innerHTML = `<div class="toko-besar ${kelasToko(t)}"><div><small>WhatsApp untuk toko</small><h1>${nama}</h1></div><a class="btn" href="#tautkan" id="g-ganti">Ganti toko</a></div><section class="kartu" id="g-isi" aria-live="polite"></section>`;
  const isi = $("#g-isi", el);

  const tunggu = (teks) => `<div class="kosong"><i class="putar besar"></i><b>${esc(teks)}</b></div>`;
  const nomorDari = (p) => `<p class="nomor-besar">${esc(tampilNomor(p.nomor))}</p>${p.nama ? `<p class="redup-teks">Nama di WhatsApp: ${esc(p.nama)}</p>` : ""}`;

  const LAYAR = {
    mulai: (p) => {
      const galat = salah || (tautanku(t.kode) || p.status === "dikeluarkan" ? p.galat : "");
      const mati = penghubungHidup() ? "" : "disabled";
      const kode = cara === "kode";
      return `<form class="form" novalidate>
        ${mati ? `<div class="peringatan">${ikon("peringatan", 22)}<p>Penghubung WhatsApp sedang tidak menyala. Coba lagi beberapa menit lagi.</p></div>` : ""}
        ${galat ? `<div class="peringatan" role="alert">${ikon("peringatan", 22)}<p>${esc(galat)}</p></div>` : ""}
        ${kode ? `<label class="isian"><span>Nomor WhatsApp toko</span><input class="inp" name="nomor" inputmode="tel" autocomplete="off" placeholder="0812 3456 7890" maxlength="20" value="${esc(tampilNomor(tautanku(t.kode)?.nomor || "").replace(/^-$/, ""))}"><small>Nomor yang dipakai di HP toko, bukan nomor pribadi</small></label><div class="salah" role="alert"></div>`
          : `<p>HP toko akan memindai QR di layar ini, sama seperti membuka WhatsApp Web.</p>`}
        <button class="btn btn-utama btn-penuh" ${mati}>${kode ? "Minta kode" : `${ikon("qr", 20)}Tampilkan QR`}</button>
        <button type="button" class="btn btn-teks" data-cara>${kode ? "Halaman ini dibuka di laptop? Pakai QR" : "Halaman ini dibuka di HP toko? Pakai kode"}</button>
        <p class="kecil redup-teks">Yang dibaca aplikasi: chat 1 lawan 1 di nomor ini termasuk chat lama, nama kontak, dan daftar anggota grup. Isi chat grup dan status tidak dibaca. Aplikasi tidak pernah mengirim pesan dari nomor toko.</p></form>`;
    },
    menautkan: () => {
      const batal = `<button class="btn btn-garis btn-penuh" data-batal>Batalkan</button>`;
      if (taut?.kode)
        return `<div class="form"><div class="kode-taut">${esc(taut.kode.replace(/^(\w{4})-?(\w{4})$/, "$1-$2"))}</div><button class="btn btn-garis btn-penuh" data-salin>${ikon("salin", 18)}Salin kode</button>
          ${langkah([...langkahKode(HP), "Kembali ke halaman ini untuk memastikan nomornya."])}
          <p class="kecil redup-teks">Kalau HP toko menampilkan notifikasi dari WhatsApp untuk memasukkan kode, ketuk saja notifikasi itu. Kode berlaku sekitar 2 menit${tautanku(t.kode)?.nomor ? ` untuk ${esc(tampilNomor(tautanku(t.kode).nomor))}` : ""}. Kalau habis, minta lagi.</p>${batal}</div>`;
      if (taut?.qr) return `<div class="form"><div class="qr">${gambarQr(taut.qr)}</div>${langkah(langkahQr(HP))}<p class="kecil redup-teks">QR berganti sendiri setiap sekitar 20 detik. Biarkan halaman ini terbuka.</p>${batal}</div>`;
      return `<div class="form">${tunggu(status(t.kode) === "menyambung" ? `Menyambung ke WhatsApp. Biarkan WhatsApp di ${HP} tetap terbuka...` : "Menyiapkan tautan...")}${batal}</div>`;
    },
    "orang-lain": () => `<div class="form">${kosong(`${t.nama} sedang ditautkan di HP lain`, "Kalau itu bukan teman satu toko Anda, periksa lagi nama tokonya. Kalau tidak ada yang sedang menautkan, mulai lagi dari HP ini.")}
      <a class="btn btn-utama btn-penuh" href="#tautkan">Pilih toko lain</a><button class="btn btn-garis btn-penuh" data-ulang>Mulai lagi dari HP ini</button></div>`,
    pastikan: (p) => {
      const lain = tokoLainDiNama(p.nama, t, tokoKu());
      return `<div class="form"><div class="kosong rapat">${ikon("centangBulat", 48, 1.6)}<b>Tersambung dengan nomor ini</b>${nomorDari(p)}</div>
        ${lain ? `<div class="peringatan" role="alert">${ikon("peringatan", 22)}<p><b>Periksa dulu.</b> Nama di WhatsApp ini menyebut ${esc(lain.nama)}, sedangkan yang ditautkan ${nama}.</p></div>` : ""}
        <p class="tanya-toko">Benar ini nomor WhatsApp <b>${nama}</b>?</p>
        <button class="btn ${lain ? "btn-garis" : "btn-utama"} btn-penuh" data-benar>Ya, benar</button><button class="btn ${lain ? "btn-bahaya" : "btn-garis"} btn-penuh" data-salah>Salah toko, lepaskan</button></div>`;
    },
    selesai: (p) => `<div class="form"><div class="kosong rapat">${ikon("centangBulat", 54, 1.6)}<b>${nama} sudah tersambung</b>${nomorDari(p)}</div>
      <p>Selesai. Tidak ada yang perlu dikerjakan lagi, ringkasan chat semua toko masuk sendiri ke grup.</p>
      <ul class="butir"><li>Jangan hapus WA Tracking IW dari Perangkat tertaut di HP toko.</li><li>HP toko harus online paling lama setiap 14 hari, supaya WhatsApp tidak memutusnya.</li><li>Bukan nomor toko Anda? Beri tahu admin.</li></ul>
      ${st.data.mode === "contoh" ? "" : `<button class="btn btn-garis btn-penuh" data-keluar>${ikon("keluar", 18)}Keluar dari akun ini</button>`}</div>`,
    terputus: (p) => `<div class="form"><div class="kosong rapat putus">${ikon("putus", 48, 1.6)}<b>WhatsApp ${nama} sedang terputus</b>${p.nomor ? nomorDari(p) : ""}</div>
      <p>Nomornya sudah ditautkan, jadi tidak perlu ditautkan lagi. Pastikan HP toko menyala dan ada internet.</p>
      ${salah ? `<div class="peringatan" role="alert">${ikon("peringatan", 22)}<p>${esc(salah)}</p></div>` : ""}<button class="btn btn-utama btn-penuh" data-sambung ${penghubungHidup() ? "" : "disabled"}>${ikon("ulang", 18)}Sambung ulang</button></div>`,
  };

  function gambar() {
    const p = st.perangkat[t.kode] || {};
    const x = tahap(t.kode);
    if (x === "menautkan" && !lepasTaut) lepasTaut = st.data.tontonTaut(t.kode, (y) => { taut = y; gambar(); });
    if (x !== "menautkan" && lepasTaut) {
      lepasTaut();
      lepasTaut = taut = null;
    }
    if (!st.penghubung && !sudahLama) return void (isi.innerHTML = tunggu("Memeriksa toko..."));
    const layar = menunggu && x !== "menautkan" ? "menunggu" : x;
    $("#g-ganti", el).hidden = layar === "menunggu" || ["menautkan", "pastikan"].includes(x);
    // Hanya digambar ulang bila ada yang berubah, supaya nomor yang sedang diketik tidak hilang.
    const kini = [layar, menunggu, salah, cara, p.status, p.galat, p.nomor, p.nama, taut?.kode, taut?.qr, penghubungHidup()].join("|");
    if (kini === terakhir) return;
    terakhir = kini;
    isi.innerHTML = layar === "menunggu" ? tunggu(menunggu) : LAYAR[layar](p);
  }
  async function suruh(jenis, data, teks) {
    menunggu = teks;
    salah = "";
    gambar();
    try {
      await st.data.perintah(jenis, { toko: t.kode, ...data });
      return true;
    } catch (e) {
      salah = e.message;
      return false;
    } finally {
      menunggu = "";
      gambar();
    }
  }
  async function mulai(nomor = "") {
    ingat({ kode: t.kode, nomor, at: sekarang() });
    if (await suruh(nomor ? "taut-kode" : "taut-qr", { nomor }, "Menyiapkan tautan...")) return;
    ingat(null);
    gambar();
  }

  isi.addEventListener("submit", (e) => {
    e.preventDefault();
    if (cara === "qr") return mulai();
    const n = rapikanNomor(e.target.nomor.value);
    if (!nomorSah(n)) return void ($(".salah", isi).textContent = "Nomor belum benar. Contoh: 0812 3456 7890.");
    mulai(n);
  });
  isi.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if ("cara" in d) {
      cara = cara === "kode" ? "qr" : "kode";
      gambar();
      if (cara === "kode") $('[name="nomor"]', isi)?.focus();
    }
    if ("salin" in d) salin(taut.kode);
    if ("ulang" in d) suruh("batal-taut", {}, "Menghentikan yang lama...");
    if ("batal" in d) {
      await sibuk(b, "Membatalkan", () => st.data.perintah("batal-taut", { toko: t.kode })).catch((x) => toast(x.message, "galat"));
      ingat(null);
      gambar();
    }
    if ("sambung" in d) suruh("sambung", {}, "Menyambungkan lagi...");
    if ("keluar" in d) st.data.keluar();
    if ("benar" in d)
      try {
        await sibuk(b, "Menyimpan", () => st.data.perintah("taut-benar", { toko: t.kode }));
        ingat(null);
        gambar();
      } catch (x) {
        toast(x.message, "galat", 6000);
      }
    if ("salah" in d)
      try {
        await sibuk(b, "Melepaskan", () => st.data.perintah("taut-salah", { toko: t.kode }));
        ingat(null);
        toast("Nomor itu sudah dilepas. Sekarang pilih toko yang benar.", "ok", 6000);
        location.hash = "tautkan";
      } catch (x) {
        toast(x.message, "galat", 6000);
      }
  });

  gambar();
  return {
    perbarui: gambar,
    tutup() {
      clearTimeout(jam);
      lepasTaut?.();
      // Pindah halaman di tengah menautkan sama dengan membatalkan. Halaman yang dimuat ulang tidak lewat sini, jadi tautannya tetap jalan.
      if (tahap(t.kode) === "menautkan") {
        ingat(null);
        st.data.perintah("batal-taut", { toko: t.kode }).catch(() => {});
      }
    },
  };
}

export const tautkanToko = {
  judul: "Tautkan WhatsApp",
  /** bagian = kode toko dari tautan yang dibagikan, misalnya #tautkan/ARIFIN */
  buka(el, bagian = "") {
    const kode = bagian.toUpperCase();
    const t = tokoKu().find((x) => x.kode === kode) || null;
    st.konteks = t && cariToko(t.kode) ? t.kode : "ALL"; // warna halaman mengikuti tokonya
    pasangWarna();
    scrollTo({ top: 0 });
    return t ? satuToko(el, t) : daftarToko(el, !!kode);
  },
};
