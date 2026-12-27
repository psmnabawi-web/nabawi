// WhatsApp Toko: menautkan nomor WhatsApp setiap toko, seperti WhatsApp Web, dan memantau sambungannya.
import qrcode from "qrcode-generator";
import { $, dialog, esc, ikon, jamTitik, kapanKalimat, kelasToko, kepala, kosong, lamanya, pil, sibuk, tanya, toast } from "../ui.js";
import { boleh, dengar, sekarang, st, tokoKonteks } from "../state.js";
import { buatAkunToko, gantiSandiToko, petunjukToko } from "../akun-toko.js";
import { kabarLaporan } from "../kabar-laporan.js";
import { nomorSah, rapikanNomor, tampilNomor } from "../../../shared/engine.mjs";
import { STATUS_PERANGKAT } from "../../../shared/defaults.mjs";

export const JENIS = { tersambung: "baik", "tunggu-qr": "awas", "tunggu-kode": "awas", menyambung: "awas", "menyambung-ulang": "awas", belum: "", dikeluarkan: "bahaya", kendala: "bahaya" };
const status = (kode) => st.perangkat[kode]?.status || "belum";
const BATAS_HIDUP = 6 * 60e3;
export const penghubungHidup = () => !!st.penghubung?.at && sekarang() - st.penghubung.at < BATAS_HIDUP;

export const langkahQr = (hp) => [`Buka WhatsApp di ${hp}.`, "Pilih titik tiga (Android) atau Setelan (iPhone), lalu Perangkat tertaut.", "Ketuk Tautkan perangkat, lalu arahkan kamera ke QR ini."];
export const langkahKode = (hp) => [`Buka WhatsApp di ${hp}.`, "Pilih titik tiga (Android) atau Setelan (iPhone), lalu Perangkat tertaut.", "Ketuk Tautkan perangkat, pilih Tautkan dengan nomor telepon saja.", "Ketik kode di atas."];
export const langkah = (a) => `<ol class="langkah">${a.map((x) => `<li><span>${esc(x)}</span></li>`).join("")}</ol>`;

export function gambarQr(teks) {
  const q = qrcode(0, "L");
  q.addData(teks);
  q.make();
  return q.createSvgTag({ scalable: true, margin: 0 });
}

/** Kalimat dialog untuk nomor toko. Nomor pengirim laporan memakai dialog yang sama dengan kalimatnya sendiri, lihat laporan.js. */
const kalimatToko = (t) => ({
  hp: "HP toko",
  nomor: "Nomor WhatsApp toko",
  awal: "Pakai nomor WhatsApp milik toko, bukan nomor pribadi. Cukup sekali, setelah itu tersambung terus.",
  kecil: `Yang dibaca: chat 1 lawan 1, termasuk ${st.setelan.riwayatHari} hari terakhir, ditambah nama kontak dan daftar anggota grup untuk memisahkan customer dan internal. Isi chat grup dan status tidak dibaca. Aplikasi tidak mengirim pesan dari nomor toko dan tidak membuat centang biru.`,
  berhasil: `WhatsApp ${t.pendek || t.nama} tersambung`,
  lanjut: `Chat ${st.setelan.riwayatHari} hari terakhir sedang dibaca, butuh beberapa menit.`,
  tutup: "Selesai",
});

