// WA Tracking Inti Warna: kerangka aplikasi, navigasi, pilih toko, dan langganan data.
import "./styles.css";
import { $, $$, dialog, esc, ikon, inisial, kelasToko, kosong, titik, toast } from "./ui.js";
import { akunToko, awalLive, bacaLokal, boleh, daftarArea, dengar, gantiKonteks, gelap, judulKonteks, kabari, kenali, pasangWarna, rapikanKonteks, sekarang, sesiKonteks, simpanLokal, st, tokoKonteks, tokoKu } from "./state.js";
import { menungguBalasan } from "../../shared/engine.mjs";
import { APP, PERAN, SETELAN_AWAL } from "../../shared/defaults.mjs";
import { lupakan } from "./muat.js";
import { bukaPanduan, sapaanPertama } from "./panduan.js";
import { beranda, putus } from "./halaman/beranda.js";
import { bukaLeads, leads } from "./halaman/leads.js";
import { review } from "./halaman/review.js";
import { dashboard } from "./halaman/dashboard.js";
import { penghubungHidup, whatsapp } from "./halaman/whatsapp.js";
import { tautkanToko } from "./halaman/tautkan.js";
import { nomor } from "./halaman/nomor.js";
import { toko } from "./halaman/toko.js";
import { pengguna } from "./halaman/pengguna.js";
import { pengaturan } from "./halaman/pengaturan.js";
import { audit } from "./halaman/audit.js";
import { akun, diPratinjau, pasangTema, temaAwal } from "./halaman/akun.js";
import { layarAdminPertama, layarMasuk, layarSandiAwal } from "./halaman/masuk.js";

const app = document.getElementById("app");
const MENU = [
  { kunci: "beranda", nama: "Beranda", ikon: "house", isi: beranda },
  { kunci: "leads", nama: "Leads & Chat", pendek: "Leads", ikon: "chat", isi: leads },
  { kunci: "review", nama: "Review Chat", pendek: "Review", ikon: "review", isi: review },
  { kunci: "dashboard", nama: "Dashboard", ikon: "dashboard", isi: dashboard, hak: "dashboard" },
  { kunci: "whatsapp", nama: "WhatsApp Toko", pendek: "WhatsApp", ikon: "hp", isi: whatsapp },
  { kunci: "nomor", nama: "Nomor Internal", ikon: "kontak", isi: nomor, hak: "kenali", kelola: true },
  { kunci: "toko", nama: "Toko", ikon: "toko", isi: toko, hak: "atur", kelola: true },
  { kunci: "pengguna", nama: "Pengguna", ikon: "orang", isi: pengguna, hak: "atur", kelola: true },
  { kunci: "pengaturan", nama: "Pengaturan", ikon: "atur", isi: pengaturan, hak: "atur", kelola: true },
  { kunci: "audit", nama: "Catatan Aktivitas", ikon: "riwayat", isi: audit, hak: "audit", kelola: true },
  { kunci: "akun", nama: "Akun Saya", ikon: "akun", isi: akun, sembunyi: true },
];
const MENU_TOKO = [{ kunci: "tautkan", nama: "Tautkan WhatsApp", isi: tautkanToko }];
const menuKu = () => (akunToko() ? MENU_TOKO : MENU.filter((m) => !m.hak || boleh(m.hak)));

let aktif = null; // halaman yang sedang terbuka: { kunci, alat }
let dasarSiap = false;
let lepasDasar = null;
let lepasData = [];
let kodeLama = "";

/* ---------- angka di kerangka ---------- */
const menunggu = (sesi = sesiKonteks()) => sesi.filter((s) => menungguBalasan(s, sekarang())).length;
const jumlahPutus = () => tokoKonteks().filter((t) => putus(t.kode)).length;

/* ---------- kerangka ---------- */
const tautMenu = (m) => `<a href="#${m.kunci}" data-menu="${m.kunci}">${ikon(m.ikon, 20)}<span>${esc(m.nama)}</span><span class="lencana" data-lencana="${m.kunci}" hidden></span></a>`;
const barisContoh = () =>
  st.data.mode === "contoh"
    ? `<div class="contoh"><span><b>Data contoh.</b> Semua isinya karangan.</span><label><span class="hanya-lebar">Lihat sebagai</span><select id="k-peran" aria-label="Lihat sebagai">${st.data.peranContoh().map((u) => `<option value="${esc(u.uid)}" ${u.uid === st.user.uid ? "selected" : ""}>${esc(u.nama)} (${esc(PERAN[u.peran])})</option>`).join("")}</select></label><button type="button" id="k-ulang">Ulang dari awal</button></div>`
    : "";
