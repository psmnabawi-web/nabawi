// Pilihan periode yang sama di Leads, Review, Dashboard, dan Audit.
import { $, esc, tgl, tglPendek } from "./ui.js";
import { tanggalIni } from "./state.js";
import { selisihHari, tambahHari } from "../../shared/engine.mjs";

export const PERIODE = { hari: "Hari ini", kemarin: "Kemarin", 7: "7 hari terakhir", 30: "30 hari terakhir", bulan: "Bulan ini", bulanlalu: "Bulan lalu", pilih: "Pilih tanggal" };

/** Tanggal awal dan akhir untuk saringan { periode, dari, sampai }. */
export function rentang(f) {
  const h = tanggalIni();
  const awalBulan = `${h.slice(0, 7)}-01`;
  if (f.periode === "hari") return { dari: h, sampai: h };
  if (f.periode === "kemarin") return { dari: tambahHari(h, -1), sampai: tambahHari(h, -1) };
  if (f.periode === "bulan") return { dari: awalBulan, sampai: h };
  if (f.periode === "bulanlalu") {
    const akhir = tambahHari(awalBulan, -1);
    return { dari: `${akhir.slice(0, 7)}-01`, sampai: akhir };
  }
  if (f.periode === "pilih" && f.dari && f.sampai) return f.dari <= f.sampai ? { dari: f.dari, sampai: f.sampai } : { dari: f.sampai, sampai: f.dari };
  return { dari: tambahHari(h, -(Number(f.periode) || 7) + 1), sampai: h };
}
/** Periode sebelumnya dengan panjang yang sama, untuk pembanding. */
export function rentangSebelum({ dari, sampai }) {
  const n = selisihHari(dari, sampai) + 1;
  return { dari: tambahHari(dari, -n), sampai: tambahHari(dari, -1) };
}
export const teksRentang = ({ dari, sampai }) => (dari === sampai ? tgl(dari) : `${dari.slice(0, 4) === sampai.slice(0, 4) ? tglPendek(dari) : tgl(dari)} sampai ${tgl(sampai)}`);

const PENDEK = { hari: "Hari ini", kemarin: "Kemarin", 7: "7 hari", 30: "30 hari", bulan: "Bulan ini", bulanlalu: "Bulan lalu", pilih: "Pilih tanggal" };
/** segmen: di layar lebar pilihannya berjajar dan cukup sekali klik. Di HP tetap daftar pilihan supaya hemat tempat. */
export function pilihanPeriode(f, kunci = Object.keys(PERIODE), { segmen = false } = {}) {
  // Object.keys mengurutkan kunci angka lebih dulu, jadi urutannya ditulis sendiri.
  const urut = ["hari", "kemarin", "7", "30", "bulan", "bulanlalu", "pilih"].filter((k) => kunci.includes(k));
  const batas = tanggalIni();
  const jajar = segmen
    ? `<div class="pilihan rapat segmen hanya-meja" role="radiogroup" aria-label="Periode">${urut.map((k) => `<label><input type="radio" name="f-periode-jajar" value="${k}" ${String(f.periode) === k ? "checked" : ""}><span>${PENDEK[k]}</span></label>`).join("")}</div>`
    : "";
  return `${jajar}<select class="inp ${segmen ? "hanya-hp" : ""}" id="f-periode" aria-label="Periode">${urut.map((k) => `<option value="${k}" ${String(f.periode) === k ? "selected" : ""}>${PERIODE[k]}</option>`).join("")}</select>
    <label class="tgl" data-pilih-tgl ${f.periode === "pilih" ? "" : "hidden"}><input class="inp" type="date" id="f-dari" aria-label="Dari tanggal" max="${batas}" value="${esc(f.dari || "")}"> sampai <input class="inp" type="date" id="f-sampai" aria-label="Sampai tanggal" max="${batas}" value="${esc(f.sampai || "")}"></label>`;
}
/** Pasang pendengar. saat() dipanggil bila rentangnya sudah lengkap. */
export function pasangPeriode(akar, f, saat) {
  const jajar = [...akar.querySelectorAll('[name="f-periode-jajar"]')];
  for (const r of jajar)
    r.onchange = () => {
      const s = $("#f-periode", akar);
      s.value = r.value;
      s.onchange({ target: s });
    };
  $("#f-periode", akar).onchange = (e) => {
    const lama = rentang(f);
    f.periode = e.target.value;
    for (const r of jajar) r.checked = r.value === String(f.periode);
    const pilih = f.periode === "pilih";
    $("[data-pilih-tgl]", akar).hidden = !pilih;
    if (pilih && !f.dari) {
      f.dari = lama.dari;
      f.sampai = lama.sampai;
      $("#f-dari", akar).value = f.dari;
      $("#f-sampai", akar).value = f.sampai;
    }
    saat();
  };
  for (const k of ["dari", "sampai"])
    $(`#f-${k}`, akar).onchange = (e) => {
      f[k] = e.target.value;
      if (!f.dari || !f.sampai) return;
      if (Math.abs(selisihHari(f.dari, f.sampai)) > 185) {
        f[k === "dari" ? "sampai" : "dari"] = tambahHari(f[k], k === "dari" ? 185 : -185);
        $(`#f-${k === "dari" ? "sampai" : "dari"}`, akar).value = f[k === "dari" ? "sampai" : "dari"];
      }
      saat();
    };
}
