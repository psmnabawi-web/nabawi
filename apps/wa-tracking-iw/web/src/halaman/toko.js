// Toko: tambah, ubah, nonaktifkan. Warna yang dipilih di sini langsung dipakai pita atas, kartu Beranda, dan seluruh halaman toko itu.
import { $, $$, dialog, esc, gayaToko, ikon, kelasToko, kepala, pil, sibuk, tanya, teksDiAtas, titik, toast } from "../ui.js";
import { daftarArea, st } from "../state.js";
import { POLA, STATUS_PERANGKAT, WARNA_PITA } from "../../../shared/defaults.mjs";

const jam = (t) => (t.jamBuka && t.jamTutup ? (t.jamBuka === t.jamTutup ? "24 jam" : `${t.jamBuka.replace(":", ".")} sampai ${t.jamTutup.replace(":", ".")}`) : `${st.setelan.jamBuka.replace(":", ".")} sampai ${st.setelan.jamTutup.replace(":", ".")}`);
const urut = (a, b) => (a.urut || 99) - (b.urut || 99) || a.nama.localeCompare(b.nama);

function warnaBerikut() {
  const dipakai = new Set(st.toko.filter((t) => t.aktif !== false).map((t) => t.warna.toUpperCase()));
  return WARNA_PITA.find((w) => !dipakai.has(w)) || "#2F7F86";
}

function sunting(lama) {
  const baru = !lama;
  const t = lama || { kode: "", nama: "", pendek: "", area: "", warna: warnaBerikut(), jamBuka: "", jamTutup: "", urut: Math.max(0, ...st.toko.map((x) => x.urut || 0)) + 1, aktif: true };
  let warna = t.warna.toUpperCase();
  const d = dialog({
    judul: baru ? "Tambah toko" : `Ubah ${t.nama}`,
    lebar: "lebar",
    isi: `<form class="form" novalidate>
      <div class="form-2">
        <label class="isian"><span>Kode toko</span><input class="inp" name="kode" maxlength="10" value="${esc(t.kode)}" ${baru ? "autofocus" : "disabled"} autocomplete="off" placeholder="Contoh: PLAJU"><small>${baru ? "Huruf besar dan angka, tidak bisa diganti lagi" : "Kode tidak bisa diganti karena dipakai data chat"}</small></label>
        <label class="isian"><span>Nama toko</span><input class="inp" name="nama" maxlength="40" value="${esc(t.nama)}" autocomplete="off" placeholder="Contoh: IW Plaju"></label>
        <label class="isian"><span>Nama pendek</span><input class="inp" name="pendek" maxlength="16" value="${esc(t.pendek)}" autocomplete="off" placeholder="Untuk kartu dan tabel"></label>
        <label class="isian"><span>Area</span><input class="inp" name="area" maxlength="24" value="${esc(t.area)}" list="t-area" autocomplete="off" placeholder="Contoh: Area 1"><datalist id="t-area">${daftarArea(st.toko).map((a) => `<option value="${esc(a)}">`).join("")}</datalist></label>
      </div>
      <div class="isian"><span>Warna toko</span>
        <div class="contoh-warna"><div class="chip menunggu" aria-hidden="true"><span class="chip-atas"><i class="titik"></i><b></b></span><span class="chip-nilai"><strong>5</strong><small>menunggu balasan</small></span><span class="chip-label">Contoh kartu di Beranda</span></div>
          <div><div class="warna-pilih" role="group" aria-label="Pilih warna"></div><small id="t-ket" aria-live="polite"></small></div></div></div>
      <div class="form-2">
        <label class="isian"><span>Jam buka</span><input class="inp" type="time" name="jamBuka" value="${esc(t.jamBuka)}"><small>Kosongkan untuk ikut jam umum (${esc(st.setelan.jamBuka)} sampai ${esc(st.setelan.jamTutup)})</small></label>
        <label class="isian"><span>Jam tutup</span><input class="inp" type="time" name="jamTutup" value="${esc(t.jamTutup)}"><small>Isi sama dengan jam buka bila toko buka 24 jam</small></label>
        <label class="isian"><span>Urutan</span><input class="inp" type="number" name="urut" min="1" max="999" value="${t.urut || 1}"><small>Urutan di pita, kartu, dan tabel</small></label>
      </div>
      <label class="centang"><input type="checkbox" name="aktif" ${t.aktif !== false ? "checked" : ""}><span><b>Toko aktif</b><br><span class="kecil redup-teks">Toko yang tidak aktif disembunyikan, data lamanya tetap ada</span></span></label>
      <div class="salah" role="alert"></div>
      <div class="aksi" style="margin:0"><button type="button" class="btn btn-garis" data-tutup>Batal</button><button class="btn btn-utama">${baru ? "Tambah toko" : "Simpan perubahan"}</button></div></form>`,
  });
  const f = $("form", d.isi);
  function gambarWarna() {
    const pakai = st.toko.find((x) => x.kode !== t.kode && x.aktif !== false && x.warna.toUpperCase() === warna);
    const kotak = WARNA_PITA.includes(warna) ? WARNA_PITA : [...WARNA_PITA, warna];
    $(".warna-pilih", f).innerHTML = `${kotak.map((w) => `<button type="button" data-w="${w}" style="--w:${w};--wt:${teksDiAtas(w)}" aria-pressed="${w === warna}" aria-label="Warna ${w}">${w === warna ? ikon("centang", 20, 2.6) : ""}</button>`).join("")}<label title="Warna lain">${ikon("tambah", 20)}<input type="color" value="${warna}" aria-label="Pilih warna lain"></label>`;
    $(".contoh-warna .chip", f).style.cssText = gayaToko({ warna });
    $("#t-ket", f).textContent = pakai ? `Warna ini sudah dipakai ${pakai.nama}. Pilih warna lain supaya mudah dibedakan.` : "Dipakai di pita atas, kartu Beranda, dan semua halaman toko ini.";
    $$("[data-w]", f).forEach((b) => (b.onclick = () => { warna = b.dataset.w; gambarWarna(); }));
    $('.warna-pilih input[type="color"]', f).onchange = (e) => { warna = e.target.value.toUpperCase(); gambarWarna(); };
  }
  const nama = () => ($(".contoh-warna .chip-atas b", f).textContent = f.pendek.value.trim() || f.nama.value.trim() || "Nama toko");
  f.oninput = nama;
  nama();
  gambarWarna();
  if (baru) f.kode.addEventListener("input", () => (f.kode.value = f.kode.value.toUpperCase().replace(/[^A-Z0-9]/g, "")));
  f.onsubmit = async (e) => {
    e.preventDefault();
    const x = {
      ...t, kode: baru ? f.kode.value.trim().toUpperCase() : t.kode, nama: f.nama.value.trim(), pendek: f.pendek.value.trim() || f.nama.value.trim().slice(0, 16), area: f.area.value.trim(),
      warna, jamBuka: f.jamBuka.value, jamTutup: f.jamTutup.value, urut: Math.max(1, Math.min(999, Math.round(Number(f.urut.value) || 1))), aktif: f.aktif.checked,
    };
    const salah = $(".salah", f);
    salah.textContent = !POLA.kodeToko.test(x.kode) ? "Kode toko 2 sampai 10 huruf besar atau angka." : !x.nama ? "Nama toko wajib diisi." : !!x.jamBuka !== !!x.jamTutup ? "Isi jam buka dan jam tutup, atau kosongkan keduanya." : baru && st.toko.some((y) => y.kode === x.kode) ? `Kode ${x.kode} sudah dipakai.` : "";
    if (salah.textContent) return;
    if (!baru && t.aktif !== false && !x.aktif && !(await tanya(`${t.nama} hilang dari Beranda, Leads, dan Dashboard. Data lamanya tetap ada dan bisa diaktifkan lagi kapan saja.`, { judul: "Nonaktifkan toko", ya: "Nonaktifkan" }))) return;
    try {
      await sibuk($(".btn-utama", f), "Menyimpan", () => st.data.simpanToko(x, baru));
      const warnaPita = st.toko.filter((y) => y.aktif !== false && y.kode !== x.kode).length + Number(x.aktif);
      toast(baru ? `${x.nama} ditambahkan. Pita atas sekarang ${warnaPita} warna.` : `${x.nama} disimpan.`, "ok");
      d.tutup();
    } catch (g) {
      salah.textContent = `Gagal disimpan: ${g.message}`;
    }
  };
}

