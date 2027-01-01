// Pengguna: akun login setiap orang, perannya, dan toko yang boleh dilihat.
import { $, $$, dialog, esc, ikon, inisial, kapanKalimat, kepala, kosong, pil, pilihFile, salin, sibuk, tanya, titik, toast } from "../ui.js";
import { cariToko, daftarArea, namaToko, sekarang, st } from "../state.js";
import { buatAkunToko, gantiSandiToko } from "../akun-toko.js";
import { KET_PERAN, PERAN, POLA } from "../../../shared/defaults.mjs";

const URUT = ["admin", "manager", "leader", "staff"]; // akun toko dibuat lewat tombolnya sendiri, karena dipakai bersama dan tidak terikat ke satu toko
const urutan = (peran) => [...URUT, "penaut"].indexOf(peran);
const satuToko = (peran) => peran === "leader" || peran === "staff";
export function sandiAcak() {
  const huruf = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = crypto.getRandomValues(new Uint32Array(10));
  return [...a].map((n) => huruf[n % huruf.length]).join("");
}
export const cakupan = (u) => (u.peran === "penaut" ? "Semua toko, hanya menautkan" : u.toko === "ALL" ? "Semua toko" : u.area ? `${u.area} (${(u.toko || []).length} toko)` : (u.toko || []).map(namaToko).join(", ") || "Belum ada toko");
/** Periksa satu pengguna. Dipakai formulir dan impor Excel, jadi aturannya sama. */
export function periksaPengguna(d, { baru = true, pakai = new Set() } = {}) {
  if (!d.nama) return "Nama wajib diisi.";
  if (!PERAN[d.peran]) return "Peran tidak dikenal.";
  if (baru && !POLA.username.test(d.username)) return "Username 3 sampai 30 huruf kecil, angka, titik, atau garis bawah.";
  if (baru && pakai.has(d.username)) return `Username ${d.username} sudah dipakai.`;
  if (baru && String(d.sandi || "").length < 8) return "Kata sandi awal minimal 8 karakter.";
  if (d.peran === "penaut") return baru ? "Akun toko dibuat lewat tombol Buat akun toko." : "";
  if (d.toko !== "ALL" && !(d.toko || []).length) return "Pilih minimal satu toko.";
  if (satuToko(d.peran) && (d.toko === "ALL" || d.toko.length !== 1)) return `${PERAN[d.peran]} hanya untuk satu toko.`;
  return "";
}