const barisLuring = () => `<div class="luring" id="k-luring" role="status" ${st.online ? "hidden" : ""}>${ikon("offline", 18)}<span>Tidak ada internet. Yang tampil adalah data terakhir.</span></div>`;
function pasangContoh() {
  if (st.data.mode !== "contoh") return;
  $("#k-peran").onchange = (e) => st.data.gantiPeranContoh(e.target.value, masuk);
  $("#k-ulang").onclick = () => { lupakan(); st.data.ulangContoh(masuk); };
}
/** Kerangka untuk akun toko: tanpa menu, karena yang dikerjakan hanya satu. */
function bangunToko() {
  app.innerHTML = `<div class="pita" aria-hidden="true"></div>
    <div class="utama halaman-toko">${barisContoh()}${barisLuring()}
      <header class="atas-toko"><span class="plat"><img src="./brand/logo-iw.png" alt="Inti Warna" width="640" height="240"></span>${st.data.mode === "contoh" ? "" : `<button class="btn btn-garis btn-kecil" id="k-keluar">${ikon("keluar", 16)}Keluar</button>`}</header>
      <main class="isi" id="isi"></main></div>`;
  const k = $("#k-keluar");
  if (k) k.onclick = () => st.data.keluar();
  pasangContoh();
  gambarKerangka();
}
function bangun() {
  if (akunToko()) return bangunToko();
  const punya = menuKu().filter((m) => !m.sembunyi);
  const kelola = punya.filter((m) => m.kelola);
  const bawah = ["beranda", "leads", "review", boleh("dashboard") ? "dashboard" : "whatsapp"].map((k) => MENU.find((m) => m.kunci === k));
  app.innerHTML = `<div class="pita" aria-hidden="true"></div>
    <div class="rangka" id="k-rangka" ${bacaLokal("sisi") === "tutup" ? 'data-sisi="tutup"' : ""}>
      <header class="atas"><button class="tbl-ikon hanya-meja" id="k-sisi" aria-controls="k-samping">${ikon("sisi", 20)}</button>
        <a class="merek" href="#beranda" aria-label="${esc(APP.nama)} ${esc(APP.klien)}, ke Beranda"><span class="plat"><img src="./brand/logo-iw.png" alt="${esc(APP.klien)}" width="640" height="240"></span><span class="merek-teks"><b>${esc(APP.nama)}</b><small>Pantau chat WhatsApp toko</small></span></a>
        <a class="merek-hp" href="#beranda" aria-label="${esc(APP.klien)}, ke Beranda"><img src="./brand/lambang.png" alt="" width="128" height="128"></a>
        <div class="atas-kanan"><button class="pilih-toko" id="k-toko"></button>
          <button class="tbl-ikon" id="k-lonceng">${ikon("lonceng", 20)}<span class="lencana" hidden></span></button>
          <button class="cari-menu hanya-meja" id="k-cari" aria-label="Cari menu atau toko">${ikon("cari", 17)}<span>Cari menu...</span><kbd>${/Mac|iPhone|iPad/.test(navigator.platform) ? "\u2318K" : "Ctrl K"}</kbd></button>
          ${diPratinjau() ? "" : `<button class="tbl-ikon hanya-lebar" id="k-tema"></button>`}
          <a class="avatar" href="#akun" id="k-akun"></a></div></header>
      <aside class="sisi" id="k-samping">
        <nav class="nav" aria-label="Menu utama"><span class="judul-nav">Menu</span>${punya.filter((m) => !m.kelola).map(tautMenu).join("")}${kelola.length ? `<span class="judul-nav">Kelola</span>${kelola.map(tautMenu).join("")}` : ""}</nav>
        <a class="sisi-bawah" href="#whatsapp" id="k-hub"></a></aside>
      <div class="utama">
        ${barisContoh()}
        ${barisLuring()}
        <main class="isi" id="isi"></main>
      </div></div>
    <nav class="bawah" aria-label="Menu">${bawah.map((m) => `<a href="#${m.kunci}" data-menu="${m.kunci}">${ikon(m.ikon, 22)}<span>${esc(m.pendek || m.nama)}</span><span class="lencana" data-lencana="${m.kunci}" hidden></span></a>`).join("")}<button type="button" id="k-menu">${ikon("menu", 22)}<span>Menu</span></button></nav>`;

  $("#k-toko").onclick = pilihToko;
  $("#k-lonceng").onclick = () => bukaLeads({ status: "menunggu", periode: "7" });
  $("#k-menu").onclick = menuHp;
  $("#k-cari").onclick = cariMenu;
  // Menu samping bisa disembunyikan supaya tabel dan grafik lebih lebar. Pilihannya diingat di perangkat ini.
  const sisi = $("#k-sisi");
  const tandaiSisi = () => {
    const tutup = $("#k-rangka").dataset.sisi === "tutup";
    sisi.setAttribute("aria-expanded", String(!tutup));
    sisi.setAttribute("aria-label", tutup ? "Tampilkan menu samping" : "Sembunyikan menu samping");
    sisi.title = tutup ? "Tampilkan menu samping" : "Sembunyikan menu samping";
  };
  sisi.onclick = () => {
    const r = $("#k-rangka");
    const tutup = r.dataset.sisi !== "tutup";
    if (tutup) r.dataset.sisi = "tutup";
    else delete r.dataset.sisi;
    simpanLokal("sisi", tutup ? "tutup" : "buka");
    tandaiSisi();
  };
  tandaiSisi();
  const tema = $("#k-tema");
  if (tema) tema.onclick = () => pasangTema(gelap() ? "light" : "dark");
  pasangContoh();
  gambarKerangka();
}
function gambarKerangka() {
  if (!$("#k-luring")) return;
  $("#k-luring").hidden = st.online;
  const daftar = tokoKu();
  const pilih = tokoKonteks();
  const sebagian = pilih.length < daftar.length;
  // Pita: satu warna untuk setiap toko. Toko yang sedang dibuka melebar.
  $(".pita").innerHTML = daftar.map((t) => `<i class="${kelasToko(t)}${sebagian && pilih.includes(t) ? " aktif" : ""}"></i>`).join("");
  const b = $("#k-toko");
  if (!b) return; // kerangka akun toko tidak punya menu dan lencana
  b.innerHTML = `<i class="pilih-ikon">${ikon("toko", 17)}</i><span class="pilih-teks"><small>Toko</small><b>${esc(judulKonteks())}</b></span>${daftar.length > 1 ? ikon("bawah", 16) : ""}`;
  b.disabled = daftar.length < 2;
  b.setAttribute("aria-label", daftar.length > 1 ? `Ganti toko, sekarang ${judulKonteks()}` : judulKonteks());
  const n = menunggu();
  const mati = jumlahPutus();
  const lencana = (el, v) => { el.hidden = !v; el.textContent = v > 99 ? "99+" : v; };
  const l = $("#k-lonceng");
  lencana($(".lencana", l), n);
  l.setAttribute("aria-label", n ? `${n} chat menunggu balasan` : "Tidak ada chat yang menunggu balasan");
  $$('[data-lencana="beranda"]').forEach((x) => lencana(x, 0));
  $$('[data-lencana="leads"]').forEach((x) => lencana(x, n));
  $$('[data-lencana="whatsapp"]').forEach((x) => lencana(x, mati));
  const a = $("#k-akun");
  a.textContent = inisial(st.user.nama);
  a.setAttribute("aria-label", `Akun ${st.user.nama}`);
  a.title = `${st.user.nama}, ${PERAN[st.user.peran]}`;
  const tema = $("#k-tema");
  if (tema) {
    tema.innerHTML = ikon(gelap() ? "matahari" : "bulan", 20);
    tema.setAttribute("aria-label", gelap() ? "Ganti ke tampilan terang" : "Ganti ke tampilan gelap");
  }
  const hidup = penghubungHidup();
  const siap = pilih.length - mati;
  $("#k-hub").innerHTML = `<span class="hidup"><i class="sinyal ${hidup ? "" : "mati"}"></i>${hidup ? "Penghubung menyala" : "Penghubung tidak menyala"}</span><span>${siap} dari ${pilih.length} toko tersambung</span>`;
  tandaiMenu();
}
function tandaiMenu() {
  for (const x of $$("[data-menu]")) {
    if (x.dataset.menu === aktif?.kunci) x.setAttribute("aria-current", "page");
    else x.removeAttribute("aria-current");
  }
  const m = $("#k-menu");
  if (!m) return;
  if (aktif && !$(`.bawah [data-menu="${aktif.kunci}"]`)) m.setAttribute("aria-current", "page");
  else m.removeAttribute("aria-current");
}

