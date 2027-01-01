// Database penitip tiruan untuk uji kurir: cukup dokumen, transaksi, pencarian sederhana, dan pemantau.
import { FieldValue } from "firebase-admin/firestore";

const HAPUS = FieldValue.delete();
const cocok = { "==": (x, v) => x === v, in: (x, v) => v.includes(x), "<": (x, v) => x !== undefined && x < v };

export function kotakTiruan() {
  const isi = new Map(); // koleksi -> id -> data
  const pemantau = [];
  const k = { galat: null, tulisan: [] };
  const kol = (n) => (isi.has(n) || isi.set(n, new Map()), isi.get(n));
  const cek = () => { if (k.galat) throw k.galat; };
  const salin = (x) => (x === undefined ? undefined : Object.fromEntries(Object.entries(x).map(([a, b]) => [a, Buffer.isBuffer(b) ? b : structuredClone(b)])));
  function beriTahu() {
    for (const p of pemantau) {
      const kini = new Map(p.cari().map((d) => [d.id, d]));
      const ubah = [...kini.values()].filter((d) => !p.lama.has(d.id)).map((doc) => ({ type: "added", doc }));
      for (const id of p.lama) if (!kini.has(id)) ubah.push({ type: "removed", doc: { id } });
      p.lama = new Set(kini.keys());
      if (ubah.length || !p.pernah) p.pernah = true, queueMicrotask(() => p.saat({ docChanges: () => ubah }));
    }
  }
  const pasang = (n, id, data, ada) => {
    cek();
    if (ada && !kol(n).has(id)) throw Object.assign(new Error("tidak ada dokumennya"), { code: 5 });
    const baru = ada ? { ...kol(n).get(id) } : {};
    for (const [a, b] of Object.entries(data)) if (b === undefined) continue; else if (HAPUS.isEqual(b)) delete baru[a]; else baru[a] = b;
    kol(n).set(id, baru);
    k.tulisan.push(`${n}/${id}`);
    beriTahu();
  };
  const ref = (n, id) => ({
    id,
    get: async () => (cek(), cap(n, id)),
    set: async (data, { merge } = {}) => pasang(n, id, merge && kol(n).has(id) ? { ...kol(n).get(id), ...data } : data, false),
    update: async (data) => pasang(n, id, data, true),
    delete: async () => { cek(); kol(n).delete(id); beriTahu(); },
    tulis: (data, jenis) => pasang(n, id, jenis === "merge" ? { ...kol(n).get(id), ...data } : data, jenis === "update"),
  });
  const cap = (n, id) => ({ id, exists: kol(n).has(id), data: () => salin(kol(n).get(id)), ref: ref(n, id) });
  const pilih = (n, syarat, batas = Infinity) => {
    const cari = () => [...kol(n).keys()].filter((id) => syarat.every(([f, op, v]) => cocok[op](kol(n).get(id)[f], v))).slice(0, batas).map((id) => cap(n, id));
    return {
      where: (...s) => pilih(n, [...syarat, s], batas),
      limit: (x) => pilih(n, syarat, x),
      get: async () => (cek(), { docs: cari() }),
      onSnapshot(saat, gagal) {
        const p = { cari, saat, gagal, lama: new Set() };
        if (k.galat) return queueMicrotask(() => gagal(k.galat)), () => {};
        pemantau.push(p);
        beriTahu();
        return () => void pemantau.splice(pemantau.indexOf(p), 1);
      },
    };
  };
  return Object.assign(k, {
    baca: (n, id) => salin(kol(n).get(id)),
    semua: (n) => [...kol(n).keys()],
    putuskanPemantau: (e) => pemantau.splice(0).forEach((p) => p.gagal(e)),
    collection: (n) => ({ ...pilih(n, []), doc: (id) => ref(n, id) }),
    // Transaksi dijalankan utuh satu per satu, seperti hasil akhirnya di database asli.
    async runTransaction(kerja) {
      cek();
      const tulis = [];
      const hasil = await kerja({ get: (r) => r.get(), set: (r, d, o) => void tulis.push(() => r.tulis(d, o?.merge ? "merge" : "set")), update: (r, d) => void tulis.push(() => r.tulis(d, "update")) });
      tulis.forEach((f) => f());
      return hasil;
    },
  });
}