function sunting(u) {
  const baru = !u;
  const sendiri = u && u.uid === st.user.uid;
  const bersama = u?.peran === "penaut";
  const t = u || { nama: "", username: "", peran: "staff", toko: [], area: "", aktif: true };
  const semua = st.toko.filter((x) => x.aktif !== false);
  const d = dialog({
    judul: baru ? "Tambah pengguna" : `Ubah ${t.nama}`,
    lebar: "lebar",
    isi: `<form class="form" novalidate><div class="form-2">
        <label class="isian"><span>Nama</span><input class="inp" name="nama" maxlength="40" value="${esc(t.nama)}" autocomplete="off" ${baru ? "autofocus" : ""}></label>
        <label class="isian"><span>Username</span><input class="inp" name="username" maxlength="30" value="${esc(t.username)}" autocomplete="off" autocapitalize="none" spellcheck="false" ${baru ? "" : "disabled"}><small>${baru ? "Huruf kecil, dipakai untuk masuk" : "Username tidak bisa diganti"}</small></label>
        ${baru ? `<label class="isian"><span>Kata sandi awal</span><input class="inp" name="sandi" autocomplete="new-password" value="${sandiAcak()}"><small>Berikan ke orangnya. Saat pertama masuk ia wajib menggantinya</small></label>` : ""}</div>
      <div class="isian"><span>Peran</span><div class="pilihan tegak" role="radiogroup" aria-label="Peran">${(bersama ? ["penaut"] : URUT).map((k) => `<label><input type="radio" name="peran" value="${k}" ${t.peran === k ? "checked" : ""} ${sendiri && k !== t.peran ? "disabled" : ""}><span><b>${PERAN[k]}</b><small>${esc(KET_PERAN[k])}</small></span></label>`).join("")}</div></div>
      <div class="isian" id="p-toko"></div>
      ${baru ? "" : `<label class="centang"><input type="checkbox" name="aktif" ${t.aktif !== false ? "checked" : ""} ${sendiri ? "disabled" : ""}><span><b>Akun aktif</b><br><span class="kecil redup-teks">Akun yang tidak aktif langsung tidak bisa membuka data</span></span></label>`}
      <div class="salah" role="alert"></div>
      <div class="aksi" style="margin:0"><button type="button" class="btn btn-garis" data-tutup>Batal</button><button class="btn btn-utama">${baru ? "Tambah pengguna" : "Simpan perubahan"}</button></div></form>`,
  });
  const f = $("form", d.isi);
  let pilih = new Set(t.toko === "ALL" ? semua.map((x) => x.kode) : t.toko || []);
  let seluruh = t.toko === "ALL";
  function gambarToko() {
    const peran = f.peran.value;
    const el = $("#p-toko", f);
    if (peran === "admin" || peran === "penaut") { el.hidden = true; return; }
    el.hidden = false;
    const satu = satuToko(peran);
    if (satu && pilih.size > 1) pilih = new Set([[...pilih][0]]);
    el.innerHTML = `<span>${satu ? "Toko" : "Toko yang boleh dilihat"}</span>
      ${satu ? "" : `<div class="deret"><button type="button" class="btn btn-garis btn-kecil" data-semua>Semua toko</button>${daftarArea(semua).map((a) => `<button type="button" class="btn btn-garis btn-kecil" data-area="${esc(a)}">${esc(a)}</button>`).join("")}</div>`}
      <div class="pilihan rapat">${semua.map((x) => `<label><input type="${satu ? "radio" : "checkbox"}" name="toko" value="${esc(x.kode)}" ${(!satu && seluruh) || pilih.has(x.kode) ? "checked" : ""}><span>${titik(x)}${esc(x.pendek || x.nama)}</span></label>`).join("")}</div>`;
    const atur = (kode, penuh) => { pilih = new Set(kode); seluruh = penuh; gambarToko(); };
    const s = $("[data-semua]", el);
    if (s) s.onclick = () => atur(semua.map((x) => x.kode), true);
    $$("[data-area]", el).forEach((b) => (b.onclick = () => atur(semua.filter((x) => x.area === b.dataset.area).map((x) => x.kode), false)));
    $$('[name="toko"]', el).forEach((c) => (c.onchange = () => {
      pilih = new Set($$('[name="toko"]:checked', el).map((x) => x.value));
      seluruh = !satu && pilih.size === semua.length;
    }));
  }
  $$('[name="peran"]', f).forEach((r) => (r.onchange = gambarToko));
  gambarToko();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const peran = f.peran.value;
    const toko = peran === "penaut" ? [] : peran === "admin" || (seluruh && !satuToko(peran)) ? "ALL" : [...pilih];
    const area = Array.isArray(toko) && toko.length > 1 ? daftarArea(semua).find((a) => { const x = semua.filter((y) => y.area === a).map((y) => y.kode); return x.length === toko.length && x.every((k) => toko.includes(k)); }) || "" : "";
    const x = { nama: f.nama.value.trim(), username: baru ? f.username.value.trim().toLowerCase() : t.username, peran, toko, area, aktif: baru || sendiri ? true : f.aktif.checked };
    if (baru) x.sandi = f.sandi.value.trim();
    const salah = $(".salah", f);
    salah.textContent = periksaPengguna(x, { baru });
    if (salah.textContent) return;
    try {
      if (baru) {
        await sibuk($(".btn-utama", f), "Menambahkan", () => st.data.tambahPengguna(x));
        d.tutup();
        akunSiap(x);
      } else {
        const beda = [x.nama !== t.nama && "nama", x.peran !== t.peran && `peran ${PERAN[x.peran]}`, JSON.stringify(x.toko) !== JSON.stringify(t.toko) && `toko ${cakupan(x)}`, x.aktif !== (t.aktif !== false) && (x.aktif ? "diaktifkan" : "dinonaktifkan")].filter(Boolean);
        const { username, ...isi } = x;
        void username;
        await sibuk($(".btn-utama", f), "Menyimpan", () => st.data.ubahPengguna(t.uid, isi, `${x.nama}: ${beda.join(", ") || "tidak ada perubahan"}`));
        toast(`${x.nama} disimpan.`, "ok");
        d.tutup();
      }
    } catch (g) {
      salah.textContent = `Gagal disimpan: ${g.message}`;
    }
  };
}
function akunSiap(x) {
  const teks = `Akun WA Tracking Inti Warna\nAlamat: ${location.origin === "null" ? "-" : location.origin + location.pathname}\nUsername: ${x.username}\nKata sandi awal: ${x.sandi}\nKata sandi wajib diganti saat pertama masuk.`;
  const d = dialog({ judul: "Akun siap dipakai", isi: `<div class="form"><p>Berikan data ini langsung ke ${esc(x.nama)}. Kata sandi tidak bisa dilihat lagi setelah jendela ini ditutup.</p><pre class="pratinjau">${esc(teks)}</pre><div class="aksi" style="margin:0"><button class="btn btn-garis" data-salin>${ikon("salin", 18)}Salin</button><button class="btn btn-utama" data-tutup>Selesai</button></div></div>` });
  $("[data-salin]", d.isi).onclick = () => salin(teks);
}

