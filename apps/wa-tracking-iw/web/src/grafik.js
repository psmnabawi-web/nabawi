// Grafik kecil buatan sendiri (SVG dan HTML), supaya ringan di HP dan warnanya ikut toko yang dibuka.
// Setiap grafik punya: keterangan saat disentuh, tombol panah di keyboard, dan tampilan tabel.
import { angka, esc, $, $$, ikon } from "./ui.js";

/* ---------- keterangan melayang ---------- */
let tip;
function tampilkanTip(isi, x, y) {
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "tip";
    tip.setAttribute("role", "status");
    document.body.appendChild(tip);
  }
  tip.innerHTML = isi;
  tip.style.display = "block";
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2))}px`;
  tip.style.top = `${y - r.height - 12 < 8 ? y + 16 : y - r.height - 12}px`;
}
export const sembunyikanTip = () => tip && (tip.style.display = "none");
addEventListener("scroll", sembunyikanTip, { passive: true, capture: true });

/* ---------- bingkai: judul, tombol tabel, isi ---------- */
export function bingkai({ id, judul, ket = "", tabel, isi = "", kelas = "" }) {
  const t = tabel
    ? `<div class="grafik-tabel gulung" hidden><table class="tbl"><thead><tr>${tabel.kepala.map((k, i) => `<th${i ? ' class="ka"' : ""}>${esc(k)}</th>`).join("")}</tr></thead>
       <tbody>${tabel.baris.map((b) => `<tr>${b.map((v, i) => `<td${i ? ' class="ka"' : ""}>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
    : "";
  return `<section class="kartu grafik-kartu ${kelas}" data-bingkai="${id}">
    <header class="kartu-kepala"><div><h2>${esc(judul)}</h2>${ket ? `<p>${ket}</p>` : ""}</div>
    ${tabel ? `<button class="btn btn-kecil btn-garis" data-lihat-tabel aria-pressed="false">${ikon("tabel", 16)}<span>Tabel</span></button>` : ""}</header>
    <div class="grafik-isi" data-grafik="${id}">${isi}</div>${t}</section>`;
}
export function pasangTombolTabel(akar) {
  $$("[data-lihat-tabel]", akar).forEach((b) => {
    b.onclick = () => {
      const k = b.closest("[data-bingkai]");
      const tabel = $(".grafik-tabel", k);
      const buka = tabel.hidden;
      tabel.hidden = !buka;
      $(".grafik-isi", k).hidden = buka;
      b.setAttribute("aria-pressed", String(buka));
      $("span", b).textContent = buka ? "Grafik" : "Tabel";
    };
  });
}

/* ---------- alat gambar ---------- */
const pengamat = new WeakMap();
function gambarUlang(el, gambar) {
  const lama = pengamat.get(el);
  if (lama) lama.disconnect();
  let lebar = 0;
  const p = new ResizeObserver(() => {
    const w = el.clientWidth;
    if (w && Math.abs(w - lebar) > 1) {
      lebar = w;
      gambar(w);
    }
  });
  p.observe(el);
  pengamat.set(el, p);
  if (el.clientWidth) {
    lebar = el.clientWidth;
    gambar(lebar);
  }
}
/** Angka sumbu yang bulat: 0, 5, 10, ... */
function skala(maks, n = 4) {
  if (maks <= 0) return [0, 1];
  const kasar = maks / n;
  const pangkat = 10 ** Math.floor(Math.log10(kasar));
  const langkah = Math.max(1, [1, 2, 2.5, 5, 10].map((k) => k * pangkat).find((k) => k >= kasar && (pangkat >= 10 || Number.isInteger(k))) || 1);
  const out = [];
  for (let v = 0; v < maks + langkah; v += langkah) out.push(v);
  return out;
}
const batangAtas = (x, y, w, h, r) => {
  const j = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + j}Q${x},${y} ${x + j},${y}H${x + w - j}Q${x + w},${y} ${x + w},${y + j}V${y + h}Z`;
};
/** Sentuh, arahkan, atau tombol panah: pilih titik terdekat lalu tampilkan keterangannya. */
function interaksi(el, { n, cariX, isi, saat }) {
  let i = -1;
  const pilih = (k) => {
    i = k;
    saat(k);
    if (k < 0) return sembunyikanTip();
    const svg = $("svg", el);
    const r = svg.getBoundingClientRect();
    const [x, y] = cariX(k);
    tampilkanTip(isi(k), r.left + x, r.top + y);
  };
  el.onpointermove = (e) => {
    const r = $("svg", el).getBoundingClientRect();
    let dekat = -1, jarak = 1e9;
    for (let k = 0; k < n; k++) {
      const d = Math.abs(cariX(k)[0] - (e.clientX - r.left));
      if (d < jarak) { jarak = d; dekat = k; }
    }
    if (dekat !== i) pilih(dekat);
  };
  el.onpointerdown = el.onpointermove;
  el.onpointerleave = () => pilih(-1);
  el.onblur = () => pilih(-1);
  el.onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      pilih(Math.max(0, Math.min(n - 1, (i < 0 ? (e.key === "ArrowRight" ? -1 : n) : i) + (e.key === "ArrowRight" ? 1 : -1))));
    }
    if (e.key === "Escape") pilih(-1);
  };
}

/* ---------- kolom ---------- */
/** data: [{ label, pendek, nilai, ket }]. pita: [awal, akhir] = kolom yang diberi latar (jam buka). */
export function kolom(el, { data, tinggi = 210, format = String, nama, satuan = "", pita = null, namaPita = "", ringkas }) {
  el.tabIndex = 0;
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", ringkas || nama);
  gambarUlang(el, (W) => {
    const m = { kiri: 34, kanan: 6, atas: 20, bawah: 26 };
    const w = W - m.kiri - m.kanan, h = tinggi - m.atas - m.bawah;
    const maks = Math.max(...data.map((d) => d.nilai || 0), 0);
    const sumbu = skala(maks);
    const atas = sumbu[sumbu.length - 1];
    const slot = w / data.length;
    const lebar = Math.max(2, Math.min(24, slot - 2));
    const x = (i) => m.kiri + slot * i + (slot - lebar) / 2;
    const y = (v) => m.atas + h - (v / atas) * h;
    const puncak = data.findIndex((d) => d.nilai === maks);
    // Nama pita ditulis di sisi dan ketinggian yang jauh dari angka tertinggi supaya tidak bertumpuk, juga di layar HP.
    const pitaAtas = y(maks) - 6 > m.atas + 8;
    const pitaKanan = pita && puncak < (pita[0] + pita[1]) / 2;
    const teksPita = pita ? `<text x="${m.kiri + slot * (pitaKanan ? pita[1] : pita[0]) + (pitaKanan ? -6 : 6)}" y="${pitaAtas ? m.atas - 6 : m.atas + 14}" class="g-teks ${pitaKanan ? "g-ka" : ""}">${esc(namaPita)}</text>` : "";
    const tiap = Math.ceil(data.length / Math.max(2, Math.floor(w / 52)));
    el.innerHTML = `<svg viewBox="0 0 ${W} ${tinggi}" width="${W}" height="${tinggi}" aria-hidden="true">
      ${pita ? `<rect x="${m.kiri + slot * pita[0]}" y="${m.atas}" width="${slot * (pita[1] - pita[0])}" height="${h}" class="g-pita"/>${teksPita}` : ""}
      ${sumbu.map((v) => `<line x1="${m.kiri}" x2="${W - m.kanan}" y1="${y(v)}" y2="${y(v)}" class="${v ? "g-kisi" : "g-dasar"}"/><text x="${m.kiri - 8}" y="${y(v) + 4}" class="g-teks g-ka">${esc(format(v))}</text>`).join("")}
      ${data.map((d, i) => (d.nilai > 0 ? `<path class="g-isi" data-i="${i}" d="${batangAtas(x(i), y(d.nilai), lebar, y(0) - y(d.nilai), 4)}"/>` : "")).join("")}
      ${maks > 0 ? `<text x="${Math.max(m.kiri + 10, Math.min(W - 16, x(puncak) + lebar / 2))}" y="${y(maks) - 6}" class="g-angka">${esc(format(maks))}</text>` : ""}
      ${data.map((d, i) => (i % tiap === 0 ? `<text x="${x(i) + lebar / 2}" y="${tinggi - 8}" class="g-teks g-tg">${esc(d.pendek ?? d.label)}</text>` : "")).join("")}
    </svg>`;
    interaksi(el, {
      n: data.length,
      cariX: (i) => [x(i) + lebar / 2, y(data[i].nilai || 0)],
      isi: (i) => `<b>${esc(data[i].label)}</b><span>${esc(nama)}: ${esc(format(data[i].nilai || 0))}${satuan ? ` ${esc(satuan)}` : ""}</span>${data[i].ket ? `<span>${esc(data[i].ket)}</span>` : ""}`,
      saat: (k) => $$(".g-isi", el).forEach((p) => p.classList.toggle("redup", k >= 0 && Number(p.dataset.i) !== k)),
    });
  });
}

/* ---------- garis persen dengan target ---------- */
export function garisPersen(el, { data, target, namaTarget, tinggi = 210, nama, ringkas }) {
  el.tabIndex = 0;
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", ringkas || nama);
  gambarUlang(el, (W) => {
    const m = { kiri: 44, kanan: 12, atas: 20, bawah: 26 };
    const w = W - m.kiri - m.kanan, h = tinggi - m.atas - m.bawah;
    const x = (i) => m.kiri + (data.length > 1 ? (w * i) / (data.length - 1) : w / 2);
    const y = (v) => m.atas + h - v * h;
    const jalur = [];
    let buka = false;
    data.forEach((d, i) => {
      if (d.nilai === null) { buka = false; return; }
      jalur.push(`${buka ? "L" : "M"}${x(i).toFixed(1)},${y(d.nilai).toFixed(1)}`);
      buka = true;
    });
    const terakhir = data.reduce((a, d, i) => (d.nilai !== null ? i : a), -1);
    const tiap = Math.ceil(data.length / Math.max(2, Math.floor(w / 52)));
    const sumbu = [0, 0.25, 0.5, 0.75, 1];
    el.innerHTML = `<svg viewBox="0 0 ${W} ${tinggi}" width="${W}" height="${tinggi}" aria-hidden="true">
      ${sumbu.map((v) => `<line x1="${m.kiri}" x2="${W - m.kanan}" y1="${y(v)}" y2="${y(v)}" class="${v ? "g-kisi" : "g-dasar"}"/><text x="${m.kiri - 8}" y="${y(v) + 4}" class="g-teks g-ka">${v * 100}%</text>`).join("")}
      <line x1="${m.kiri}" x2="${W - m.kanan}" y1="${y(target)}" y2="${y(target)}" class="g-target"/>
      <path d="${jalur.join("")}" class="g-garis"/>
      ${data.map((d, i) => (d.nilai !== null && (data[i - 1]?.nilai ?? null) === null && (data[i + 1]?.nilai ?? null) === null ? `<circle cx="${x(i)}" cy="${y(d.nilai)}" r="3" class="g-titik"/>` : "")).join("")}
      <text x="${m.kiri + 4}" y="${y(target) - 6}" class="g-angka g-ki g-halo">${esc(namaTarget)}</text>
      <circle r="5" class="g-titik g-kursor" cx="-20" cy="-20"/>
      ${terakhir >= 0 ? `<circle cx="${x(terakhir)}" cy="${y(data[terakhir].nilai)}" r="4" class="g-titik"/>` : ""}
      ${data.map((d, i) => (i % tiap === 0 ? `<text x="${x(i)}" y="${tinggi - 8}" class="g-teks g-tg">${esc(d.pendek ?? d.label)}</text>` : "")).join("")}
    </svg>`;
    const kursor = $(".g-kursor", el);
    interaksi(el, {
      n: data.length,
      cariX: (i) => [x(i), y(data[i].nilai ?? 0)],
      isi: (i) => `<b>${esc(data[i].label)}</b><span>${esc(nama)}: ${data[i].nilai === null ? "tidak ada data" : `${Math.round(data[i].nilai * 100)}%`}</span>${data[i].ket ? `<span>${esc(data[i].ket)}</span>` : ""}`,
      saat: (k) => {
        const ada = k >= 0 && data[k].nilai !== null;
        kursor.setAttribute("cx", ada ? x(k) : -20);
        kursor.setAttribute("cy", ada ? y(data[k].nilai) : -20);
      },
    });
  });
}

/* ---------- garis kecil di kartu angka ---------- */
/** Garis tren tanpa sumbu. nilai: deret angka dari yang paling lama; yang kosong dihitung 0. Kosong bila belum ada angka. */
export function kilas(nilai, label = "") {
  const v = nilai.map((x) => (Number.isFinite(x) ? x : 0));
  const maks = Math.max(...v, 0);
  if (v.length < 2 || maks <= 0) return "";
  const W = 100, H = 32;
  const garis = v.map((x, i) => `${i ? "L" : "M"}${((i / (v.length - 1)) * W).toFixed(2)},${(H - 4 - (x / maks) * (H - 10)).toFixed(2)}`).join("");
  return `<svg class="ubin-garis" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}"><path class="kilas-isi" d="${garis}L${W},${H}L0,${H}Z"/><path class="kilas-garis" d="${garis}" vector-effect="non-scaling-stroke"/></svg>`;
}

