// Alur chat: pesan masuk → sesi yang tepat → dihitung ulang dengan mesin yang sama dengan web → ditulis ke database.
// Urutan datangnya pesan tidak penting: riwayat lama, pesan yang tertunda, dan pesan kembar semuanya jatuh di sesi yang benar.
import { MAKS_TUNGGU, hitungSesi, urutkanPesan } from "../../shared/engine.mjs";

const JAM = 3600e3;
const HARI = 24 * JAM;
const MAKS_PESAN = 500; // batas isi satu dokumen database. Obrolan yang lebih panjang dilanjutkan di sesi berikutnya
const MAKS_SESI_KONTAK = 60;
const KEMBAR_TELEPON = 15 * 60e3; // satu panggilan bisa tercatat dua kali: dari kabar panggilan dan dari catatan panggilan di chat
const adaLama = (teks) => /tersambung \d/.test(teks || "");
export const MIN_SERING = 5; // nomor yang sesinya belum sebanyak ini tidak perlu dihitung, supaya hemat kuota baca

export class Alur {
  /**
   * gudang      baca dan tulis database
   * setelan()   pengaturan terbaru, toko(kode) dokumen toko, kru(kode) nama depan orang toko itu
   * nama(kode, nomor) → { nama, namaWa }, pernahChat(kode, nomor) menurut buku kontak HP toko
   * saatNomor(nomor, jumlahToko, jumlahChat) dipanggil saat sebuah nomor memulai sesi baru. Keduanya dalam 30 hari terakhir
   */
  constructor({ gudang, catat, setelan, toko, kru = () => [], nama = () => ({ nama: "", namaWa: "" }), pernahChat = () => false, saatNomor = () => {}, jam = Date.now }) {
    Object.assign(this, { gudang, catat, setelan, toko, kru, nama, pernahChat, saatNomor, jam });
    this.keadaan = new Map(); // kode toko -> { kontak: Map(nomor -> { sesi, sejak }), antre }
    this.lengkapSejak = Infinity; // semua sesi yang berakhir setelah waktu ini sudah ada di memori
    this.gagal = []; // pesan yang belum bisa diproses karena database tidak menjawab, dicoba lagi lewat ulangi()
  }

