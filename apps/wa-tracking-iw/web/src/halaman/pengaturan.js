// Pengaturan: target, jam buka, kata kunci label, alasan, checklist review, dan laporan ke grup WhatsApp.
import { $, $$, esc, ikon, kapan, kepala, kosong, pil, sibuk, tanya, titik, toast } from "../ui.js";
import { cariToko, sekarang, st, tanggalIni, tokoKu } from "../state.js";
import { BAGIAN, DAFTAR_KATA, LAPORAN_AWAL, POLA, SETELAN_AWAL } from "../../../shared/defaults.mjs";
import { hitungSesi, keMenit, kenaliSesi, leadSah, normalTeks, suhuPesan } from "../../../shared/engine.mjs";
import { teksLaporanManajemen, teksLaporanToko } from "../../../shared/laporan.mjs";

const TAB = [["target", "Target & waktu"], ["kata", "Kata kunci"], ["alasan", "Alasan tidak closing"], ["review", "Checklist review"], ["laporan", "Laporan grup"]];
let tabAktif = "target";

// [kunci, nama, keterangan, satuan, minimal, maksimal, asumsi, persen]
const ANGKA = [
  ["Kecepatan", [
    ["slaMenit", "Target respon pertama", "Batas waktu balasan pertama ke customer", "menit", 1, 240],
    ["targetSla", "Target dibalas dalam batas waktu", "Persen chat customer yang harus dibalas dalam batas waktu itu", "%", 1, 100, true, true],
    ["menungguLamaMenit", "Tanda menunggu lama", "Chat diberi tanda merah setelah menunggu selama ini", "menit", 1, 600],
  ]],
  ["Penjualan", [
    ["targetKonversi", "Target konversi", "Closing dibagi leads. Sesuaikan setelah ada data satu bulan", "%", 1, 100, true, true],
    ["tandaiSetelahJam", "Boleh ditandai setelah", "Chat yang diam selama ini muncul di Perlu ditandai", "jam", 1, 72, true],
  ]],
  ["Review chat", [
    ["targetSkor", "Target skor review", "Skor 0 sampai 100", "", 1, 100, true],
    ["targetReview", "Jumlah chat direview", "Per toko setiap minggu", "chat", 1, 100],
  ]],
  ["Cara menghitung", [
    ["batasBanyakToko", "Nomor yang chat ke banyak toko", "Chat ke toko sebanyak ini dalam 30 hari masuk Perlu dicek, biasanya sales atau supplier", "toko", 2, 30, true],
    ["batasSering", "Nomor yang terlalu sering chat", "Chat sebanyak ini dalam 30 hari masuk Perlu dicek, biasanya kru, SCM, atau supplier", "kali", 5, 60, true],
    ["jedaSesiJam", "Jeda percakapan baru", "Customer yang chat lagi setelah jeda ini dihitung leads baru", "jam", 1, 72],
    ["autoReplyDetik", "Balasan otomatis WhatsApp Business", "Balasan secepat ini dianggap otomatis, tidak dihitung sebagai respon", "detik", 0, 60],
    ["autoReplyMinKarakter", "Panjang balasan otomatis", "Balasan otomatis paling sedikit sepanjang ini", "huruf", 0, 200],
  ]],
  ["Penyimpanan", [
    ["riwayatHari", "Riwayat saat menautkan", "Chat lama yang ikut dibaca ketika nomor pertama kali ditautkan", "hari", 0, 90],
    ["retensiHari", "Simpan isi chat", "Setelah ini isi chat dihapus otomatis, angkanya tetap ada", "hari", 7, 365],
  ]],
];
const asumsi = pil("ASUMSI", "awas");
const salinan = (x) => structuredClone(x);

