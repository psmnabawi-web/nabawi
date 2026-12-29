// Ikon garis dari Lucide (lisensi ISC). Hanya yang dipakai yang ikut dibundel.
import house from "lucide-static/icons/house.svg?raw";
import chat from "lucide-static/icons/messages-square.svg?raw";
import review from "lucide-static/icons/clipboard-check.svg?raw";
import dashboard from "lucide-static/icons/chart-column.svg?raw";
import hp from "lucide-static/icons/smartphone.svg?raw";
import riwayat from "lucide-static/icons/history.svg?raw";
import toko from "lucide-static/icons/store.svg?raw";
import orang from "lucide-static/icons/users.svg?raw";
import atur from "lucide-static/icons/sliders-horizontal.svg?raw";
import akun from "lucide-static/icons/circle-user-round.svg?raw";
import menu from "lucide-static/icons/menu.svg?raw";
import x from "lucide-static/icons/x.svg?raw";
import keluar from "lucide-static/icons/log-out.svg?raw";
import kiri from "lucide-static/icons/chevron-left.svg?raw";
import kanan from "lucide-static/icons/chevron-right.svg?raw";
import bawah from "lucide-static/icons/chevron-down.svg?raw";
import naik from "lucide-static/icons/chevron-up.svg?raw";
import matahari from "lucide-static/icons/sun.svg?raw";
import bulan from "lucide-static/icons/moon.svg?raw";
import lonceng from "lucide-static/icons/bell.svg?raw";
import buku from "lucide-static/icons/book-open.svg?raw";
import jam from "lucide-static/icons/clock.svg?raw";
import centang from "lucide-static/icons/check.svg?raw";
import centangBulat from "lucide-static/icons/circle-check.svg?raw";
import peringatan from "lucide-static/icons/triangle-alert.svg?raw";
import info from "lucide-static/icons/info.svg?raw";
import unduh from "lucide-static/icons/download.svg?raw";
import unggah from "lucide-static/icons/upload.svg?raw";
import cari from "lucide-static/icons/search.svg?raw";
import saring from "lucide-static/icons/list-filter.svg?raw";
import tambah from "lucide-static/icons/plus.svg?raw";
import pensil from "lucide-static/icons/pencil.svg?raw";
import kunci from "lucide-static/icons/key-round.svg?raw";
import mata from "lucide-static/icons/eye.svg?raw";
import mataTutup from "lucide-static/icons/eye-off.svg?raw";
import qr from "lucide-static/icons/qr-code.svg?raw";
import tautan from "lucide-static/icons/link.svg?raw";
import putus from "lucide-static/icons/unlink.svg?raw";
import ulang from "lucide-static/icons/refresh-cw.svg?raw";
import api from "lucide-static/icons/flame.svg?raw";
import keranjang from "lucide-static/icons/shopping-bag.svg?raw";
import target from "lucide-static/icons/target.svg?raw";
import kirim from "lucide-static/icons/send.svg?raw";
import luar from "lucide-static/icons/external-link.svg?raw";
import kontak from "lucide-static/icons/contact-round.svg?raw";
import customer from "lucide-static/icons/user-check.svg?raw";
import internal from "lucide-static/icons/building-2.svg?raw";
import cekOrang from "lucide-static/icons/user-search.svg?raw";
import salin from "lucide-static/icons/copy.svg?raw";
import balas from "lucide-static/icons/reply.svg?raw";
import offline from "lucide-static/icons/wifi-off.svg?raw";
import tabel from "lucide-static/icons/table.svg?raw";
import kalender from "lucide-static/icons/calendar-days.svg?raw";
import sisi from "lucide-static/icons/panel-left.svg?raw";
import enter from "lucide-static/icons/corner-down-left.svg?raw";

const DATA = {
  house, chat, review, dashboard, hp, riwayat, toko, orang, atur, akun, menu, x, keluar, kiri, kanan, bawah, naik, matahari, bulan, lonceng, buku, jam,
  centang, centangBulat, peringatan, info, unduh, unggah, cari, saring, tambah, pensil, kunci, mata, mataTutup, qr, tautan, putus, ulang, api,
  keranjang, target, kirim, luar, kontak, customer, internal, cekOrang, salin, balas, offline, tabel, kalender, sisi, enter,
};
const ISI = Object.fromEntries(
  Object.entries(DATA).map(([k, svg]) => [k, svg.replace(/<!--[\s\S]*?-->/g, "").replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>[\s\S]*$/, "").replace(/\s+/g, " ").trim()]),
);

export function ikon(nama, ukuran = 20, tebal = 1.9) {
  return `<svg class="ik" viewBox="0 0 24 24" width="${ukuran}" height="${ukuran}" fill="none" stroke="currentColor" stroke-width="${tebal}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ISI[nama] || ""}</svg>`;
}
