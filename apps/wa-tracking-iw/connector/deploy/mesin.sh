#!/bin/bash
# Menyiapkan satu mesin Linux kecil untuk penghubung WA Tracking Inti Warna. Dijalankan sebagai root, aman diulang.
#
# Di Google Cloud skrip ini dipasang sebagai startup-script: jalan sendiri setiap mesin menyala, dan diambil lagi oleh
# wa-iw-perbarui.timer setiap ada versi baru. Tidak ada port yang dibuka dan tidak ada yang perlu masuk lewat SSH.
#
# Dibaca dari keterangan mesin (metadata): wa-proyek, wa-versi (12 huruf pertama sha256 isinya), wa-kode (tgz dalam base64).
set -euo pipefail

MD=${MD:-http://metadata.google.internal/computeMetadata/v1}
NODE_VERSI=24.24.0
NODE_SHA256=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937
LAYANAN=wa-tracking-iw
ORANG=wa-iw
RUMAH=/opt/wa-tracking-iw
DATA=/var/lib/wa-tracking-iw # tautan WhatsApp semua toko ada di sini, jangan dihapus
TUNGGU_SIAP=${TUNGGU_SIAP:-240}

kabar() { echo "[mesin] $(date -u +%H:%M:%S) $*"; }
gagal() { kabar "BERHENTI: $*"; exit 1; }
keterangan() { curl -fsS --retry 5 --retry-delay 2 --retry-connrefused --max-time 30 -H 'Metadata-Flavor: Google' "$MD/instance/attributes/$1"; }
# Menulis berkas dari masukan hanya bila isinya berbeda, dan menandai kalau ada yang berubah.
BERUBAH=0
tulis() {
  local tujuan=$1 izin=$2
  cat > "$TMP/isi"
  if ! cmp -s "$TMP/isi" "$tujuan"; then
    install -D -m "$izin" "$TMP/isi" "$tujuan"
    BERUBAH=1
  fi
}

[ "$(id -u)" = 0 ] || { echo "Jalankan sebagai root."; exit 1; }
exec 9> /run/wa-iw-mesin.lock
flock -w 900 9 || gagal "pemasangan lain masih berjalan"
TMP=$(mktemp -d)
# Pemeriksa versi selalu dinyalakan di akhir, juga bila skrip ini berhenti di tengah, supaya dicoba lagi sendiri.
trap 'rm -rf "$TMP"; systemctl start wa-iw-perbarui.timer || true' EXIT

PROYEK=$(keterangan wa-proyek)
VERSI=$(keterangan wa-versi)
[[ "$PROYEK" =~ ^(wa-tracking-iw|wa-tracking-inti-warna|iw-wa-tracking|demo-wa-iw)[a-z0-9-]*$ ]] || gagal "project $PROYEK bukan untuk aplikasi ini"
[[ "$VERSI" =~ ^[0-9a-f]{12}$ ]] || gagal "versi kode tidak terbaca"
kabar "menyiapkan versi $VERSI untuk $PROYEK"

# ---------- pemeriksa versi baru ----------
tulis /usr/local/sbin/wa-iw-perbarui 0755 << 'ISI'
#!/bin/bash
# Memasang versi baru penghubung bila ada. Dipanggil wa-iw-perbarui.timer.
set -euo pipefail
MD=${MD:-http://metadata.google.internal/computeMetadata/v1}
RUMAH=/opt/wa-tracking-iw
keterangan() { curl -fsS --max-time 30 -H 'Metadata-Flavor: Google' "$MD/instance/attributes/$1"; }
versi=$(keterangan wa-versi)
[ "$versi" != "$(cat "$RUMAH/terpasang" 2> /dev/null)" ] || exit 0
# Versi yang gagal menyala dicoba lagi paling cepat 6 jam kemudian.
if [ "$versi" = "$(cat "$RUMAH/gagal" 2> /dev/null)" ] && [ -n "$(find "$RUMAH/gagal" -mmin -360)" ]; then exit 0; fi
skrip=$(mktemp)
trap 'rm -f "$skrip"' EXIT
keterangan startup-script > "$skrip"
bash "$skrip"
ISI
tulis /etc/systemd/system/wa-iw-perbarui.service 0644 << 'ISI'
[Unit]
Description=Memeriksa versi baru penghubung WA Tracking Inti Warna

[Service]
Type=oneshot
EnvironmentFile=-/etc/wa-tracking-iw/tambahan.env
ExecStart=/usr/local/sbin/wa-iw-perbarui
StandardOutput=journal+console
StandardError=journal+console
ISI
tulis /etc/systemd/system/wa-iw-perbarui.timer 0644 << 'ISI'
[Unit]
Description=Memeriksa versi baru penghubung setiap 2 menit

[Timer]
OnBootSec=4min
OnUnitActiveSec=2min

[Install]
WantedBy=timers.target
ISI
systemctl daemon-reload
systemctl enable --quiet wa-iw-perbarui.timer

# ---------- memori cadangan: mesinnya hanya 1 GB ----------
if [ "$(awk '/^SwapTotal/ {print $2}' /proc/meminfo)" -lt 1000000 ]; then
  if [ ! -f /swap-wa-iw ]; then
    fallocate -l 2G /swap-wa-iw.baru
    chmod 600 /swap-wa-iw.baru
    mkswap /swap-wa-iw.baru > /dev/null
    mv /swap-wa-iw.baru /swap-wa-iw
  fi
  swapon /swap-wa-iw || kabar "memori cadangan belum menyala"
  grep -q '^/swap-wa-iw ' /etc/fstab || echo '/swap-wa-iw none swap sw 0 0' >> /etc/fstab
fi

# ---------- pembaruan keamanan otomatis, menyala ulang jam 03.30 WIB bila perlu ----------
dpkg -s unattended-upgrades > /dev/null 2>&1 || { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq unattended-upgrades > /dev/null; } || kabar "pembaruan otomatis belum terpasang"
tulis /etc/apt/apt.conf.d/52wa-tracking-iw 0644 << 'ISI'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "20:30";
ISI
tulis /etc/systemd/journald.conf.d/wa-tracking-iw.conf 0644 << 'ISI'
[Journal]
SystemMaxUse=200M
MaxRetentionSec=30day
ISI

# ---------- Node.js resmi, versinya dikunci dan isinya dicocokkan ----------
NODE=$RUMAH/node-v$NODE_VERSI-linux-x64
if [ ! -x "$NODE/bin/node" ]; then
  kabar "memasang Node.js $NODE_VERSI"
  curl -fsSL --retry 5 --retry-delay 3 --max-time 300 -o "$TMP/node.tgz" "https://nodejs.org/dist/v$NODE_VERSI/node-v$NODE_VERSI-linux-x64.tar.gz"
  echo "$NODE_SHA256  $TMP/node.tgz" | sha256sum -c --quiet || gagal "berkas Node.js tidak cocok"
  tar -xzf "$TMP/node.tgz" -C "$TMP" --no-same-owner
  mkdir -p "$RUMAH"
  rm -rf "$NODE"
  mv "$TMP/node-v$NODE_VERSI-linux-x64" "$NODE"
fi

# ---------- pengguna sistem tanpa hak apa pun, dan folder datanya ----------
id "$ORANG" > /dev/null 2>&1 || useradd --system --user-group --home-dir "$DATA" --shell /usr/sbin/nologin "$ORANG"
install -d -m 0700 -o "$ORANG" -g "$ORANG" "$DATA"

# ---------- kode ----------
RILIS=$RUMAH/rilis/$VERSI
if [ ! -f "$RILIS/.siap" ]; then
  kabar "memasang kode"
  keterangan wa-kode | base64 -d > "$TMP/kode.tgz"
  [ "$(gzip -dc "$TMP/kode.tgz" | sha256sum | cut -c1-12)" = "$VERSI" ] || gagal "isi kode tidak cocok dengan versinya, dicoba lagi nanti"
  rm -rf "$RILIS"
  mkdir -p "$RILIS"
  tar -xzf "$TMP/kode.tgz" -C "$RILIS" --no-same-owner
  (cd "$RILIS/connector" && PATH="$NODE/bin:$PATH" HOME="$TMP" npm_config_cache="$TMP/npm" npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
  echo "$VERSI" > "$RILIS/versi.txt"
  chmod -R a+rX,go-w "$RILIS"
  touch "$RILIS/.siap"
fi

# ---------- layanan ----------
tulis /etc/systemd/system/$LAYANAN.service 0644 << ISI
[Unit]
Description=Penghubung WhatsApp WA Tracking Inti Warna
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=0

[Service]
User=$ORANG
Group=$ORANG
WorkingDirectory=$RUMAH/sekarang/connector
Environment=NODE_ENV=production
Environment=TZ=Asia/Jakarta
Environment=FIREBASE_PROJECT=$PROYEK
Environment=DATA_DIR=$DATA
EnvironmentFile=-/etc/wa-tracking-iw/tambahan.env
ExecStartPre=/bin/rm -f $DATA/siap.json
ExecStart=$NODE/bin/node --max-old-space-size=600 --disable-warning=ExperimentalWarning src/index.mjs
Restart=always
RestartSec=15
TimeoutStopSec=60
UMask=0077
StandardOutput=journal+console
StandardError=journal+console
NoNewPrivileges=yes
CapabilityBoundingSet=
ProtectSystem=strict
ReadWritePaths=$DATA
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
ISI
if [ "$BERUBAH" = 1 ]; then
  systemctl daemon-reload
  systemctl try-restart systemd-journald
fi

# ---------- menyalakan, dan kembali ke versi sebelumnya bila yang baru tidak menyala ----------
pakai() {
  systemctl stop $LAYANAN
  rm -f "$DATA/siap.json" "$DATA/nyala.json"
  ln -sfn "rilis/$1" "$RUMAH/.sekarang"
  mv -T "$RUMAH/.sekarang" "$RUMAH/sekarang"
  systemctl start $LAYANAN
}
siap() {
  for _ in $(seq "$TUNGGU_SIAP"); do
    [ ! -f "$DATA/siap.json" ] || return 0
    sleep 1
  done
  return 1
}
LAMA=$(basename "$(readlink "$RUMAH/sekarang" 2> /dev/null || true)")
systemctl enable --quiet $LAYANAN
if [ "$LAMA" = "$VERSI" ] && [ "$BERUBAH" = 0 ] && systemctl is-active --quiet $LAYANAN; then
  kabar "versi $VERSI sudah menyala"
elif pakai "$VERSI" && siap; then
  kabar "penghubung menyala, versi $VERSI"
else
  echo "$VERSI" > "$RUMAH/gagal"
  if [ -n "$LAMA" ] && [ "$LAMA" != "$VERSI" ] && [ -f "$RUMAH/rilis/$LAMA/.siap" ]; then
    kabar "versi $VERSI tidak menyala, kembali ke $LAMA"
    pakai "$LAMA"
  else
    kabar "versi $VERSI belum siap, sistem terus mencoba menyalakannya"
  fi
  exit 1
fi
echo "$VERSI" > "$RUMAH/terpasang"
rm -f "$RUMAH/gagal"

# ---------- kurir titipan: layanan kedua dengan pengguna, folder data, dan nomor WhatsApp sendiri ----------
# Dipasang sesudah penghubung toko menyala. Kalau gagal hanya dicatat, penghubung toko tidak ikut berhenti.
pasang_kurir() {
  local nama=wa-kurir data=/var/lib/wa-kurir # tautan nomor pengirimnya ada di sini, jangan dihapus
  id "$nama" > /dev/null 2>&1 || useradd --system --user-group --home-dir "$data" --shell /usr/sbin/nologin "$nama" || return 1
  install -d -m 0700 -o "$nama" -g "$nama" "$data" || return 1
  BERUBAH=0
  tulis /etc/systemd/system/$nama.service 0644 << ISI
[Unit]
Description=Kurir titipan grafik WhatsApp
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=0

[Service]
User=$nama
Group=$nama
WorkingDirectory=$RILIS/connector
Environment=NODE_ENV=production
Environment=TZ=Asia/Jakarta
Environment=DATA_DIR=$data
EnvironmentFile=-/etc/wa-tracking-iw/tambahan.env
ExecStart=$NODE/bin/node --max-old-space-size=160 --disable-warning=ExperimentalWarning src/kurir/index.mjs
Restart=always
RestartSec=30
TimeoutStopSec=60
UMask=0077
StandardOutput=journal+console
StandardError=journal+console
# Mesinnya kecil: penghubung toko selalu didahulukan, dan kurir yang dihentikan lebih dulu bila memorinya habis.
Nice=10
CPUWeight=20
IOWeight=20
MemoryHigh=240M
MemoryMax=320M
OOMScoreAdjust=800
NoNewPrivileges=yes
CapabilityBoundingSet=
ProtectSystem=strict
ReadWritePaths=$data
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
ISI
  [ "$BERUBAH" = 0 ] || systemctl daemon-reload || return 1
  systemctl enable --quiet "$nama" || return 1
  if [ "$BERUBAH" = 1 ]; then systemctl restart "$nama"; else systemctl start "$nama"; fi
}
if [ -f "$RILIS/connector/src/kurir/index.mjs" ]; then
  if pasang_kurir; then kabar "kurir titipan terpasang"; else kabar "kurir titipan belum terpasang, dicoba lagi waktu mesin menyala ulang atau ada versi baru"; fi
fi

for r in "$RUMAH"/rilis/* "$RUMAH"/node-v*; do
  case "$r" in "$RILIS" | "$RUMAH/rilis/$LAMA" | "$NODE") ;; *) rm -rf "$r" ;; esac
done