export const pengaturan = {
  judul: "Pengaturan",
  buka(el) {
    let kotor = false;
    let lepas = null;
    el.innerHTML = `${kepala("Pengaturan", `Berlaku untuk semua toko. Angka bertanda ${asumsi} adalah titik awal, ganti bila Inti Warna sudah punya angka resmi.`)}
      <div class="tab" role="tablist" aria-label="Bagian pengaturan">${TAB.map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${tabAktif === k}">${esc(n)}</button>`).join("")}</div><div id="s-isi"></div>`;
    const isi = () => $("#s-isi", el);
    const tandaKotor = () => (kotor = true);

    async function simpan(tombol, ubah, ringkas, pesan) {
      try {
        await sibuk(tombol, "Menyimpan", () => st.data.simpanSetelan({ ...salinan(st.setelan), ...ubah }, ringkas));
        kotor = false;
        toast(pesan || "Pengaturan disimpan.", "ok");
        return true;
      } catch (e) {
        toast(`Gagal disimpan: ${e.message}`, "galat", 6000);
        return false;
      }
    }
    const bagianHitungUlang = `<section class="kartu"><header class="kartu-kepala tumpuk-hp"><div><h2>Hitung ulang chat lama</h2><p>Aturan baru berlaku untuk chat berikutnya. Tekan ini bila chat yang isinya masih tersimpan juga perlu ikut aturan baru. Hasil dan review yang sudah diisi tidak berubah.</p></div><button class="btn btn-garis" data-hitung>${ikon("ulang", 18)}Hitung ulang</button></header></section>`;
    function pasangHitung() {
      $("[data-hitung]", el).onclick = async (e) => {
        const b = e.currentTarget;
        if (!(await tanya("Angka respon, suhu, dan tanda closing dihitung lagi dari isi chat yang masih tersimpan. Prosesnya beberapa menit bila chatnya banyak.", { judul: "Hitung ulang chat lama", ya: "Hitung ulang" }))) return;
        try {
          const h = await sibuk(b, "Menghitung", () => st.data.perintah("hitung-ulang", {}));
          toast(h?.n ? `${h.n.toLocaleString("id-ID")} percakapan dihitung ulang.` : "Hitung ulang dijalankan.", "ok");
        } catch (x) {
          toast(`Gagal: ${x.message}`, "galat", 6000);
        }
      };
    }

    /* ---------- target dan waktu ---------- */
    function target() {
      const S = st.setelan;
      isi().innerHTML = `<form class="form" novalidate>
        <div class="padat">${ANGKA.map(([judul, baris]) => `<section class="kartu"><h2>${esc(judul)}</h2>${baris
          .map(([k, n, ket, satuan, min, maks, as, pct]) => `<label class="atur-baris"><span><b>${esc(n)}</b> ${as ? asumsi : ""}<small>${esc(ket)}</small></span><span class="dengan-satuan"><input class="inp" type="number" name="${k}" min="${min}" max="${maks}" step="1" value="${pct ? Math.round(S[k] * 100) : S[k]}">${satuan ? `<span>${satuan}</span>` : ""}</span></label>`)
          .join("")}</section>`).join("")}
        <section class="kartu"><h2>Jam buka toko</h2>
          <div class="atur-baris"><span><b>Jam buka umum</b><small>Toko dengan jam berbeda diatur di menu Toko</small></span><span class="dengan-satuan"><input class="inp" type="time" name="jamBuka" value="${esc(S.jamBuka)}" aria-label="Jam buka"></span></div>
          <div class="atur-baris"><span><b>Jam tutup umum</b><small>Chat di luar jam buka tetap leads, waktu responnya baru dihitung sejak toko buka</small></span><span class="dengan-satuan"><input class="inp" type="time" name="jamTutup" value="${esc(S.jamTutup)}" aria-label="Jam tutup"></span></div>
          <h3 style="margin-top:14px">Pembagian waktu</h3><p class="kecil redup-teks">Untuk membandingkan pagi dan siang di Dashboard dan laporan grup.</p><div id="s-waktu"></div>
          <button type="button" class="btn btn-garis btn-kecil" data-tambah-waktu>${ikon("tambah", 16)}Tambah waktu</button></section></div>
        <div class="salah" role="alert"></div><div class="aksi" style="margin:0"><button class="btn btn-utama">Simpan target dan waktu</button></div></form>${bagianHitungUlang}`;
      const f = $("form", el);
      let waktu = salinan(S.waktu);
      const gambarWaktu = () => {
        $("#s-waktu", f).innerHTML = waktu.map((w, i) => `<div class="sunting-waktu"><input class="inp" data-w="${i}" data-k="nama" value="${esc(w.nama)}" maxlength="16" aria-label="Nama waktu ${i + 1}"><input class="inp" type="time" data-w="${i}" data-k="mulai" value="${esc(w.mulai)}" aria-label="Mulai"><input class="inp" type="time" data-w="${i}" data-k="selesai" value="${esc(w.selesai)}" aria-label="Selesai"><button type="button" class="tbl-ikon" data-hapus-waktu="${i}" aria-label="Hapus ${esc(w.nama)}">${ikon("x", 18)}</button></div>`).join("");
        $$("[data-w]", f).forEach((x) => (x.oninput = () => { waktu[Number(x.dataset.w)][x.dataset.k] = x.value; tandaKotor(); }));
        $$("[data-hapus-waktu]", f).forEach((b) => (b.onclick = () => { waktu.splice(Number(b.dataset.hapusWaktu), 1); tandaKotor(); gambarWaktu(); }));
      };
      gambarWaktu();
      $("[data-tambah-waktu]", f).onclick = () => {
        if (waktu.length >= 6) return toast("Paling banyak 6 pembagian waktu.", "awas");
        const akhir = waktu[waktu.length - 1];
        waktu.push({ kode: `w${Date.now().toString(36)}`, nama: "", mulai: akhir ? akhir.selesai : "08:00", selesai: "" });
        tandaKotor();
        gambarWaktu();
      };
      f.oninput = tandaKotor;
      f.onsubmit = async (e) => {
        e.preventDefault();
        const salah = $(".salah", f);
        salah.textContent = "";
        const ubah = {};
        for (const [, baris] of ANGKA)
          for (const [k, n, , , min, maks, , pct] of baris) {
            const v = Number(f[k].value);
            const ok = f[k].value !== "" && Number.isInteger(v) && v >= min && v <= maks;
            f[k].setAttribute("aria-invalid", String(!ok));
            if (!ok && !salah.textContent) { salah.textContent = `${n}: isi angka bulat ${min} sampai ${maks}.`; f[k].focus(); }
            ubah[k] = pct ? v / 100 : v;
          }
        if (salah.textContent) return;
        ubah.jamBuka = f.jamBuka.value;
        ubah.jamTutup = f.jamTutup.value;
        if (!POLA.jam.test(ubah.jamBuka) || !POLA.jam.test(ubah.jamTutup)) return void (salah.textContent = "Jam buka dan jam tutup wajib diisi.");
        waktu = waktu.map((w) => ({ ...w, nama: w.nama.trim() })).sort((a, b) => (a.mulai < b.mulai ? -1 : 1));
        const cacat = waktu.find((w, i) => !w.nama || !POLA.jam.test(w.mulai) || !POLA.jam.test(w.selesai) || keMenit(w.selesai) <= keMenit(w.mulai) || (i && keMenit(w.mulai) < keMenit(waktu[i - 1].selesai)));
        if (cacat || !waktu.length) return void (salah.textContent = !waktu.length ? "Isi minimal satu pembagian waktu." : `Pembagian waktu ${cacat.nama || "tanpa nama"} belum benar. Isi nama, jam selesai harus setelah jam mulai, dan tidak boleh bertumpuk.`);
        ubah.waktu = waktu;
        const beda = ANGKA.flatMap(([, b]) => b).filter(([k]) => ubah[k] !== st.setelan[k]).map(([k, n, , s, , , , pct]) => `${n} ${pct ? Math.round(ubah[k] * 100) : ubah[k]}${s === "%" ? "%" : s ? ` ${s}` : ""}`);
        await simpan($(".btn-utama", f), ubah, beda.join(", ") || "Jam buka dan pembagian waktu");
      };
      pasangHitung();
    }

    /* ---------- kata kunci ---------- */
    const pecah = (teks) => [...new Set(teks.split(/[,\n]/).map((x) => x.trim().toLowerCase().replace(/\s+/g, " ")).filter((x) => normalTeks(x)))].map((x) => x.slice(0, 60)).slice(0, 500);
    function kata() {
      const S = st.setelan;
      const kelompok = (k) => `<div class="kolom-2">${DAFTAR_KATA.filter((d) => d.kelompok === k).map((d) => `<label class="isian"><span>${esc(d.nama)}</span><small>${esc(d.ket)}</small><textarea class="inp" name="${d.kunci}" rows="4" spellcheck="false">${esc((S[d.kunci] || []).join(", "))}</textarea></label>`).join("")}</div>`;
      isi().innerHTML = `<section class="kartu"><header class="kartu-kepala"><div><h2>Uji dulu</h2><p>Tulis contoh nama kontak dan chat untuk melihat hasilnya, memakai kata di bawah walaupun belum disimpan</p></div></header>
          <div class="form"><label class="isian"><span>Nama kontak di HP toko</span><input class="inp" id="k-nama" maxlength="60" autocomplete="off" placeholder="Contoh: Pak Budi, atau SCM Inti Warna"></label>
          <label class="isian"><span>Isi chat</span><textarea class="inp" id="k-uji" rows="2" placeholder="Contoh: kak cat tembok putih 2 pail bisa dikirim ke Panam?"></textarea></label></div><div id="k-hasil" class="uji" aria-live="polite">Hasil uji muncul di sini.</div></section>
        <form class="form" novalidate><section class="kartu"><header class="kartu-kepala"><div><h2>Customer atau internal ${asumsi}</h2><p>Pisahkan dengan koma. Nomor WhatsApp toko dan anggota grup internal dikenali sendiri, tidak perlu ditulis di sini</p></div></header>${kelompok("siapa")}</section>
        <section class="kartu"><header class="kartu-kepala"><div><h2>Membaca isi chat ${asumsi}</h2><p>Tanda * berarti semua akhiran, misalnya harga* juga membaca harganya. Jumlah barang seperti 2 pail selalu dibaca Hot</p></div></header>${kelompok("chat")}</section>
        <div class="aksi" style="margin:0"><button type="button" class="btn btn-garis" data-awal>Kembalikan daftar awal</button><button class="btn btn-utama">Simpan kata kunci</button></div></form>${bagianHitungUlang}`;
      const f = $("form", el);
      const baca = () => Object.fromEntries(DAFTAR_KATA.map((d) => [d.kunci, pecah(f[d.kunci].value)]));
      const uji = () => {
        const teks = $("#k-uji", el).value.trim();
        const nama = $("#k-nama", el).value.trim();
        const out = $("#k-hasil", el);
        if (!teks && !nama) return void (out.textContent = "Hasil uji muncul di sini.");
        const S2 = { ...st.setelan, ...baca() };
        const p = { id: "1", arah: "masuk", tipe: "teks", teks: teks || "Halo", at: sekarang() };
        const s = { nomor: "uji", nama, namaWa: "", hasil: "", ...hitungSesi([p], null, S2) };
        const k = kenaliSesi(s, {}, S2);
        const lead = leadSah({ ...s, jenis: k.jenis });
        const siapa = `<p>${k.jenis === "internal" ? `${pil(`Internal: ${BAGIAN[k.bagian]}`)} Tidak dihitung leads.` : k.jenis === "cek" ? `${pil("Perlu dicek", "awas")} Belum dihitung leads sampai dipastikan.` : lead ? `${pil("Leads", "baik")} Customer yang bertanya.` : `${pil("Customer")} ${teks ? "Belum bertanya, jadi belum dihitung leads." : "Dihitung leads bila bertanya."}`} ${k.jenis === "customer" && !k.sebab.startsWith("Nama") ? "" : `${esc(k.sebab)}.`}</p>`;
        if (!teks || k.jenis === "internal") return void (out.innerHTML = siapa);
        const h = suhuPesan(p, S2);
        const r = hitungSesi([p], null, S2);
        out.innerHTML = `${siapa}<p><span class="suhu"><i class="${h.suhu}"></i><b>${{ hot: "Hot", warm: "Warm", cold: "Cold" }[h.suhu]}</b></span> ${h.sebab ? `karena ada "${esc(h.sebab)}"` : "karena tidak ada kata kunci yang cocok"}.${r.indikasi ? ` Tanda closing: ${esc(r.indikasiKet)}.` : ""}${r.menunggu ? "" : " Dibaca sebagai penutup, tidak perlu dibalas."}</p>`;
      };
      $("#k-uji", el).oninput = $("#k-nama", el).oninput = uji;
      f.oninput = () => { tandaKotor(); uji(); };
      $("[data-awal]", f).onclick = async () => {
        if (!(await tanya("Semua daftar kata kunci di layar diganti dengan daftar awal. Belum tersimpan sampai tombol Simpan ditekan.", { judul: "Kembalikan daftar awal", ya: "Kembalikan" }))) return;
        DAFTAR_KATA.forEach((d) => (f[d.kunci].value = SETELAN_AWAL[d.kunci].join(", ")));
        tandaKotor();
        uji();
      };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const ubah = baca();
        for (const d of DAFTAR_KATA) if (!ubah[d.kunci].length) ubah[d.kunci] = [...SETELAN_AWAL[d.kunci]];
        const beda = DAFTAR_KATA.filter((d) => ubah[d.kunci].join() !== (st.setelan[d.kunci] || []).join()).map((d) => d.nama);
        await simpan($(".btn-utama", f), ubah, beda.length ? `Kata kunci: ${beda.join(", ")}` : "Kata kunci tidak berubah", "Kata kunci disimpan. Berlaku untuk chat berikutnya.");
      };
      pasangHitung();
    }

    /* ---------- alasan dan checklist ---------- */
    function daftarSunting({ kunci, judul, ket, contoh, denganKet, sesudah }) {
      let data = salinan(st.setelan[kunci]);
      isi().innerHTML = `<form class="form" novalidate><section class="kartu"><header class="kartu-kepala"><div><h2>${esc(judul)}</h2><p>${esc(ket)}</p></div></header><div id="s-daftar"></div>
        <button type="button" class="btn btn-garis btn-kecil" data-tambah style="margin-top:12px">${ikon("tambah", 16)}Tambah baris</button></section>
        <div class="salah" role="alert"></div><div class="aksi" style="margin:0"><button class="btn btn-utama">Simpan</button></div></form>${sesudah || ""}`;
      const f = $("form", el);
      const gambar = () => {
        $("#s-daftar", f).innerHTML = data
          .map((x, i) => {
            const terkunci = kunci === "review" && x.kode === "sla";
            return `<div class="sunting-baris ${denganKet ? "" : "ringkas-baris"}"><span class="geser"><button type="button" class="tbl-ikon" data-naik="${i}" aria-label="Naikkan ${esc(x.nama)}" ${i ? "" : "disabled"}>${ikon("naik", 18)}</button><button type="button" class="tbl-ikon" data-turun="${i}" aria-label="Turunkan ${esc(x.nama)}" ${i < data.length - 1 ? "" : "disabled"}>${ikon("bawah", 18)}</button></span>
              <input class="inp" data-i="${i}" data-k="nama" value="${esc(x.nama)}" maxlength="60" aria-label="Nama" placeholder="${esc(contoh)}">
              ${denganKet ? `<input class="inp ket" data-i="${i}" data-k="ket" value="${esc(x.ket)}" maxlength="120" aria-label="Penjelasan" placeholder="Penjelasan singkat untuk penilai">` : ""}
              ${terkunci ? `<span class="kecil redup-teks">Terisi otomatis</span><span></span>` : `<label class="centang rapat"><input type="checkbox" data-i="${i}" data-k="${denganKet ? "na" : "aktif"}" ${(denganKet ? x.na : x.aktif !== false) ? "checked" : ""}><span class="kecil">${denganKet ? "Boleh dijawab Tidak perlu" : "Aktif"}</span></label>
              <button type="button" class="tbl-ikon" data-hapus="${i}" aria-label="Hapus ${esc(x.nama || "baris")}">${ikon("x", 18)}</button>`}</div>`;
          })
          .join("");
      };
      gambar();
      f.oninput = f.onchange = (e) => {
        const { i, k } = e.target.dataset;
        if (i === undefined) return;
        data[Number(i)][k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
        tandaKotor();
      };
      f.onclick = async (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const tukar = (a, c) => { [data[a], data[c]] = [data[c], data[a]]; tandaKotor(); gambar(); $(`[data-${c < a ? "naik" : "turun"}="${c}"]`, f)?.focus(); };
        if (b.dataset.naik) tukar(Number(b.dataset.naik), Number(b.dataset.naik) - 1);
        if (b.dataset.turun) tukar(Number(b.dataset.turun), Number(b.dataset.turun) + 1);
        if ("tambah" in b.dataset) {
          if (data.length >= 20) return toast("Paling banyak 20 baris.", "awas");
          data.push({ kode: `x${Date.now().toString(36)}`, nama: "", ...(denganKet ? { ket: "", na: false } : { aktif: true }) });
          tandaKotor();
          gambar();
          $(`[data-i="${data.length - 1}"][data-k="nama"]`, f).focus();
        }
        if (b.dataset.hapus) {
          const x = data[Number(b.dataset.hapus)];
          const terpakai = st.sesi.some((s) => (kunci === "alasan" ? s.alasan === x.kode : s.review?.item?.[x.kode]));
          if (terpakai && !(await tanya(kunci === "alasan" ? `${x.nama} sudah dipakai di chat. Setelah dihapus, chat lama itu tampil sebagai Lainnya. Kalau hanya ingin menyembunyikan, matikan centang Aktif.` : `${x.nama} sudah dipakai di review. Skor lama tidak berubah, tetapi poin ini hilang dari rekap.`, { judul: "Hapus baris", ya: "Hapus", bahaya: true }))) return;
          data.splice(Number(b.dataset.hapus), 1);
          tandaKotor();
          gambar();
        }
      };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const salah = $(".salah", f);
        data = data.map((x) => ({ ...x, nama: x.nama.trim(), ...(denganKet ? { ket: (x.ket || "").trim(), na: !!x.na } : { aktif: x.aktif !== false }) }));
        const nama = data.map((x) => x.nama.toLowerCase());
        salah.textContent = data.some((x) => !x.nama) ? "Ada nama yang masih kosong." : new Set(nama).size !== nama.length ? "Ada nama yang sama." : data.length < 2 || (!denganKet && data.filter((x) => x.aktif).length < 2) ? "Sisakan minimal 2 baris yang aktif." : "";
        if (salah.textContent) return;
        await simpan($(".btn-utama", f), { [kunci]: data }, `${judul}: ${data.length} baris`);
      };
    }

    /* ---------- laporan grup ---------- */
    function laporan() {
      let cfg = null;
      let pratinjau = "";
      isi().innerHTML = kosong("Memuat laporan grup...");
      const toko = tokoKu();
      const teks = (ke) => {
        const awal = `${tanggalIni().slice(0, 7)}-01`;
        const sesi = st.sesi.filter((s) => s.tanggal >= awal);
        const umum = { sesi, tanggal: tanggalIni(), setelan: st.setelan, now: sekarang() };
        return ke === "manajemen" ? teksLaporanManajemen({ ...umum, toko, perangkat: st.perangkat }) : teksLaporanToko({ ...umum, toko: cariToko(ke), putus: st.perangkat[ke]?.status !== "tersambung" });
      };
      const wa = (t) => esc(t).replace(/\*([^*\n]+)\*/g, "<b>$1</b>");
      const pilihGrup = (nama, nilai, label) => {
        const ada = cfg.grup || [];
        return `<select class="inp" name="${nama}" aria-label="${esc(label)}"><option value="">Tidak dikirim</option>${ada.map((g) => `<option value="${esc(g.id)}" ${g.id === nilai ? "selected" : ""}>${esc(g.nama)}</option>`).join("")}${nilai && !ada.some((g) => g.id === nilai) ? `<option value="${esc(nilai)}" selected>${esc(nilai)}</option>` : ""}</select>`;
      };
      function gambar() {
        const now = sekarang();
        const log = cfg.log || [];
        isi().innerHTML = `<form class="form" novalidate><section class="kartu"><header class="kartu-kepala"><div><h2>Kirim laporan otomatis</h2><p>Dikirim lewat nomor Fonnte, bukan dari nomor WhatsApp toko</p></div>${cfg.aktif ? pil("Menyala", "baik") : pil("Mati")}</header>
            <label class="centang"><input type="checkbox" name="aktif" ${cfg.aktif ? "checked" : ""}><span><b>Kirim laporan ke grup secara otomatis</b></span></label>
            <div class="form-2" style="margin-top:12px"><label class="isian"><span>Jadwal</span><select class="inp" name="jadwal"><option value="harian" ${cfg.jadwal !== "waktu" ? "selected" : ""}>Sekali sehari</option><option value="waktu" ${cfg.jadwal === "waktu" ? "selected" : ""}>Setiap akhir pembagian waktu (${esc(st.setelan.waktu.map((w) => w.nama).join(", "))})</option></select></label>
            <label class="isian" data-jam><span>Jam kirim (WIB) ${asumsi}</span><input class="inp" type="time" name="jam" value="${esc(cfg.jam || LAPORAN_AWAL.jam)}"></label></div></section>
          <section class="kartu"><header class="kartu-kepala"><div><h2>Grup tujuan</h2><p>Laporan grup hanya menampilkan 4 angka terakhir nomor customer</p></div><button type="button" class="btn btn-garis btn-kecil" data-grup>${ikon("ulang", 16)}Ambil daftar grup</button></header>
            <div class="grup-tujuan"><div class="atur-baris"><span><b>Manajemen</b><small>Rekap semua toko</small></span>${pilihGrup("g-manajemen", cfg.grupManajemen, "Grup manajemen")}</div>
            ${toko.map((t) => `<div class="atur-baris"><span class="nama-toko">${titik(t)}<b>${esc(t.nama)}</b></span>${pilihGrup(`g-${t.kode}`, cfg.grupToko?.[t.kode], `Grup ${t.nama}`)}</div>`).join("")}</div></section>
          <div class="salah" role="alert"></div><div class="aksi" style="margin:0"><button class="btn btn-utama">Simpan laporan grup</button></div></form>
          <div class="kolom-2"><section class="kartu"><header class="kartu-kepala"><div><h2>Pratinjau</h2><p>Isi yang sama dengan yang dikirim, memakai data sekarang</p></div></header>
            <select class="inp" id="p-ke" aria-label="Laporan yang dilihat"><option value="manajemen">Rekap manajemen</option>${toko.map((t) => `<option value="${esc(t.kode)}">${esc(t.nama)}</option>`).join("")}</select>
            <div class="pratinjau" id="p-teks" style="margin-top:12px"></div><div class="aksi"><button class="btn btn-garis" data-tes>${ikon("kirim", 18)}Kirim tes ke grup ini</button></div></section>
          <div class="form"><section class="kartu"><header class="kartu-kepala"><div><h2>Token Fonnte</h2><p>Disimpan di server, tidak bisa dibaca lagi dari aplikasi</p></div>${cfg.tokenAda ? pil("Sudah diisi", "baik") : pil("Belum diisi", "awas")}</header>
            <form id="p-token" class="deret-isian" autocomplete="off"><input class="inp" type="password" name="token" aria-label="Token Fonnte" placeholder="${cfg.tokenAda ? "Ganti token" : "Tempel token di sini"}" autocomplete="new-password" maxlength="100"><button class="btn btn-garis">Simpan token</button></form></section>
          <section class="kartu"><header class="kartu-kepala"><div><h2>Riwayat kirim</h2></div></header>${log.length ? `<ul class="riwayat-kirim">${log.slice(0, 12).map((x) => `<li>${x.ok ? pil("Berhasil", "baik") : pil("Gagal", "bahaya")}<span>${esc(x.teks)}<small>${kapan(x.at, now)}</small></span></li>`).join("")}</ul>` : kosong("Belum ada kiriman")}</section></div></div>`;
        const f = $("form", el);
        const jam = () => ($("[data-jam]", f).hidden = f.jadwal.value === "waktu");
        f.jadwal.addEventListener("change", jam);
        jam();
        f.oninput = tandaKotor;
        const ke = $("#p-ke", el);
        ke.value = pratinjau || "manajemen";
        const lihat = () => { pratinjau = ke.value; $("#p-teks", el).innerHTML = wa(teks(ke.value)); };
        ke.onchange = lihat;
        lihat();
        const susun = () => ({ aktif: f.aktif.checked, jadwal: f.jadwal.value, jam: f.jam.value || LAPORAN_AWAL.jam, grupManajemen: f["g-manajemen"].value, grupToko: Object.fromEntries(toko.map((t) => [t.kode, f[`g-${t.kode}`].value]).filter(([, v]) => v)) });
        f.onsubmit = async (e) => {
          e.preventDefault();
          const baru = susun();
          const salah = $(".salah", f);
          salah.textContent = baru.aktif && !baru.grupManajemen && !Object.keys(baru.grupToko).length ? "Pilih minimal satu grup tujuan sebelum menyalakan laporan." : baru.aktif && !cfg.tokenAda ? "Isi token Fonnte dulu sebelum menyalakan laporan." : "";
          if (salah.textContent) return;
          try {
            await sibuk($(".btn-utama", f), "Menyimpan", () => st.data.simpanLaporan(baru));
            kotor = false;
            toast(baru.aktif ? "Laporan grup menyala." : "Laporan grup dimatikan.", "ok");
          } catch (x) {
            salah.textContent = `Gagal disimpan: ${x.message}`;
          }
        };
        $("[data-grup]", el).onclick = async (e) => {
          try {
            const n = await sibuk(e.currentTarget, "Mengambil", () => st.data.ambilGrup());
            toast(`${n} grup ditemukan.`, "ok");
          } catch (x) {
            toast(`Gagal: ${x.message}`, "galat", 6000);
          }
        };
        $("[data-tes]", el).onclick = async (e) => {
          const b = e.currentTarget;
          const id = ke.value === "manajemen" ? f["g-manajemen"].value : f[`g-${ke.value}`].value;
          const nama = (cfg.grup || []).find((g) => g.id === id)?.nama;
          if (!id) return toast("Pilih grup tujuannya dulu.", "awas");
          if (!(await tanya(`Laporan ini dikirim sekarang ke grup "${nama || id}". Semua anggota grup akan membacanya.`, { judul: "Kirim tes", ya: "Kirim sekarang" }))) return;
          try {
            await sibuk(b, "Mengirim", () => st.data.tesLaporan({ ke: ke.value, grup: id, nama }));
            toast("Tes diproses, hasilnya ada di Riwayat kirim.", "ok");
          } catch (x) {
            toast(`Gagal: ${x.message}`, "galat", 6000);
          }
        };
        $("#p-token", el).onsubmit = async (e) => {
          e.preventDefault();
          const v = e.target.token.value.trim();
          if (v.length < 8) return toast("Token terlalu pendek.", "awas");
          try {
            await sibuk($("button", e.target), "Menyimpan", () => st.data.simpanToken(v));
            toast("Token disimpan.", "ok");
          } catch (x) {
            toast(`Gagal: ${x.message}`, "galat", 6000);
          }
        };
      }
      lepas = st.data.tontonLaporan((x) => {
        const awal = !cfg;
        const grupBaru = (x.grup || []).length !== (cfg?.grup || []).length;
        cfg = x;
        if (awal || !kotor || grupBaru) gambar();
      });
    }

    const TAMPIL = {
      target,
      kata,
      alasan: () => daftarSunting({ kunci: "alasan", judul: "Alasan tidak closing", ket: "Dipilih kru saat menandai chat yang tidak jadi beli. Daftar pendek lebih rajin diisi", contoh: "Contoh: Harga tidak cocok" }),
      review: () => daftarSunting({ kunci: "review", judul: "Checklist review", ket: "Pertanyaan Ya atau Tidak saat menilai chat. Skor = jumlah Ya dibagi yang dijawab", contoh: "Contoh: Salam pembuka", denganKet: true }),
      laporan,
    };
    function buka(k) {
      lepas && lepas();
      lepas = null;
      kotor = false;
      tabAktif = k;
      $$("[data-tab]", el).forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === k)));
      TAMPIL[k]();
    }
    el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-tab]");
      if (!b || b.dataset.tab === tabAktif) return;
      if (kotor && !(await tanya("Perubahan di bagian ini belum disimpan dan akan hilang.", { judul: "Pindah bagian", ya: "Pindah tanpa menyimpan" }))) return;
      buka(b.dataset.tab);
    });
    buka(tabAktif);
    return {
      perbarui: (apa) => apa === "dasar" && !kotor && tabAktif !== "laporan" && buka(tabAktif),
      bolehPergi: async () => !kotor || !!(await tanya("Perubahan di Pengaturan belum disimpan dan akan hilang.", { judul: "Tinggalkan halaman", ya: "Tinggalkan" })),
      tutup: () => lepas && lepas(),
    };
  },
};