  #jeda() {
    return (this.setelan().jedaSesiJam || 12) * JAM;
  }
  /** Sejauh ini ke belakang sesi harus ada di memori: chat yang customer-nya masih menunggu belum selesai walaupun jeda sesinya sudah lewat. */
  #mundur() {
    return Math.max(this.#jeda(), MAKS_TUNGGU);
  }
  #ruang(kode) {
    if (!this.keadaan.has(kode)) this.keadaan.set(kode, { kontak: new Map(), antre: Promise.resolve() });
    return this.keadaan.get(kode);
  }
  /** Pekerjaan satu toko dijalankan berurutan supaya dua pesan tidak menulis sesi yang sama bersamaan. */
  #antre(kode, kerja) {
    const r = this.#ruang(kode);
    const hasil = r.antre.then(kerja);
    r.antre = hasil.catch(() => {});
    return hasil;
  }
  /** Tunggu semua pekerjaan yang sedang berjalan. */
  async selesai() {
    await Promise.all([...this.keadaan.values()].map((r) => r.antre));
  }

  /** Dipanggil sekali saat menyala. terakhirHidup = kapan penghubung terakhir melapor sebelum mati. */
  async muat(terakhirHidup = 0) {
    const kini = this.jam();
    const mundur = this.#mundur() + JAM;
    const sejak = Math.max(Math.min(kini, terakhirHidup || kini) - mundur, kini - 14 * HARI);
    const semua = await this.gudang.sesiTerbuka(sejak);
    for (const s of semua) {
      const m = this.#ruang(s.toko).kontak;
      if (!m.has(s.nomor)) m.set(s.nomor, { sesi: [], sejak: null });
      m.get(s.nomor).sesi.push({ ...s, pesan: undefined });
    }
    this.lengkapSejak = sejak;
    return semua.length;
  }

  /** Sesi kontak ini di memori. Bila pesannya lebih tua dari yang ada di memori, sesinya diambil dulu dari database. */
  async #kontak(kode, nomor, sampaiMundur) {
    const m = this.#ruang(kode).kontak;
    if (!m.has(nomor)) m.set(nomor, { sesi: [], sejak: null });
    const k = m.get(nomor);
    if (sampaiMundur < (k.sejak ?? this.lengkapSejak)) {
      const { sesi, penuh } = await this.gudang.sesiKontak(kode, `${kode}_${nomor}`, MAKS_SESI_KONTAK);
      const ada = new Map(k.sesi.map((s) => [s.id, s]));
      k.sesi = [...sesi.filter((s) => !ada.has(s.id)).map((s) => ({ ...s, pesan: undefined })), ...k.sesi].sort((a, b) => a.mulai - b.mulai);
      k.sejak = penuh ? sesi[0].akhir : -Infinity;
    }
    return k;
  }
  async #isiChat(s) {
    if (s.pesan === undefined) s.pesan = await this.gudang.chat(s.id);
    return s.pesan;
  }

  /** daftar: [{ nomor, lid, namaWa, pesan }]. sudahLama = nomor yang terbukti pernah chat sebelum riwayat yang dibaca. */
  terima(kode, daftar, { sudahLama } = {}) {
    if (!daftar.length) return Promise.resolve(0);
    return this.#antre(kode, async () => {
      const per = new Map();
      for (const m of daftar) {
        if (!per.has(m.nomor)) per.set(m.nomor, []);
        per.get(m.nomor).push(m);
      }
      let n = 0;
      for (const [nomor, isi] of per) {
        try {
          n += await this.#satuNomor(kode, nomor, isi, sudahLama);
        } catch (e) {
          // Satu nomor yang bermasalah tidak boleh menahan nomor lain. Pesannya disimpan untuk dicoba lagi, nomornya tidak ditulis di log.
          this.gagal.push({ kode, daftar: isi });
          this.catat.error({ toko: kode, err: e.message }, "chat satu nomor belum bisa diproses, dicoba lagi");
        }
      }
      return n;
    });
  }
  /** Coba lagi pesan yang tadi gagal. */
  async ulangi() {
    const kerja = this.gagal;
    this.gagal = [];
    for (const { kode, daftar } of kerja) await this.terima(kode, daftar);
    return kerja.length;
  }

  async #satuNomor(kode, nomor, isi, sudahLama) {
    const jeda = this.#jeda();
    isi.sort((a, b) => a.pesan.at - b.pesan.at);
    const lid = isi.find((m) => m.lid && m.lid !== nomor)?.lid;
    if (lid) this.#sambungLid(kode, lid, nomor);
    const k = await this.#kontak(kode, nomor, isi[0].pesan.at - this.#mundur());
    const berubah = new Set();
    const baru = [];
    let n = 0;
    for (const { pesan } of isi) {
      const s = await this.#cariSesi(k, pesan, jeda, berubah);
      if (s === null) continue; // isi sesinya sudah dihapus karena lewat masa simpan
      if (pesan.tipe === "telepon") {
        // Telepon hanya dihitung sebagai balasan di chat yang sudah ada. Telepon tanpa chat tidak membuka chat baru.
        if (!s) continue;
        const kembar = s.pesan.find((x) => x.tipe === "telepon" && x.id !== pesan.id && Math.abs(x.at - pesan.at) <= KEMBAR_TELEPON);
        if (kembar) {
          // Catatan yang memuat lama panggilan lebih lengkap daripada kabar "diangkat".
          if (adaLama(pesan.teks) && !adaLama(kembar.teks)) {
            kembar.teks = pesan.teks;
            berubah.add(s);
          }
          continue;
        }
      }
      if (s) {
        if (s.pesan.some((x) => x.id === pesan.id)) continue;
        s.pesan.push(pesan);
        s.mulai = Math.min(s.mulai, pesan.at);
        s.akhir = Math.max(s.akhir, pesan.at);
        berubah.add(s);
      } else {
        const x = { id: `${kode}_${nomor}_${pesan.at}`, toko: kode, nomor, kontak: `${kode}_${nomor}`, mulai: pesan.at, akhir: pesan.at, pesan: [pesan], baru: true };
        k.sesi.push(x);
        k.sesi.sort((a, b) => a.mulai - b.mulai);
        berubah.add(x);
        baru.push(x);
      }
      n++;
    }
    if (!berubah.size) return 0;
    if (baru.length) await this.#kenalan(kode, nomor, k, baru, sudahLama);
    const nama = this.nama(kode, nomor);
    for (const s of berubah) this.#simpan(s, nama);
    return n;
  }

  /** Sesi tempat pesan ini berada, undefined bila perlu sesi baru, null bila isi sesinya sudah tidak disimpan. */
  async #cariSesi(k, pesan, jeda, berubah) {
    const cocok = k.sesi.filter((s) => pesan.at >= s.mulai - jeda && pesan.at <= s.akhir + jeda);
    if (!cocok.length) return pesan.arah === "keluar" ? this.#sesiMenunggu(k, pesan, berubah) : undefined;
    const jarak = (s) => (pesan.at < s.mulai ? s.mulai - pesan.at : pesan.at > s.akhir ? pesan.at - s.akhir : 0);
    // Pesan yang sudah pernah dicatat harus kembali ke sesinya sendiri, jadi semua sesi yang cocok diperiksa isinya.
    let pilih;
    for (const s of cocok.sort((a, b) => jarak(a) - jarak(b))) {
      const isi = await this.#isiChat(s);
      if (!isi) {
        if (pesan.at <= s.akhir) return null;
        continue;
      }
      if (isi.some((x) => x.id === pesan.id)) return s;
      if (!pilih && isi.length < MAKS_PESAN) pilih = s;
    }
    return pilih;
  }

  /**
   * Balasan toko yang datang sesudah jeda sesi. Bila chat terakhir nomor ini masih menunggu balasan dan belum lewat batas menunggu,
   * balasannya milik chat itu, bukan chat baru. Chat customer yang datang sesudah jeda sesi tetap jadi chat baru.
   */
  async #sesiMenunggu(k, pesan, berubah) {
    const s = k.sesi.findLast((x) => x.akhir < pesan.at);
    if (!s || pesan.at - s.akhir >= MAKS_TUNGGU) return undefined;
    // Tanda di memori hanya penyaring. Sesi yang baru saja diisi di rombongan ini belum dihitung ulang, jadi dilihat dari isinya.
    if (!s.menunggu && !berubah.has(s)) return undefined;
    const isi = await this.#isiChat(s);
    if (!isi || !isi.length || isi.length >= MAKS_PESAN) return undefined;
    return hitungSesi(urutkanPesan(isi), this.toko(s.toko), this.setelan(), { kru: this.kru(s.toko) }).menunggu ? s : undefined;
  }

  /** Nomor baru atau bukan, sudah chat ke berapa toko, dan seberapa sering. Satu permintaan untuk setiap sesi baru. */
  async #kenalan(kode, nomor, k, baru, sudahLama) {
    const catatan = await this.gudang.kontakNomor(nomor);
    const disini = catatan.find((x) => x.toko === kode);
    const paling = k.sesi[0];
    for (const s of baru) s.kontakBaru = false;
    if (baru.includes(paling) && !sudahLama?.has(nomor)) {
      const ditandai = k.sesi.find((s) => s.kontakBaru);
      if (ditandai) {
        // Riwayat yang lebih lama menyusul: tanda "nomor baru" pindah ke sesi paling awal.
        ditandai.kontakBaru = false;
        this.gudang.simpanSesi(ditandai.id, { kontakBaru: false });
        paling.kontakBaru = true;
      } else paling.kontakBaru = !disini && !this.pernahChat(kode, nomor) && k.sesi.every((s) => baru.includes(s));
    }
    const akhir = Math.max(...k.sesi.map((s) => s.akhir));
    const pertama = Math.min(paling.mulai, disini?.pertama ?? Infinity);
    this.gudang.simpanKontak(`${kode}_${nomor}`, { toko: kode, nomor, pertama, terakhir: Math.max(akhir, disini?.terakhir || 0), sesi: baru.length, ...this.nama(kode, nomor) });
    const batas = this.jam() - 30 * HARI;
    const toko = new Set(catatan.filter((x) => x.terakhir >= batas).map((x) => x.toko));
    if (akhir >= batas) toko.add(kode);
    const jumlah = (disini?.sesi || 0) + baru.length < MIN_SERING ? 0 : await this.jumlahChat(kode, nomor, batas, k.sesi);
    this.saatNomor(nomor, toko.size, jumlah);
  }
  /** Berapa kali nomor ini chat dengan toko ini sejak waktu itu. diMemori = sesi yang mungkin belum tertulis. */
  async jumlahChat(kode, nomor, sejak, diMemori = []) {
    const { sesi } = await this.gudang.sesiKontak(kode, `${kode}_${nomor}`, MAKS_SESI_KONTAK);
    return new Set([...sesi, ...diMemori].filter((s) => s.mulai >= sejak).map((s) => s.id)).size;
  }
  /** Sekali sehari: hitung lagi nomor yang chat ke banyak toko atau sering chat, supaya yang sudah jarang keluar sendiri dari Perlu dicek. */
  async hitungLagiNomor(internal) {
    const batas = this.jam() - 30 * HARI;
    for (const n of new Set([...Object.keys(internal.multi), ...Object.keys(internal.sering)])) {
      const catatan = (await this.gudang.kontakNomor(n)).filter((x) => x.terakhir >= batas);
      internal.aturBanyak(n, new Set(catatan.map((x) => x.toko)).size);
      if (!internal.sering[n]) continue;
      const jumlah = [];
      for (const x of catatan) jumlah.push((x.sesi || 0) < MIN_SERING ? 0 : await this.jumlahChat(x.toko, n, batas));
      internal.aturSering(n, Math.max(0, ...jumlah), { tepat: true });
    }
  }

  #simpan(s, nama) {
    const pesan = urutkanPesan(s.pesan);
    s.pesan = pesan;
    const hasil = hitungSesi(pesan, this.toko(s.toko), this.setelan(), { kru: this.kru(s.toko) });
    s.mulai = hasil.mulai;
    s.akhir = hasil.akhir;
    s.menunggu = hasil.menunggu;
    const isi = { ...hasil, toko: s.toko, kontak: s.kontak, nomor: s.nomor };
    // Nama yang belum terbaca, misalnya sesudah HP toko ditautkan ulang, tidak menghapus nama yang sudah tersimpan.
    if (s.baru || nama.nama) Object.assign(isi, nama);
    if (s.baru) isi.kontakBaru = !!s.kontakBaru;
    s.baru = false;
    this.gudang.simpanSesi(s.id, isi);
    this.gudang.simpanChat(s.id, { toko: s.toko, kontak: s.kontak, akhir: s.akhir, pesan });
  }

  /** WhatsApp baru membuka nomor asli dari alamat tersembunyi: sesi yang masih berjalan dilanjutkan dengan nomor aslinya. */
  #sambungLid(kode, lid, nomor) {
    const m = this.#ruang(kode).kontak;
    const lama = m.get(lid);
    if (!lama) return;
    m.delete(lid);
    if (!m.has(nomor)) m.set(nomor, { sesi: [], sejak: null });
    const k = m.get(nomor);
    if (!lama.sesi.length) return;
    for (const s of lama.sesi) {
      s.nomor = nomor;
      s.kontak = `${kode}_${nomor}`;
      k.sesi.push(s);
      this.gudang.simpanSesi(s.id, { nomor, kontak: s.kontak });
    }
    k.sesi.sort((a, b) => a.mulai - b.mulai);
    this.gudang.simpanKontak(`${kode}_${nomor}`, { toko: kode, nomor, pertama: k.sesi[0].mulai, terakhir: k.sesi.at(-1).akhir, sesi: lama.sesi.length });
  }

  /** Nomor ini terbukti sudah chat sebelum riwayat yang dibaca, jadi bukan nomor baru. */
  tandaiLama(kode, nomor) {
    return this.#antre(kode, () => {
      const m = this.#ruang(kode).kontak;
      for (const n of nomor)
        for (const s of m.get(n)?.sesi || []) {
          if (!s.kontakBaru) continue;
          s.kontakBaru = false;
          this.gudang.simpanSesi(s.id, { kontakBaru: false });
        }
    });
  }

  /** Nama kontak di HP toko diganti, misalnya disimpan jadi "SCM Budi": semua chat nomor itu ikut berganti nama. */
  gantiNama(kode, nomor) {
    return this.#antre(kode, async () => {
      const { nama, namaWa } = this.nama(kode, nomor);
      if (!nama) return 0;
      const { sesi } = await this.gudang.sesiKontak(kode, `${kode}_${nomor}`, MAKS_SESI_KONTAK);
      const beda = sesi.filter((s) => s.nama !== nama || s.namaWa !== namaWa);
      for (const s of beda) this.gudang.simpanSesi(s.id, { nama, namaWa });
      if (beda.length) this.gudang.simpanKontak(`${kode}_${nomor}`, { nama, namaWa });
      return beda.length;
    });
  }

  /**
   * Buang dari memori sesi yang pasti sudah selesai. Lewat antrean toko: riwayat lama yang sedang dicatat belum ditulis ke database,
   * jadi isinya tidak boleh dilepas di tengah jalan.
   */
  bersihkan() {
    const batas = this.jam() - this.#mundur() - JAM;
    const lepasIsi = this.jam() - this.#jeda() - JAM;
    this.lengkapSejak = Math.max(this.lengkapSejak, batas); // dinaikkan lebih dulu: yang lebih tua dibaca lagi dari database, tidak dianggap belum ada
    return Promise.all([...this.keadaan].map(([kode, r]) => this.#antre(kode, () => {
      for (const [nomor, k] of r.kontak) {
        k.sesi = k.sesi.filter((s) => s.akhir >= batas);
        // Sesi yang jeda sesinya sudah lewat hanya diingat ringkasnya. Isinya sudah ditulis, dan dibaca lagi dari database bila ternyata dibalas.
        for (const s of k.sesi) if (s.akhir < lepasIsi) s.pesan = undefined;
        k.sejak = null;
        if (!k.sesi.length) r.kontak.delete(nomor);
      }
    })));
  }

  /**
   * Hitung ulang semua sesi yang isi chatnya masih ada, dengan pengaturan terbaru.
   * Yang ditulis hanya yang angkanya berubah. Hasil dan review dari orang tidak disentuh.
   */
  async hitungUlang() {
    const { n, berubah } = await this.#semuaSesi((hasil, lama) => (Object.keys(hasil).every((x) => sama(hasil[x], lama[x])) ? null : hasil));
    this.catat.info({ n, berubah }, "hitung ulang selesai");
    return n;
  }

  /**
   * Angka yang baru ada di versi ini, misalnya nota belanja, dihitung juga untuk chat lama yang isinya masih disimpan.
   * Yang ditulis hanya angka yang belum ada di sesi itu dan ada isinya. Angka lain, hasil, dan review tidak disentuh.
   * Satu lagi: chat yang dulu tertulis menunggu tetapi menurut hitungan sekarang sudah ditutup customer (misalnya ucapan pamit) berhenti menunggu.
   * Hanya ke arah itu, chat yang tidak menunggu tidak pernah dibuat menunggu dari sini.
   */
  async lengkapi() {
    const h = await this.#semuaSesi((hasil, lama) => {
      const isi = Object.fromEntries(Object.entries(hasil).filter(([k, v]) => !(k in lama) && v !== null && v !== false && v !== 0 && v !== "" && !(Array.isArray(v) && !v.length)));
      if (lama.menunggu === true && hasil.menunggu === false) Object.assign(isi, { menunggu: false, menungguSejak: null });
      return Object.keys(isi).length ? isi : null;
    });
    this.catat.info(h, "angka baru dilengkapi di chat lama");
    return h;
  }

  /** Hitung setiap sesi yang isi chatnya masih ada. `pilih(hasil, lama)` memberi isi yang ditulis, atau null bila tidak ada yang perlu ditulis. */
  async #semuaSesi(pilih) {
    await this.gudang.kuras({ paksa: true });
    let n = 0;
    let berubah = 0;
    for await (const { id, toko, kontak, pesan, lama } of this.gudang.semuaChat()) {
      if (!pesan.length || !lama || !this.toko(toko)) continue;
      // Lewat antrean toko, dan memakai isi terbaru di memori, supaya chat yang masuk di saat yang sama tidak hilang.
      await this.#antre(toko, () => {
        const hidup = this.#ruang(toko).kontak.get(kontak.slice(toko.length + 1))?.sesi.find((s) => s.id === id)?.pesan;
        const isi = pilih(hitungSesi(urutkanPesan(hidup || pesan), this.toko(toko), this.setelan(), { kru: this.kru(toko) }), lama);
        if (!isi) return;
        this.gudang.simpanSesi(id, isi);
        berubah++;
      });
      n++;
      if (n % 400 === 0) await this.gudang.kuras({ paksa: true });
    }
    await this.gudang.kuras({ paksa: true });
    return { n, berubah };
  }
}
const sama = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