async function impor(daftar) {
  const file = await pilihFile(".xlsx");
  if (!file) return;
  let baris;
  try {
    const { bacaPengguna } = await import("../excel.js");
    baris = await bacaPengguna(file, st.toko);
  } catch (e) {
    return toast(`File tidak terbaca: ${e.message}`, "galat", 6000);
  }
  const pakai = new Set(daftar.map((u) => u.username));
  for (const b of baris) {
    b.salah = b.salah || periksaPengguna(b, { pakai });
    if (!b.salah) pakai.add(b.username);
  }
  const siap = baris.filter((b) => !b.salah);
  const d = dialog({
    judul: "Periksa sebelum menambahkan",
    lebar: "lebar",
    isi: baris.length
      ? `<div class="form"><p><b>${siap.length}</b> akun siap ditambahkan${baris.length > siap.length ? `, <b>${baris.length - siap.length}</b> perlu diperbaiki di Excel dan tidak ikut ditambahkan` : ""}.</p>
        <div class="gulung" style="max-height:44vh;overflow:auto"><table class="tbl"><thead><tr><th>Baris</th><th>Nama</th><th>Username</th><th>Peran</th><th>Toko</th><th>Keterangan</th></tr></thead><tbody>${baris.map((b) => `<tr><td>${b.baris}</td><td>${esc(b.nama)}</td><td>${esc(b.username)}</td><td>${esc(PERAN[b.peran] || b.peran || "-")}</td><td>${esc(b.toko ? cakupan(b) : "-")}</td><td>${b.salah ? `<span class="teks-bahaya">${esc(b.salah)}</span>` : pil("Siap", "baik")}</td></tr>`).join("")}</tbody></table></div>
        <div id="i-jalan" class="redup-teks" aria-live="polite"></div>
        <div class="aksi" style="margin:0"><button class="btn btn-garis" data-tutup>Batal</button><button class="btn btn-utama" ${siap.length ? "" : "disabled"}>Tambahkan ${siap.length} akun</button></div></div>`
      : kosong("Tidak ada baris yang terisi", "Unduh format Excel, isi mulai baris ke-2, lalu unggah lagi."),
  });
  const b = $(".btn-utama", d.isi);
  if (b)
    b.onclick = () =>
      sibuk(b, "Menambahkan", async () => {
        let n = 0;
        const gagal = [];
        for (const x of siap) {
          $("#i-jalan", d.isi).textContent = `${n + gagal.length + 1} dari ${siap.length}: ${x.nama}`;
          const { baris: ke, salah, ...isi } = x;
          void salah;
          try {
            await st.data.tambahPengguna(isi);
            n++;
          } catch (e) {
            gagal.push(`baris ${ke}: ${e.message}`);
          }
        }
        d.tutup();
        toast(gagal.length ? `${n} akun ditambahkan, ${gagal.length} gagal (${gagal[0]})` : `${n} akun ditambahkan.`, gagal.length ? "awas" : "ok", 6000);
      });
}

