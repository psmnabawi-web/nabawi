// Membungkus kode yang dibutuhkan mesin: shared/, kode penghubung, dan skrip mesinnya. Isi yang sama selalu menghasilkan versi yang sama.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const AKAR = fileURLToPath(new URL("../..", import.meta.url));
const ISI = ["connector/deploy/mesin.sh", "connector/package-lock.json", "connector/package.json", "connector/src", "shared"];
const BATAS = 250_000; // satu keterangan mesin di Google Cloud paling besar 256 KB

/** { versi: 12 huruf pertama sha256, kode: tgz dalam base64 } */
export function bungkus(akar = AKAR) {
  const tar = execFileSync("tar", ["--sort=name", "--mtime=2020-01-01 00:00Z", "--owner=0", "--group=0", "--numeric-owner", "--mode=u=rwX,go=rX", "-cf", "-", ...ISI], { cwd: akar, maxBuffer: 64e6 });
  const kode = gzipSync(tar, { level: 9 }).toString("base64");
  if (kode.length > BATAS) throw new Error(`Kode penghubung ${kode.length} huruf, lebih besar dari batas ${BATAS}.`);
  return { versi: createHash("sha256").update(tar).digest("hex").slice(0, 12), kode };
}