/* ---------- pilih toko dan menu HP ---------- */
function pilihToko() {
  const daftar = tokoKu();
  const per = new Map();
  for (const s of st.sesi) if (menungguBalasan(s, sekarang())) per.set(s.toko, (per.get(s.toko) || 0) + 1);
  const total = daftar.reduce((a, t) => a + (per.get(t.kode) || 0), 0);
  const ket = (n) => (n ? `${n} menunggu balasan` : "Terbalas semua");
  const kartu = (t) => `<button class="${kelasToko(t)}" data-pilih="${esc(t.kode)}" ${st.konteks === t.kode ? 'aria-current="true"' : ""}>${st.konteks === t.kode ? ikon("centangBulat", 20) : putus(t.kode) ? ikon("putus", 18) : ""}<span>${esc(t.pendek || t.nama)}</span><small>${ket(per.get(t.kode) || 0)}</small></button>`;
  const area = daftarArea(daftar);
  const tanpa = daftar.filter((t) => !t.area);
  const d = dialog({
    judul: "Pilih toko",
    lebar: "lebar",
    isi: `<div class="panel-toko"><button class="btn ${st.konteks === "ALL" ? "btn-utama" : "btn-garis"} btn-penuh" data-pilih="ALL">Semua toko (${daftar.length}), ${total} menunggu balasan</button>
      ${area.map((a) => {
        const isi = daftar.filter((t) => t.area === a);
        const k = `AREA:${a}`;
        return `<div class="judul-area"><h3>${esc(a)}</h3>${isi.length > 1 && isi.length < daftar.length ? `<button class="btn ${st.konteks === k ? "btn-utama" : "btn-garis"} btn-kecil" data-pilih="${esc(k)}">Buka ${isi.length} toko ini</button>` : ""}</div><div class="toko-daftar">${isi.map(kartu).join("")}</div>`;
      }).join("")}
      ${tanpa.length ? `${area.length ? `<div class="judul-area"><h3>Tanpa area</h3></div>` : ""}<div class="toko-daftar" ${area.length ? "" : 'style="margin-top:14px"'}>${tanpa.map(kartu).join("")}</div>` : ""}</div>`,
  });
  d.isi.onclick = (e) => {
    const b = e.target.closest("[data-pilih]");
    if (!b) return;
    d.tutup();
    gantiKonteks(b.dataset.pilih);
  };
}
function menuHp() {
  const isi = menuKu().filter((m) => m.sembunyi || !$(`.bawah [data-menu="${m.kunci}"]`));
  const hidup = penghubungHidup();
  const d = dialog({
    judul: "Menu",
    isi: `<nav class="nav-hp" aria-label="Menu lain">${isi.map((m) => `<a href="#${m.kunci}" ${aktif?.kunci === m.kunci ? 'aria-current="page"' : ""}>${ikon(m.ikon, 22)}<span>${esc(m.nama)}</span>${m.kunci === "whatsapp" && jumlahPutus() ? `<span class="lencana">${jumlahPutus()}</span>` : ""}</a>`).join("")}</nav>
      <p class="kecil redup-teks" style="margin-top:14px">${hidup ? "Penghubung menyala" : "Penghubung tidak menyala"}, ${tokoKonteks().length - jumlahPutus()} dari ${tokoKonteks().length} toko tersambung.</p>`,
  });
  d.isi.onclick = (e) => e.target.closest("a") && d.tutup();
}