/* ---------- batang mendatar di dalam tabel ---------- */
/** nilai dan target 0..1. Garis tegak = target. Status ditulis dengan ikon dan teks, bukan warna saja. */
export function meter(nilai, target, teks) {
  if (nilai === null || nilai === undefined) return `<span class="redup-teks">-</span>`;
  const ok = nilai >= target;
  return `<span class="meter ${ok ? "ok" : "kurang"}"><b>${esc(teks)}</b><i class="meter-jalur"><i class="meter-isi" style="width:${Math.min(100, nilai * 100).toFixed(1)}%"></i><i class="meter-target" style="left:${Math.min(100, target * 100)}%"></i></i></span>`;
}

/* ---------- batang berurut (Pareto) ---------- */
export function batangUrut(baris, { kosong = "Belum ada data." } = {}) {
  if (!baris.length) return `<p class="redup-teks">${esc(kosong)}</p>`;
  const maks = Math.max(...baris.map((b) => b.n), 1);
  return `<ol class="urut">${baris
    .map((b) => `<li><span class="urut-nama">${esc(b.nama)}</span><span class="urut-jalur"><i style="width:${((b.n / maks) * 100).toFixed(1)}%"></i></span><span class="urut-n"><b>${angka(b.n)}</b> ${esc(b.kanan || "")}</span></li>`)
    .join("")}</ol>`;
}

/* ---------- satu batang terbagi ---------- */
export function terbagi(bagian) {
  const total = bagian.reduce((a, b) => a + b.n, 0);
  if (!total) return `<p class="redup-teks">Belum ada data.</p>`;
  return `<div class="bagi" role="img" aria-label="${esc(bagian.map((b) => `${b.nama} ${b.n}`).join(", "))}">${bagian
    .filter((b) => b.n > 0)
    .map((b) => `<i class="${b.kelas}" style="flex-grow:${b.n}" title="${esc(`${b.nama}: ${b.n}`)}"></i>`)
    .join("")}</div>
    <ul class="bagi-ket">${bagian
      .map((b) => `<li><i class="${b.kelas}"></i><span><b>${esc(b.nama)}</b> ${angka(b.n)} (${Math.round((b.n / total) * 100)}%)${b.ket ? `<small>${esc(b.ket)}</small>` : ""}</span></li>`)
      .join("")}</ul>`;
}