/** Dialog tautkan: pilih cara, tampilkan QR atau kode, lalu tunggu sampai tersambung. kata.sesudah() dijalankan setelah berhasil dan ditutup. */
export function tautkan(t, kata = kalimatToko(t)) {
  let lepasTaut = null;
  let cara = "";
  let selesai = false;
  let awal = ""; // keadaan waktu mulai menautkan, supaya galat percobaan sebelumnya tidak dikira galat yang sekarang
  const tanda = () => [st.perangkat[t.kode]?.status, st.perangkat[t.kode]?.sejak, st.perangkat[t.kode]?.galat].join("|");
  const d = dialog({
    kepala: `<div class="kepala-orang ${kelasToko(t)}"><i>${ikon("hp", 22)}</i><div><h2>Tautkan WhatsApp</h2><p>${esc(t.nama)}</p></div></div>`,
    saatTutup: () => {
      lepasTaut && lepasTaut();
      lepas();
      if (cara && !selesai) st.data.perintah("batal-taut", { toko: t.kode }).catch(() => {});
      if (selesai) kata.sesudah?.();
    },
  });
  function pilihCara() {
    d.isi.innerHTML = `<div class="form"><p>${esc(kata.awal)}</p>
      <div class="cara">
        <button class="cara-pilih" data-cara="qr">${ikon("qr", 28)}<span><b>Scan QR</b><small>Aplikasi ini dibuka di laptop atau HP lain, lalu ${esc(kata.hp)} memindai QR</small></span></button>
        <button class="cara-pilih" data-cara="kode">${ikon("tautan", 28)}<span><b>Pakai kode</b><small>Aplikasi ini dibuka di ${esc(kata.hp)} itu sendiri, lalu ketik 8 huruf kode di WhatsApp</small></span></button></div>
      <label class="isian" id="t-nomor" hidden><span>${esc(kata.nomor)}</span><input class="inp" inputmode="tel" autocomplete="off" placeholder="0812 3456 7890" maxlength="20"><small>Kode hanya berlaku untuk nomor ini.</small></label>
      <div class="salah" role="alert"></div>
      <div class="aksi" id="t-lanjut" hidden style="margin:0"><button class="btn btn-utama">Minta kode</button></div>
      <p class="kecil redup-teks">${esc(kata.kecil)}</p></div>`;
    $('[data-cara="qr"]', d.isi).onclick = () => mulai("qr");
    $('[data-cara="kode"]', d.isi).onclick = () => {
      $("#t-nomor", d.isi).hidden = $("#t-lanjut", d.isi).hidden = false;
      $("#t-nomor input", d.isi).focus();
    };
    $("#t-lanjut button", d.isi).onclick = () => {
      const n = rapikanNomor($("#t-nomor input", d.isi).value);
      if (!nomorSah(n)) return void ($(".salah", d.isi).textContent = "Nomor belum benar. Contoh: 0812 3456 7890.");
      mulai("kode", n);
    };
  }
  async function mulai(k, nomor) {
    cara = k;
    awal = tanda();
    d.isi.innerHTML = `<div class="form" id="t-isi">${tunggu("Menyiapkan tautan...")}</div>`;
    lepasTaut && lepasTaut();
    lepasTaut = st.data.tontonTaut(t.kode, (x) => {
      if (selesai || !cara) return;
      if (x?.qr) d.isi.innerHTML = `<div class="form"><div class="qr">${gambarQr(x.qr)}</div>${langkah(langkahQr(kata.hp))}<p class="kecil redup-teks">QR berganti sendiri setiap sekitar 20 detik. Biarkan halaman ini terbuka.</p></div>`;
      else if (x?.kode) d.isi.innerHTML = `<div class="form"><div class="kode-taut">${esc(x.kode.replace(/^(\w{4})(\w{4})$/, "$1-$2"))}</div>${langkah(langkahKode(kata.hp))}<p class="kecil redup-teks">Kode berlaku beberapa menit untuk ${esc(tampilNomor(nomor || ""))}.</p></div>`;
      else if (!["tunggu-qr", "tunggu-kode"].includes(status(t.kode))) d.isi.innerHTML = `<div class="form">${tunggu(status(t.kode) === "menyambung" ? `Menyambung ke WhatsApp. Biarkan WhatsApp di ${kata.hp} tetap terbuka...` : "Menyiapkan tautan...")}</div>`;
    });
    try {
      await st.data.perintah(k === "qr" ? "taut-qr" : "taut-kode", { toko: t.kode, nomor: nomor || "" });
    } catch (e) {
      cara = "";
      d.isi.innerHTML = `<div class="form">${kosong("Tautan gagal disiapkan", e.message, `<button class="btn btn-utama" data-lagi>Coba lagi</button>`)}</div>`;
      $("[data-lagi]", d.isi).onclick = pilihCara;
    }
  }
  const tunggu = (teks) => `<div class="kosong"><i class="putar besar"></i><b>${esc(teks)}</b></div>`;
  const lepas = dengar((apa) => {
    if (apa !== "perangkat" || !cara || selesai) return;
    const p = st.perangkat[t.kode] || {};
    if (p.status === "tersambung") {
      selesai = true;
      d.isi.innerHTML = `<div class="kosong">${ikon("centangBulat", 54, 1.6)}<b>${esc(kata.berhasil)}</b><p>${esc(tampilNomor(p.nomor))}. ${esc(kata.lanjut)}</p><button class="btn btn-utama" data-tutup>${esc(kata.tutup)}</button></div>`;
    } else if (["kendala", "dikeluarkan", "belum"].includes(p.status) && p.galat && tanda() !== awal) {
      cara = "";
      d.isi.innerHTML = `<div class="form">${kosong("Belum berhasil tersambung", p.galat, `<button class="btn btn-utama" data-lagi>Coba lagi</button>`)}</div>`;
      $("[data-lagi]", d.isi).onclick = pilihCara;
    }
  });
  pilihCara();
}