/** Cari halaman atau toko dari mana saja: tombol di bilah atas, atau Ctrl+K. */
function cariMenu() {
  if ($("#c-kata")) return;
  const daftar = tokoKu();
  const butir = [
    ...menuKu().map((m) => ({ grup: "Halaman", nama: m.nama, ikon: m.ikon, ket: aktif?.kunci === m.kunci ? "Sedang dibuka" : m.kelola ? "Kelola" : "", pilih: () => (location.hash = m.kunci) })),
    ...(daftar.length > 1
      ? [
          { grup: "Toko", nama: `Semua toko (${daftar.length})`, ikon: "toko", ket: st.konteks === "ALL" ? "Sedang dibuka" : "", pilih: () => gantiKonteks("ALL") },
          ...daftar.map((t) => ({ grup: "Toko", nama: t.nama, lain: `${t.pendek || ""} ${t.area || ""} ${t.kode}`, toko: t, ket: st.konteks === t.kode ? "Sedang dibuka" : t.area || "", pilih: () => gantiKonteks(t.kode) })),
        ]
      : []),
    ...(diPratinjau() ? [] : [{ grup: "Lainnya", nama: gelap() ? "Ganti ke tampilan terang" : "Ganti ke tampilan gelap", ikon: gelap() ? "matahari" : "bulan", pilih: () => pasangTema(gelap() ? "light" : "dark") }]),
    { grup: "Lainnya", nama: "Cara pakai halaman ini", ikon: "buku", pilih: () => bukaPanduan(aktif?.kunci || "beranda") },
  ];
  const d = dialog({
    judul: "Cari menu",
    isi: `<div class="cari-kotak">${ikon("cari", 18)}<input class="inp" type="search" id="c-kata" placeholder="Ketik nama halaman atau toko" aria-label="Cari halaman atau toko" aria-controls="c-hasil" autocomplete="off" spellcheck="false" autofocus></div>
      <div class="cari-hasil" id="c-hasil" role="listbox" aria-label="Hasil pencarian"></div>
      <p class="cari-kaki hanya-lebar"><span><kbd>\u2191</kbd> <kbd>\u2193</kbd> pindah</span><span><kbd>Enter</kbd> buka</span><span><kbd>Esc</kbd> tutup</span></p>`,
  });
  let cocok = [];
  let pilih = 0;
  const gambar = () => {
    const kata = $("#c-kata", d.isi).value.trim().toLowerCase();
    cocok = butir.filter((b) => !kata || `${b.nama} ${b.lain || ""} ${b.grup}`.toLowerCase().includes(kata));
    pilih = Math.max(0, Math.min(pilih, cocok.length - 1));
    let grup = "";
    $("#c-hasil", d.isi).innerHTML = cocok.length
      ? cocok.map((b, i) => `${b.grup !== grup ? `<span class="alis">${esc((grup = b.grup))}</span>` : ""}<button type="button" role="option" data-i="${i}" aria-selected="${i === pilih}">${b.toko ? titik(b.toko) : ikon(b.ikon, 18)}<span>${esc(b.nama)}</span>${b.ket ? `<small>${esc(b.ket)}</small>` : ""}</button>`).join("")
      : `<p class="redup-teks" style="padding:10px">Tidak ada halaman atau toko yang cocok.</p>`;
    $('[aria-selected="true"]', d.isi)?.scrollIntoView({ block: "nearest" });
  };
  const jalankan = (i) => {
    const b = cocok[i];
    if (!b) return;
    d.tutup();
    b.pilih();
  };
  $("#c-kata", d.isi).oninput = () => { pilih = 0; gambar(); };
  d.isi.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!cocok.length) return;
      pilih = (pilih + (e.key === "ArrowDown" ? 1 : cocok.length - 1)) % cocok.length;
      gambar();
    }
    if (e.key === "Enter") { e.preventDefault(); jalankan(pilih); }
  };
  d.isi.onclick = (e) => {
    const b = e.target.closest("[data-i]");
    if (b) jalankan(Number(b.dataset.i));
  };
  gambar();
}