export const toko = {
  judul: "Toko",
  buka(el) {
    function gambar() {
      const daftar = [...st.toko].sort(urut);
      const aktif = daftar.filter((t) => t.aktif !== false);
      el.innerHTML = `${kepala("Toko", `${aktif.length} toko aktif, ${aktif.length} warna. Tambah satu toko berarti tambah satu warna di pita atas.`, `<button class="btn btn-utama" data-tambah>${ikon("tambah", 18)}Tambah toko</button>`)}
        <div class="pita-contoh" aria-hidden="true">${aktif.map((t) => `<i class="${kelasToko(t)}"><span>${esc(t.pendek || t.nama)}</span></i>`).join("")}</div>
        <section class="kartu"><div class="gulung"><table class="tbl susun"><thead><tr><th>Toko</th><th>Kode</th><th>Area</th><th>Jam buka</th><th>WhatsApp</th><th>Status</th><th></th></tr></thead><tbody>${daftar
          .map((t) => {
            const p = st.perangkat[t.kode]?.status || "belum";
            return `<tr><td class="penuh"><span class="nama-toko">${titik(t)}<b>${esc(t.nama)}</b></span></td><td data-l="Kode">${esc(t.kode)}</td><td data-l="Area">${esc(t.area || "-")}</td><td data-l="Jam buka">${esc(jam(t))}</td><td data-l="WhatsApp">${pil(STATUS_PERANGKAT[p] || p, p === "tersambung" ? "baik" : p === "dikeluarkan" || p === "kendala" ? "bahaya" : "awas")}</td><td data-l="Status">${t.aktif !== false ? "Aktif" : pil("Tidak aktif")}</td>
              <td class="penuh"><div class="aksi-baris"><button class="btn btn-garis btn-kecil" data-ubah="${esc(t.kode)}">${ikon("pensil", 16)}Ubah</button><button class="btn btn-teks merah" data-hapus="${esc(t.kode)}">Hapus</button></div></td></tr>`;
          })
          .join("")}</tbody></table></div></section>`;
    }
    el.onclick = async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if ("tambah" in b.dataset) return sunting(null);
      if (b.dataset.ubah) return sunting(st.toko.find((t) => t.kode === b.dataset.ubah));
      if (b.dataset.hapus) {
        const t = st.toko.find((x) => x.kode === b.dataset.hapus);
        if (!(await tanya(`${t.nama} dihapus dari daftar. Toko yang sudah punya data chat tidak bisa dihapus, hanya bisa dinonaktifkan.`, { judul: "Hapus toko", ya: "Hapus", bahaya: true }))) return;
        try {
          await st.data.hapusToko(t);
          toast(`${t.nama} dihapus.`, "ok");
        } catch (x) {
          toast(x.message, "awas", 6000);
        }
      }
    };
    gambar();
    return { perbarui: (apa) => (apa === "dasar" || apa === "perangkat") && gambar() };
  },
};
