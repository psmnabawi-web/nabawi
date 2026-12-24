/** Galat yang pesannya ditampilkan ke orang yang memberi perintah. Galat lain hanya masuk catatan kerja penghubung. */
export class Tolak extends Error {}
export const ms = (v) => (typeof v?.toMillis === "function" ? v.toMillis() : Number(v) || 0);