/* ---------- navigasi ---------- */
let kembali = false;
let giliran = 0;
async function rute() {
  if (kembali) return void (kembali = false);
  if (!st.user || !dasarSiap) return;
  const g = ++giliran;
  const [kunci, bagian = ""] = (location.hash.slice(1) || "beranda").split("/"); // misalnya #pengaturan/laporan
  const menu = menuKu();
  // Tautan untuk toko yang dibuka admin atau kepala toko mengarah ke menu WhatsApp Toko miliknya.
  const m = menu.find((x) => x.kunci === (kunci === "tautkan" && !akunToko() ? "whatsapp" : kunci)) || menu[0];
  if (aktif && aktif.kunci !== m.kunci && aktif.alat?.bolehPergi) {
    const izin = await aktif.alat.bolehPergi();
    if (g !== giliran) return;
    if (!izin) {
      kembali = true;
      location.hash = aktif.kunci;
      return;
    }
  }
  const pindah = aktif && aktif.kunci !== m.kunci;
  bukaHalaman(m, bagian);
  if (pindah) {
    scrollTo({ top: 0 });
    $("#isi").focus({ preventScroll: true });
  }
}
function bukaHalaman(m, bagian = "") {
  aktif?.alat?.tutup?.();
  // Setiap halaman mendapat wadah baru, supaya pendengar halaman sebelumnya ikut hilang.
  const wadah = document.createElement("main");
  wadah.className = "isi";
  wadah.id = "isi";
  wadah.tabIndex = -1;
  $("#isi").replaceWith(wadah);
  aktif = { kunci: m.kunci, alat: null };
  try {
    aktif.alat = m.isi.buka(wadah, bagian) || {};
  } catch (e) {
    console.error(e);
    wadah.innerHTML = kosong("Halaman gagal dibuka", e.message, `<button class="btn btn-garis" data-muat-ulang>Muat ulang</button>`);
  }
  document.title = `${m.isi.judul} | ${APP.nama} ${APP.klien}`;
  tandaiMenu();
}