export const whatsapp = {
  judul: "WhatsApp Toko",
  buka(el) {
    const bisa = boleh("tautkan");
    el.innerHTML = `${kepala("WhatsApp Toko", "Satu nomor untuk setiap toko, ditautkan sekali seperti WhatsApp Web. Aplikasi hanya membaca chat, tidak pernah mengirim pesan dari nomor toko.")}
      <div id="w-hub"></div><div id="w-laporan"></div>${boleh("atur") ? `<section class="kartu" id="w-akun" hidden></section>` : ""}<div class="perangkat" id="w-daftar"></div>
      <section class="kartu"><details class="definisi"><summary>Yang perlu diketahui sebelum menautkan</summary><ul class="butir">
        <li>Isi chat disimpan ${st.setelan.retensiHari} hari lalu isinya dihapus otomatis. Angkanya tetap ada.</li>
        <li>HP toko perlu online paling lama setiap 14 hari. Lewat dari itu WhatsApp memutus semua perangkat tertaut.</li>
        <li>Satu nomor WhatsApp bisa punya paling banyak 4 perangkat tertaut. Aplikasi ini memakai satu.</li>
        <li>Sambungan memakai jalur WhatsApp Web, bukan API resmi WhatsApp Business. WhatsApp bisa memutusnya sewaktu-waktu, jadi jangan pakai nomor ini untuk kirim pesan massal.</li></ul></details></section>
      ${boleh("atur") ? `<p class="kecil redup-teks">Nomor untuk mengirim laporan ke grup bukan nomor toko, dan ditautkan terpisah di <a href="#pengaturan/laporan">Pengaturan, Laporan grup</a>.</p>` : ""}`;

    function gambar() {
      const now = sekarang();
      const daftar = tokoKonteks();
      const hidup = penghubungHidup();
      const siap = daftar.filter((t) => status(t.kode) === "tersambung").length;
      $("#w-hub", el).innerHTML = hidup
        ? `<div class="kabar">${pil("Penghubung menyala", "baik")}<p><b>${siap} dari ${daftar.length} toko tersambung.</b> Laporan terakhir penghubung ${kapanKalimat(st.penghubung.at, now)}.</p></div>`
        : `<div class="peringatan">${ikon("peringatan", 22)}<p>${st.penghubung?.at ? `<b>Penghubung WhatsApp tidak menyala.</b> Terakhir melapor ${kapanKalimat(st.penghubung.at, now)}. Chat baru belum tercatat dan toko belum bisa ditautkan. Chat yang tertunda dibaca lagi setelah penghubung menyala.` : `<b>Penghubung WhatsApp belum menyala.</b> Toko bisa ditautkan dan chat mulai tercatat setelah penghubung menyala.`}</p></div>`;
      $("#w-laporan", el).innerHTML = kabarLaporan(now);
      const fokus = document.activeElement?.dataset?.kunci;
      $("#w-daftar", el).innerHTML = daftar
        .map((t) => {
          const p = st.perangkat[t.kode] || { status: "belum" };
          const s = status(t.kode);
          const sepi = s === "tersambung" && p.terakhirPesan && now - p.terakhirPesan > 24 * 3600e3;
          const baris = [];
          if (p.nomor) baris.push(`<p><b>${esc(tampilNomor(p.nomor))}</b>${p.nama ? ` <span class="redup-teks">${esc(p.nama)}</span>` : ""}</p>`);
          if (s === "tersambung" && p.pastikanSampai) baris.push(`<p class="redup-teks">Baru ditautkan dari HP toko. Chatnya mulai dicatat setelah toko memastikan nomornya, paling lambat ${jamTitik(p.pastikanSampai)}.</p>`);
          else if (s === "tersambung") baris.push(`<p class="redup-teks">Tersambung ${p.sejak ? lamanya(now - p.sejak) : ""}. ${p.terakhirPesan ? `Chat terakhir ${kapanKalimat(p.terakhirPesan, now)}.` : "Belum ada chat masuk."}</p>`);
          else if (p.sejak && s !== "belum") baris.push(`<p class="redup-teks">Sejak ${kapanKalimat(p.sejak, now)}</p>`);
          if (sepi) baris.push(`<p class="teks-bahaya">Tidak ada chat lebih dari sehari. Periksa HP toko masih online.</p>`);
          if (p.galat && s !== "tersambung") baris.push(`<p class="teks-bahaya">${esc(p.galat)}</p>`);
          if (s === "belum") baris.push(`<p class="redup-teks">Nomor WhatsApp toko ini belum ditautkan.</p>`);
          const kunci = (x) => `data-kunci="${x}-${esc(t.kode)}" data-kode="${esc(t.kode)}"`;
          const tombol = [];
          if (bisa) {
            const mati = hidup ? "" : "disabled";
            if (["belum", "dikeluarkan", "kendala"].includes(s)) tombol.push(`<button class="btn btn-utama btn-kecil" data-aksi="taut" ${kunci("taut")} ${mati}>${ikon("tautan", 16)}Tautkan</button>`);
            if (["menyambung-ulang", "kendala"].includes(s)) tombol.push(`<button class="btn btn-garis btn-kecil" data-aksi="sambung" ${kunci("sambung")} ${mati}>${ikon("ulang", 16)}Sambung ulang</button>`);
            if (["tunggu-qr", "tunggu-kode", "menyambung"].includes(s)) tombol.push(`<button class="btn btn-garis btn-kecil" data-aksi="batal" ${kunci("batal")}>Batalkan</button>`);
            if (["tersambung", "menyambung-ulang"].includes(s)) tombol.push(`<button class="btn btn-teks merah" data-aksi="putus" ${kunci("putus")} ${mati}>Putuskan</button>`);
          }
          return `<article class="alat ${kelasToko(t)}"><div class="alat-atas"><b>${esc(t.nama)}</b>${ikon(s === "tersambung" ? "centangBulat" : "putus", 22)}</div>
            <div class="alat-isi"><p>${pil(STATUS_PERANGKAT[s] || s, JENIS[s])}</p>${baris.join("")}</div>${tombol.length ? `<div class="alat-bawah">${tombol.join("")}</div>` : ""}</article>`;
        })
        .join("");
      if (fokus) $(`[data-kunci="${CSS.escape(fokus)}"]`, el)?.focus({ preventScroll: true });
    }
    /* Akun toko: toko menautkan WhatsApp-nya sendiri, tanpa akun satu per satu. */
    let akun = null; // null = daftar penggunanya belum terbaca
    function gambarAkun() {
      const x = $("#w-akun", el);
      if (!x || !akun) return;
      x.hidden = false;
      const u = akun[0];
      x.innerHTML = u
        ? `<header class="kartu-kepala boleh-turun"><div><h2>Toko menautkan sendiri</h2><p>Akun toko <b>${esc(u.username)}</b>, dipakai bersama oleh semua toko. ${u.aktif === false ? "Sedang dimatikan, nyalakan di menu Pengguna." : u.masukTerakhir ? `Terakhir dipakai ${kapanKalimat(u.masukTerakhir, sekarang())}.` : "Belum pernah dipakai."}</p></div>
            <div class="deret"><button class="btn btn-garis btn-kecil" data-akun="petunjuk">${ikon("kirim", 16)}Petunjuk untuk toko</button><button class="btn btn-garis btn-kecil" data-akun="sandi">${ikon("kunci", 16)}Ganti kata sandi</button></div></header>`
        : `<header class="kartu-kepala boleh-turun"><div><h2>Biar toko menautkan sendiri</h2><p>Buat satu akun untuk semua toko, lalu kirim pesannya ke grup toko. Akun ini hanya bisa menautkan WhatsApp, tidak bisa membuka chat, leads, dan angka.</p></div>
            <button class="btn btn-utama" data-akun="buat">Buat akun toko</button></header>`;
    }
    const lepasAkun = boleh("atur") ? st.data.tontonPengguna((x) => { akun = x.filter((u) => u.peran === "penaut").sort((a, b) => (b.aktif !== false) - (a.aktif !== false)); gambarAkun(); }) : null;
    el.onclick = async (e) => {
      const a = e.target.closest("[data-akun]")?.dataset.akun;
      if (a === "buat") return buatAkunToko();
      if (a === "petunjuk") return petunjukToko({ username: akun[0].username });
      if (a === "sandi") return gantiSandiToko(akun[0]);
      const b = e.target.closest("[data-aksi]");
      if (!b) return;
      const t = tokoKonteks().find((x) => x.kode === b.dataset.kode);
      if (!t) return;
      const nama = t.pendek || t.nama;
      if (b.dataset.aksi === "taut") return tautkan(t);
      if (b.dataset.aksi === "putus" && !(await tanya(`WhatsApp ${nama} dilepas dari aplikasi. Chat berikutnya tidak tercatat sampai ditautkan lagi. Chat dan angka yang sudah tersimpan tetap ada.`, { judul: "Putuskan WhatsApp", ya: "Putuskan", bahaya: true }))) return;
      const perintah = { sambung: "sambung", putus: "putus", batal: "batal-taut" }[b.dataset.aksi];
      try {
        await sibuk(b, "Memproses", () => st.data.perintah(perintah, { toko: t.kode }));
        toast(b.dataset.aksi === "putus" ? `WhatsApp ${nama} dilepas.` : b.dataset.aksi === "sambung" ? `${nama} sedang disambungkan lagi.` : "Tautan dibatalkan.", "ok");
      } catch (x) {
        toast(`Gagal: ${x.message}`, "galat");
      }
    };
    gambar();
    return {
      perbarui(apa) {
        if (["perangkat", "konteks", "dasar", "laporan", "waktu"].includes(apa)) gambar();
        if (apa === "waktu") gambarAkun();
      },
      tutup: () => lepasAkun?.(),
    };
  },
};