export const pengguna = {
  judul: "Pengguna",
  buka(el) {
    let daftar = [];
    let siap = false;
    let cari = "";
    function gambar() {
      const now = sekarang();
      $("[data-akun-toko]", el).hidden = !siap || daftar.some((u) => u.peran === "penaut");
      const isi = daftar.filter((u) => `${u.nama} ${u.username} ${PERAN[u.peran]} ${cakupan(u)}`.toLowerCase().includes(cari)).sort((a, b) => urutan(a.peran) - urutan(b.peran) || a.nama.localeCompare(b.nama));
      $("#p-isi", el).innerHTML = !siap
        ? kosong("Memuat pengguna...")
        : isi.length
          ? `<div class="gulung"><table class="tbl susun"><thead><tr><th>Nama</th><th>Peran</th><th>Toko</th><th>Status</th><th></th></tr></thead><tbody>${isi
              .map((u) => `<tr><td class="penuh"><span class="nama-toko"><i class="avatar kecil-bulat">${esc(inisial(u.nama))}</i><span><b>${esc(u.nama)}</b><span class="kecil redup-teks" style="display:block">${esc(u.username)}</span></span></span></td><td data-l="Peran">${esc(PERAN[u.peran])}</td>
                <td data-l="Toko"><span class="nama-toko">${Array.isArray(u.toko) && u.toko.length === 1 ? titik(cariToko(u.toko[0])) : ""}${esc(cakupan(u))}</span></td>
                <td data-l="Status"><span>${u.aktif === false ? pil("Tidak aktif") : u.gantiPassword ? pil("Belum ganti sandi", "awas") : pil("Aktif", "baik")}<span class="kecil redup-teks" style="display:block;margin-top:2px">${u.masukTerakhir ? `Masuk ${kapanKalimat(u.masukTerakhir, now)}` : "Belum pernah masuk"}</span></span></td>
                <td class="penuh"><div class="aksi-baris"><button class="btn btn-garis btn-kecil" data-ubah="${esc(u.uid)}">${ikon("pensil", 16)}Ubah</button><button class="btn btn-garis btn-kecil" data-reset="${esc(u.uid)}">${ikon("kunci", 16)}Reset sandi</button>${u.uid === st.user.uid ? "" : `<button class="btn btn-teks merah" data-hapus="${esc(u.uid)}">Hapus</button>`}</div></td></tr>`)
              .join("")}</tbody></table></div>`
          : kosong("Tidak ada pengguna yang cocok");
    }
    el.innerHTML = `${kepala("Pengguna", "Setiap orang punya akun sendiri, jadi catatan aktivitas menunjuk ke orang yang tepat. Akun toko dipakai bersama, tetapi hanya bisa menautkan WhatsApp.", `<button class="btn btn-garis" data-akun-toko hidden>${ikon("tautan", 18)}Buat akun toko</button><button class="btn btn-utama" data-tambah>${ikon("tambah", 18)}Tambah pengguna</button>`)}
      <section class="kartu"><div class="saring"><label class="cari">${ikon("cari", 18)}<input class="inp" type="search" placeholder="Cari nama, peran, atau toko" aria-label="Cari pengguna" autocomplete="off"></label>
        <button class="btn btn-garis" data-format>${ikon("unduh", 18)}Format Excel</button><button class="btn btn-garis" data-impor>${ikon("unggah", 18)}Impor Excel</button><button class="btn btn-garis" data-ekspor>${ikon("unduh", 18)}Unduh daftar</button></div>
      <div id="p-isi" style="margin-top:12px"></div></section>`;
    $('input[type="search"]', el).oninput = (e) => { cari = e.target.value.trim().toLowerCase(); gambar(); };
    el.onclick = async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const u = daftar.find((x) => x.uid === (b.dataset.ubah || b.dataset.reset || b.dataset.hapus));
      if ("tambah" in b.dataset) return sunting(null);
      if ("akunToko" in b.dataset) return buatAkunToko();
      if (b.dataset.ubah) return sunting(u);
      if ("impor" in b.dataset) return impor(daftar);
      if ("format" in b.dataset || "ekspor" in b.dataset)
        return sibuk(b, "Menyiapkan", async () => {
          try {
            const { excelPengguna, formatPengguna } = await import("../excel.js");
            await ("format" in b.dataset ? formatPengguna(st.toko) : excelPengguna(daftar.map((x) => ({ ...x, peranNama: PERAN[x.peran], cakupan: cakupan(x) }))));
            toast("File Excel siap.", "ok");
          } catch (x) {
            toast(`Gagal membuat Excel: ${x.message}`, "galat");
          }
        });
      if (b.dataset.reset && u.peran === "penaut") return gantiSandiToko(u);
      if (b.dataset.reset) {
        const sandi = sandiAcak();
        if (!(await tanya(`${u.nama} keluar dari semua perangkat dan masuk lagi dengan kata sandi awal yang baru.`, { judul: "Reset kata sandi", ya: "Reset kata sandi" }))) return;
        try {
          await st.data.resetSandi(u, sandi);
          akunSiap({ ...u, sandi });
        } catch (x) {
          toast(`Gagal: ${x.message}`, "galat", 6000);
        }
      }
      if (b.dataset.hapus) {
        if (!(await tanya(`Akun ${u.nama} dihapus dan tidak bisa dikembalikan. Catatan aktivitasnya tetap ada.`, { judul: "Hapus pengguna", ya: "Hapus", bahaya: true }))) return;
        try {
          await st.data.hapusPengguna(u);
          toast(`${u.nama} dihapus.`, "ok");
        } catch (x) {
          toast(`Gagal: ${x.message}`, "galat", 6000);
        }
      }
    };
    gambar();
    const lepas = st.data.tontonPengguna((x) => { daftar = x; siap = true; gambar(); });
    return { perbarui: (apa) => apa === "dasar" && gambar(), tutup: lepas };
  },
};