/* ---------- data ---------- */
function langganan() {
  lepasData.forEach((f) => f());
  lepasData = [];
  const kode = tokoKu().map((t) => t.kode);
  kodeLama = kode.join();
  st.dariLive = awalLive();
  st.sesi = [];
  st.sesiSiap = !kode.length || akunToko();
  st.perangkat = {};
  st.laporan = null;
  if (!kode.length) return;
  if (!akunToko())
    lepasData.push(st.data.tontonSesi({ toko: kode, dari: st.dariLive, sampai: "9999-12-31" }, (sesi) => {
      st.sesi = kenali(sesi);
      st.sesiSiap = true;
      kabari("sesi");
    }));
  lepasData.push(
    st.data.tontonPerangkat(kode, ({ perangkat, penghubung }) => {
      if (perangkat) st.perangkat = perangkat;
      if (penghubung !== undefined) st.penghubung = penghubung;
      kabari("perangkat");
    }),
  );
  if (boleh("atur")) lepasData.push(st.data.tontonLaporan((x) => { st.laporan = x; kabari("laporan"); }));
}
function berhenti() {
  lepasDasar?.();
  lepasDasar = null;
  lepasData.forEach((f) => f());
  lepasData = [];
  aktif?.alat?.tutup?.();
  aktif = null;
  dasarSiap = false;
  st.sesi = [];
  lupakan();
  document.getElementById("akar-modal").innerHTML = "";
  document.body.classList.remove("ada-dialog");
}

/* ---------- masuk dan keluar ---------- */
function masuk(user) {
  const sama = st.user && dasarSiap && st.user.uid === user.uid && st.user.peran === user.peran && JSON.stringify(st.user.toko) === JSON.stringify(user.toko);
  const contohUlang = st.data.mode === "contoh";
  st.user = user;
  if (sama && !contohUlang) return gambarKerangka();
  berhenti();
  app.innerHTML = `<div class="boot"><img src="./brand/lambang.png" alt="" width="72" height="72"><p>Memuat data toko...</p></div>`;
  st.konteks = bacaLokal("konteks", "ALL");
  lepasDasar = st.data.tontonDasar(({ toko: daftar, setelan, internal }) => {
    st.toko = daftar;
    st.setelan = { ...structuredClone(SETELAN_AWAL), ...setelan };
    st.internal = internal;
    st.sesi = kenali(st.sesi);
    rapikanKonteks();
    pasangWarna();
    const kode = tokoKu().map((t) => t.kode).join();
    if (!dasarSiap) {
      dasarSiap = true;
      if (/^#mulai-/.test(location.hash)) location.hash = "beranda";
      langganan();
      bangun();
      if (!kode) {
        $("#isi").innerHTML = kosong("Belum ada toko untuk akun ini", "Minta admin mengatur toko Anda di menu Pengguna.");
        if (!boleh("atur")) return;
      }
      rute();
      if (!akunToko()) sapaanPertama();
      return;
    }
    if (kode !== kodeLama) langganan();
    kabari("dasar");
  });
}
function keluar(pesan = "") {
  berhenti();
  st.user = null;
  const m = location.hash.match(/^#mulai-([A-Za-z0-9_-]{16,80})$/);
  if (m) return layarAdminPertama(app, { buat: (d) => st.data.buatAdminPertama({ ...d, kode: m[1] }) });
  document.title = `${APP.nama} ${APP.klien}`;
  layarMasuk(app, { masuk: (u, s) => st.data.masuk(u, s), pesan, menautkan: /^#tautkan/.test(location.hash) });
}
function sandiAwal(user) {
  berhenti();
  st.user = user;
  layarSandiAwal(app, { user, simpan: (baru) => st.data.gantiSandiAwal(baru), keluar: () => st.data.keluar() });
}

// Beberapa data bisa gagal dibuka bersamaan dengan sebab yang sama: cukup satu pemberitahuan.
let galatLalu = { pesan: "", at: 0 };
function galat(pesan) {
  if (pesan === galatLalu.pesan && Date.now() - galatLalu.at < 15e3) return;
  galatLalu = { pesan, at: Date.now() };
  toast(pesan, "galat", 8000);
}

/* ---------- pendengar umum ---------- */
dengar((apa) => {
  if (!st.user || !dasarSiap) return;
  gambarKerangka();
  aktif?.alat?.perbarui?.(apa);
});
// Tautan admin pertama bisa ditempel di tab yang sudah menampilkan halaman login, jadi yang berubah hanya ujung alamatnya.
addEventListener("hashchange", () => (!st.user && /^#(mulai-|tautkan)/.test(location.hash) ? keluar() : rute()));
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "k") return;
  if (!st.user || !dasarSiap || akunToko() || !$("#k-cari")) return;
  e.preventDefault();
  cariMenu();
});
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-panduan]")) bukaPanduan(aktif?.kunci || "beranda");
  if (e.target.closest("[data-muat-ulang]")) location.reload();
});
for (const n of ["online", "offline"])
  addEventListener(n, () => {
    st.online = n === "online";
    kabari("online");
  });
const temaBerubah = () => {
  pasangWarna();
  kabari("tema");
};
new MutationObserver(temaBerubah).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", temaBerubah);
setInterval(() => {
  if (!st.user || !dasarSiap || document.hidden) return;
  if (st.dariLive !== awalLive()) {
    lupakan();
    langganan();
  }
  kabari("waktu");
}, 30e3);
document.addEventListener("visibilitychange", () => !document.hidden && st.user && dasarSiap && kabari("waktu"));

/* ---------- mulai ---------- */
async function mulai(awal = {}) {
  temaAwal();
  pasangWarna();
  try {
    if (__CONTOH__) st.data = (await import("./data/adaptor-contoh.js")).adaptorContoh();
    else st.data = await (await import("./data/adaptor-firebase.js")).adaptorFirebase();
    st.data.mulai({ masuk, keluar, sandiAwal, galat });
    if (awal.uid && st.data.gantiPeranContoh) queueMicrotask(() => st.data.gantiPeranContoh(awal.uid, masuk));
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="boot">${kosong("Aplikasi belum bisa dibuka", e.message, `<button class="btn btn-garis" data-muat-ulang>Coba lagi</button>`)}</div>`;
  }
}
// Di pratinjau Claude, halaman bisa berganti versi saat sedang dibuka. Peran yang dipilih ikut dibawa.
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ uid: st.user?.uid || "" }));
if (hot?.ready) hot.ready(mulai);
else mulai(hot?.data ?? {});
