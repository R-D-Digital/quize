#!/usr/bin/env bash
# =============================================================================
#  QuizE – install and update on your own server: Ubuntu, Debian or Raspberry Pi OS (64-bit), as a real machine, VM or VPS
#
#  Run it in the folder QuizE was unpacked into:
#      cd /opt/quize
#      sudo bash install.sh
#
#  Options (all optional):
#      --lang en                     default language of the platform and of this script: en, de, …
#                                    (asked on first install; without a terminal: en). Deutsch: --lang de
#      --school "Goethe School"      name of the school or organisation (first install only)
#      --domain quize.school.org     address of the server (default: folder name if it looks like a domain);
#                                    the name in front is up to you, e.g. game.school.org
#      --https domain|free|offline|off   HTTPS with Caddy:
#                                    domain  = own domain that is reachable from the internet (Let's Encrypt)
#                                    free    = free address name.duckdns.org for a home or school network (no warning)
#                                    offline = self-signed certificate for networks without internet (warning)
#                                    off     = undo this setup
#                                    free: add --domain name.duckdns.org; token is asked or read from DUCKDNS_TOKEN
#      --port 3000                   fixed port (otherwise a free port is chosen automatically)
#      --public                      without HTTPS: reachable at http://<server>:<port>
#      --local                       only reachable behind a web server of your own (nginx, Apache, Caddy)
#      --install                     ask all questions again, e.g. after the network or address changed
#                                    (the first install asks by itself, updates do not; Enter keeps a value)
#      --system-updates on|off       automatic updates of the operating system, with a restart at night if needed
#                                    (on by default on the first install; on existing servers only if you ask for it)
#      --yes                         update: bring missing requirements (e.g. Node.js) up to date without asking
#
#  Node.js is downloaded (newest long-term version, nodejs.org, checksum verified) and kept in .node/ for QuizE only.
#  QuizE runs as a systemd service without root privileges: if root owns the folder, the user "quize" (no login) is created.
#
#  Run it again = update: data and config.json are kept, the app restarts.
#  Before an update the script checks whether the server meets the requirements and asks before changing anything.
# =============================================================================
#      sudo bash install.sh --enable-ai-rotation  (opt-in after install, restarts QuizE)
set -euo pipefail
setup_ai_directory() {
# Separate, root-controlled trust anchor per installation. Never import a key from the app.
AI_ID="$(printf '%s' "$APP_DIR" | sha256sum | cut -c1-16)"
AI_GROUP="qzai-$AI_ID"
AI_DIR="/etc/quize-ai/$AI_ID"
getent group "$AI_GROUP" >/dev/null || groupadd --system "$AI_GROUP"
install -d -o root -g root -m 0755 /etc/quize-ai
install -d -o root -g "$AI_GROUP" -m 0750 "$AI_DIR"
cat > "$AI_DIR/rotate" <<'QZROTATE'
#!/bin/bash
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
[[ $EUID = 0 && $# = 1 && $1 = --disconnect-all ]] || { echo "sudo $0 --disconnect-all"; exit 1; }
cd -- "$(dirname -- "$0")"
umask 077
exec 9>.lock
flock -n 9
tmp="$(mktemp -d .new.XXXXXXXX)"
trap 'rm -f -- "$tmp/master" "$tmp/pin"; rmdir -- "$tmp"' EXIT
head -c 32 /dev/urandom > "$tmp/master"
# Bind the key to a new installation generation even on recovery.
printf '%s %s\n' "$(cat /proc/sys/kernel/random/uuid)" "$(sha256sum "$tmp/master" | cut -d' ' -f1)" > "$tmp/pin"
chgrp --reference=. "$tmp/master" "$tmp/pin"
chmod 0440 "$tmp/master" "$tmp/pin"
touch initialized
mv -fT "$tmp/master" master
mv -fT "$tmp/pin" pin
echo "QuizE: Neuer KI-Hauptschlüssel. Alle bisherigen Server-KI-Zugänge sind ungültig. Beim Anbieter widerrufen und neu einrichten."
QZROTATE
chmod 0700 "$AI_DIR/rotate"
}
if [[ ${1:-} == --enable-ai-rotation || ${1:-} == --disable-ai-rotation ]]; then
  export PATH=/usr/sbin:/usr/bin:/sbin:/bin
  [[ $EUID == 0 ]] || { echo "Bitte mit sudo ausführen."; exit 1; }
  APP_DIR="$(realpath -e -- "${2:-$(dirname "$0")}")"
  units=()
  for file in /etc/systemd/system/quize-*.service; do
    [[ -f $file ]] || continue
    unit="$(basename "$file")"
    [[ $unit != *@* && "$(systemctl show -p WorkingDirectory --value "$unit")" == "$APP_DIR" ]] || continue
    units+=("$unit")
  done
  [[ ${#units[@]} == 1 ]] || { echo "Genau ein QuizE-Dienst für $APP_DIR erforderlich."; exit 1; }
  unit="${units[0]}"
  AI_ID="$(printf '%s' "$APP_DIR" | sha256sum | cut -c1-16)"
  svc=quize-ai-rotate-$AI_ID
  if [[ $1 == --disable-ai-rotation ]]; then
    systemctl disable --now "$svc.socket"
    exit 0
  fi
  grep -qF '/api/ai/rotation/confirm' "$APP_DIR/ai-chat.js" || { echo "Zuerst QuizE aktualisieren."; exit 1; }
  user="$(systemctl show -p User --value "$unit")"
  [[ -n $user && $(id -u "$user") != 0 ]] || exit 1
  envs="$(systemctl show -p Environment --value "$unit")"
  if [[ $envs == *QUIZE_AI_KEY_DIR=* && " $envs " != *" QUIZE_AI_KEY_DIR=/etc/quize-ai/$AI_ID "* ]]; then
    echo "Abweichendes Schlüsselverzeichnis. Bitte Dienst prüfen."; exit 1
  fi
  setup_ai_directory
  cat > "$AI_DIR/request" <<'QZREQUEST'
#!/bin/bash
set -euo pipefail
IFS= read -r -t 3 -n 32 request
[[ $request == DISCONNECT-ALL ]] || exit 1
"$(dirname "$0")/rotate" --disconnect-all >/dev/null
printf 'OK\n'
QZREQUEST
  chmod 0700 "$AI_DIR/request"
  cat > "/etc/systemd/system/$svc.socket" <<EOF
[Socket]
ListenStream=$AI_DIR/rotate.sock
SocketGroup=$AI_GROUP
SocketMode=0660
Accept=yes
MaxConnections=1
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
EOF
  cat > "/etc/systemd/system/$svc@.service" <<EOF
[Service]
ExecStart=$AI_DIR/request
StandardInput=socket
StandardOutput=socket
StandardError=journal
RuntimeMaxSec=8
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=$AI_DIR
ProtectHome=yes
PrivateTmp=yes
UMask=0077
EOF
  if [[ $envs != *QUIZE_AI_KEY_DIR=* ]]; then
    install -d -m 0755 "/etc/systemd/system/$unit.d"
    printf '[Service]\nSupplementaryGroups=%s\nEnvironment=QUIZE_AI_KEY_DIR=%s\n' "$AI_GROUP" "$AI_DIR" > "/etc/systemd/system/$unit.d/ai-key.conf"
  fi
  systemctl daemon-reload
  systemctl enable --now "$svc.socket"
  systemctl restart "$unit"
  systemctl is-active --quiet "$svc.socket"
  echo "Schlüsselwechsel freigeschaltet. Kein Schlüssel gewechselt."
  exit 0
fi

# Messages: English first, German second. The default language is chosen below.
UI=en
L() { if [ "$UI" = de ]; then printf '%s' "${2-$1}"; else printf '%s' "$1"; fi; }
trap 'printf "\n✗ %s\n" "$(L "install.sh stopped unexpectedly in line $LINENO. Please pass on this output." "install.sh wurde in Zeile $LINENO unerwartet abgebrochen. Bitte diese Ausgabe weitergeben.")" >&2' ERR

cd "$(dirname "$0")"
APP_DIR="$(pwd)"
PORT_ARG=""
SCHOOL_ARG=""
DOMAIN_ARG=""
MODE_ARG=""
LANG_ARG=""
HTTPS_ARG=""
SYSUP_ARG=""
FULL=0   # 1 = alle Fragen erneut stellen (--install)
SETUP=0
ORIG_ARGS=("$@")
HELP=0
YES=0   # --yes: Nötiges vor einem Update ohne Rückfrage aktualisieren

usage() {
  if [ "$UI" = de ]; then cat <<'EOF'
 QuizE – Installation und Update auf einem eigenen Server: Ubuntu, Debian oder Raspberry Pi OS (64 Bit),
 direkt auf dem Rechner, in einer VM oder auf einem VPS

 Im Ordner ausführen, in den QuizE entpackt wurde:
     cd /opt/quize
     sudo bash install.sh

 Optionen (alle optional):
     --lang de                     Standardsprache der Plattform und dieses Skripts: en, de, …
                                   (wird beim ersten Mal gefragt; ohne Terminal: en)
     --school "Goethe-Gymnasium"   Name der Schule oder Organisation (nur beim ersten Mal)
     --domain quize.schule.de      Adresse des Servers (Standard: Ordnername, wenn er wie eine Domain aussieht);
                                   der Name davor ist frei wählbar, z. B. game.schule.de
     --https domain|free|offline|off   HTTPS mit Caddy:
                                   domain  = eigene, aus dem Internet erreichbare Domain (Let's Encrypt)
                                   free    = kostenlose Adresse name.duckdns.org fürs Heim- oder Schulnetz (keine Warnung)
                                   offline = selbst-signiertes Zertifikat für Netze ohne Internet (mit Warnung)
                                   off     = diese Einrichtung zurücknehmen
                                   free: dazu --domain name.duckdns.org; Token wird gefragt oder aus DUCKDNS_TOKEN gelesen
     --port 3000                   fester Port (sonst wird ein freier Port automatisch gewählt)
     --public                      ohne HTTPS: erreichbar unter http://<Server>:<Port>
     --local                       nur hinter einem eigenen Webserver (nginx, Apache, Caddy) erreichbar
     --install                     alle Fragen erneut stellen, z. B. wenn sich Netz oder Adresse geändert haben
                                   (die Erstinstallation fragt von selbst, Updates nicht; Enter behält den Wert)
     --system-updates on|off       automatische Updates des Betriebssystems, bei Bedarf mit Neustart in der Nacht
                                   (bei der Erstinstallation an, auf bestehenden Servern nur auf Wunsch)
     --yes                         Update: fehlende Voraussetzungen (z. B. Node.js) ohne Rückfrage aktualisieren

 Erneut ausführen = Update: Daten und config.json bleiben, die App startet neu.
EOF
    return 0
  fi
  awk 'NR > 2 && /^# =====/ { exit } NR > 2' "$0" | sed 's/^# \{0,1\}//'
}
# language first, so that every later message uses it
NEXT=0
for a in "$@"; do
  [ "$NEXT" -eq 1 ] && [ "$a" = de ] && UI=de
  NEXT=0; [ "$a" = --lang ] && NEXT=1
done
[ -f config.json ] && CFG_LANG="$(sed -n 's/.*"language"[[:space:]]*:[[:space:]]*"\([a-z][a-z]\)".*/\1/p' config.json 2>/dev/null | head -n1)" || CFG_LANG=""
while [ $# -gt 0 ]; do
  # an option without its value would otherwise end the script without a message
  case "$1" in --lang|--port|--school|--domain|--https|--system-updates) [ $# -ge 2 ] || { L "Option $1 needs a value." "Option $1 braucht einen Wert."; echo; exit 1; } ;; esac
  case "$1" in
    --lang) LANG_ARG="$2"; shift 2 ;;
    --port) PORT_ARG="${2:-}"; shift 2 ;;
    --school) SCHOOL_ARG="${2:-}"; shift 2 ;;
    --domain) DOMAIN_ARG="${2:-}"; shift 2 ;;
    --public) MODE_ARG="public"; shift ;;
    --local) MODE_ARG="local"; shift ;;
    --https) HTTPS_ARG="$2"; shift 2 ;;
    --system-updates)
      case "$2" in on|off) SYSUP_ARG="$2" ;; *) L "Unknown value for --system-updates: $2 (on or off)" "Unbekannter Wert für --system-updates: $2 (on oder off)"; echo; exit 1 ;; esac
      shift 2 ;;
    --install) SETUP=1; FULL=1; shift ;;
    --yes) YES=1; shift ;;
    -h|--help) HELP=1; shift ;;
    *) L "Unknown option: $1 (help: bash install.sh --help)" "Unbekannte Option: $1 (Hilfe: bash install.sh --help)"; echo; exit 1 ;;
  esac
done
[ "$HELP" -eq 1 ] && { usage; exit 0; }

if [ -t 1 ]; then B=$'\033[1m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; M=$'\033[35m'; N=$'\033[0m'; else B=; G=; Y=; R=; M=; N=; fi
step() { printf '\n%s▸ %s%s\n' "$B$M" "$(L "$@")" "$N"; }
ok()   { printf '  %s✓%s %s\n' "$G" "$N" "$(L "$@")"; }
warn() { printf '  %s!%s %s\n' "$Y" "$N" "$(L "$@")"; }
fail() { printf '\n%s✗ %s%s\n' "$B$R" "$(L "$@")" "$N" >&2; exit 1; }
say()  { printf '%s\n' "$(L "$@")"; }

[ -f server.js ] && [ -d public ] || fail "server.js or public/ is missing. Please run this in the folder QuizE was unpacked into." "server.js bzw. public/ fehlen. Bitte im Ordner ausführen, in den QuizE entpackt wurde."

# ---------------------------------------------------------------------------- Rights
# systemd, users, Caddy and the firewall need root. QuizE itself runs without root privileges later on.
if [ "$(id -u)" -ne 0 ]; then
  [ "$CFG_LANG" = de ] && [ -z "$LANG_ARG" ] && UI=de
  command -v sudo >/dev/null 2>&1 || fail "Please run this as root." "Bitte als root ausführen."
  say "Administrator rights are needed – continuing with sudo …" "Dafür sind Administratorrechte nötig – weiter mit sudo …"
  exec sudo --preserve-env=DUCKDNS_TOKEN bash "$APP_DIR/install.sh" ${ORIG_ARGS[@]+"${ORIG_ARGS[@]}"}
fi

# ---------------------------------------------------------------------------- Language
# German is built in, every other language is a dictionary lang/<code>.json (in releases: public/lang/)
LANGS="en de"
for f in lang/??.json public/lang/??.json; do
  c="$(basename "$f" .json)"
  if [ -f "$f" ] && [[ " $LANGS " != *" $c "* ]]; then LANGS="$LANGS $c"; fi
done
lang_name() { case "$1" in en) echo English ;; de) echo Deutsch ;; fr) echo Français ;; es) echo Español ;; it) echo Italiano ;; *) echo "$1" ;; esac; }
LANGUAGE="$LANG_ARG"
[ "$SETUP" -eq 0 ] || [ -t 0 ] || { L "--install needs a terminal." "--install braucht ein Terminal."; echo; exit 1; }
if [ -z "$LANGUAGE" ] && [ "$SETUP" -eq 1 ] && [ -f config.json ]; then
  printf '\n%s▸ Language / Sprache%s\n' "$B$M" "$N"
  n=0; for c in $LANGS; do n=$((n + 1)); echo "  $n) $(lang_name "$c")"; done
  while [ -z "$LANGUAGE" ]; do
    read -r -p "  Enter = $(lang_name "${CFG_LANG:-de}"): " pick || pick=""
    [ -n "$pick" ] || { LANGUAGE="${CFG_LANG:-de}"; break; }
    n=0; for c in $LANGS; do n=$((n + 1)); if [ "$pick" = "$n" ] || [ "$pick" = "$c" ]; then LANGUAGE="$c"; fi; done
  done
  LANG_ARG="$LANGUAGE"   # wird in config.json übernommen
elif [ -n "$LANGUAGE" ]; then
  [[ "$LANGUAGE" =~ ^[a-z][a-z]$ && " $LANGS " == *" $LANGUAGE "* ]] || fail "Unknown language: $LANGUAGE (available: $LANGS)" "Unbekannte Sprache: $LANGUAGE (verfügbar: $LANGS)"
elif [ -f config.json ]; then
  LANGUAGE="${CFG_LANG:-de}"   # installations from before the language choice are German
elif [ -t 0 ]; then
  printf '\n%s▸ Language / Sprache%s\n' "$B$M" "$N"
  n=0; for c in $LANGS; do n=$((n + 1)); echo "  $n) $(lang_name "$c")"; done
  while [ -z "$LANGUAGE" ]; do
    read -r -p "  Default language of the platform / Standardsprache der Plattform [1]: " pick || pick=1
    n=0; for c in $LANGS; do n=$((n + 1)); if [ "${pick:-1}" = "$n" ] || [ "${pick:-1}" = "$c" ]; then LANGUAGE="$c"; fi; done
  done
else
  LANGUAGE=en
fi
if [ "$LANGUAGE" = de ]; then UI=de; else UI=en; fi

# ---------------------------------------------------------------------------- Umgebung
{ [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1; } || fail "systemd is missing. QuizE needs Ubuntu, Debian or Raspberry Pi OS with systemd." "systemd fehlt. QuizE braucht Ubuntu, Debian oder Raspberry Pi OS mit systemd."
OS_NAME="$(. /etc/os-release 2>/dev/null; printf '%s' "${PRETTY_NAME:-Linux}")"
OS_LIKE="$(. /etc/os-release 2>/dev/null; printf '%s' " ${ID:-} ${ID_LIKE:-} ")"
case "$OS_LIKE" in
  *" debian "*|*" ubuntu "*|*" raspbian "*) ok "System: $OS_NAME" ;;
  *) warn "System: $OS_NAME – tested are Ubuntu, Debian and Raspberry Pi OS." "System: $OS_NAME – getestet sind Ubuntu, Debian und Raspberry Pi OS." ;;
esac
if [[ "$(uname -m)" =~ ^(armv[67]l|i[3-6]86)$ ]]; then
  fail "This is a 32-bit system. Node.js no longer exists for it – please install the 64-bit version of the system. Nothing was changed." "Das ist ein 32-Bit-System. Dafür gibt es kein aktuelles Node.js mehr – bitte die 64-Bit-Fassung des Systems installieren. Es wurde nichts geändert."
fi

step "Checking Node.js" "Node.js prüfen"
# Mindestversion steht in package.json (engines.node), dieselbe Angabe prüft das Update im Browser (updater.js)
node_min() { node -e 'const n = (v) => v.split(".").map(Number), a = n(process.versions.node), b = n(process.argv[1]); let d = 0; for (let i = 0; i < 3 && !d; i++) d = a[i] - (b[i] || 0); process.exit(d < 0 ? 1 : 0)' "$1" 2>/dev/null; }

# Sie ist der letzte Stand mit Sicherheitsupdates der ältesten Reihe, die wir zulassen, und wird mit jeder Version von QuizE angehoben.
NODE_NEED="$(sed -n 's/.*"node"[[:space:]]*:[[:space:]]*"[^0-9]*\([0-9.]*\)".*/\1/p' package.json | head -n1)"
NODE_NEED="${NODE_NEED:-24.24.0}"
# Installiert wird die neueste Langzeitversion
NODE_MAJOR=26
[ "$NODE_MAJOR" -ge "${NODE_NEED%%.*}" ] || NODE_MAJOR="${NODE_NEED%%.*}"

# Eigenes Node.js nur für QuizE nach .node/ holen (offizielles Archiv, SHA-256 geprüft) bzw. auffrischen.
# Das Node.js des Servers bleibt unverändert. Ergebnis 0 = .node/bin/node ist da und läuft.
get() { if command -v curl >/dev/null 2>&1; then curl -fsSL --connect-timeout 10 --max-time 300 -o "$2" "$1"; else wget -q --timeout=30 --tries=2 -O "$2" "$1"; fi; }
own_node_ok() { "$APP_DIR/.node/bin/node" -e 0 >/dev/null 2>&1; }
# Node.js ab Reihe 26 braucht libatomic, das auf frischen Ubuntu- und Debian-Systemen fehlt. Ergebnis 0 = dieses Node läuft
node_runs() {
  local err
  err="$("$1" -e 0 2>&1 >/dev/null)" && return 0
  if [[ "$err" == *libatomic* ]] && command -v apt-get >/dev/null 2>&1; then
    say "  Installing the system library libatomic1 (needed by Node.js) …" "  Systembibliothek libatomic1 wird installiert (braucht Node.js) …"
    { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq libatomic1; } >/dev/null 2>&1 || true
    err="$("$1" -e 0 2>&1 >/dev/null)" && return 0
  fi
  warn "This Node.js does not run here: ${err%%$'\n'*}" "Dieses Node.js läuft hier nicht: ${err%%$'\n'*}"
  return 1
}
fetch_node() {
  local arch base="https://nodejs.org/dist/latest-v$NODE_MAJOR.x" tmp="$APP_DIR/.node-neu" file ver
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) arch=x64 ;; Linux-aarch64|Linux-arm64) arch=arm64 ;;
    *) return 1 ;;
  esac
  if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1 && command -v apt-get >/dev/null 2>&1; then
    say "  Installing curl …" "  curl wird installiert …"
    { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl ca-certificates; } >/dev/null 2>&1 || true
  fi
  rm -rf "$tmp"; mkdir -p "$tmp/node" || return 1
  if get "$base/SHASUMS256.txt" "$tmp/summen" 2>/dev/null; then
    file="$(grep -oE "node-v[0-9.]+-linux-$arch\.tar\.gz" "$tmp/summen" | head -n1 || true)"
    ver="$(printf '%s' "$file" | grep -oE 'v[0-9.]+' | head -n1 || true)"
    if own_node_ok && [ "$("$APP_DIR/.node/bin/node" -v)" = "$ver" ]; then rm -rf "$tmp"; return 0; fi
    if [ -n "$file" ]; then
      say "  Downloading Node.js $ver from nodejs.org …" "  Node.js $ver wird von nodejs.org geladen …"
      if get "$base/$file" "$tmp/$file" \
        && (cd "$tmp" && grep " $file\$" summen | sha256sum -c - >/dev/null 2>&1) \
        && tar xzf "$tmp/$file" -C "$tmp/node" --strip-components=1 --no-same-owner \
        && node_runs "$tmp/node/bin/node"; then
        rm -rf "$APP_DIR/.node"; mv "$tmp/node" "$APP_DIR/.node"
      fi
    fi
  fi
  rm -rf "$tmp"
  own_node_ok
}
# Vor einem Update (config.json ist schon da): Erfüllt der Server die Anforderungen? Bis zur Antwort ändert sich nichts,
# das laufende QuizE bleibt an. LIST = kann das Skript selbst erledigen, SELF = muss von Hand geschehen.
ask_yes() {
  local a
  while :; do
    read -r -p "  $(L "$1" "$2") " a || { echo; return 1; }
    case "$(printf '%s' "$a" | tr 'A-Z' 'a-z')" in j|ja|y|yes) return 0 ;; n|nein|no) return 1 ;; esac
  done
}
not_updated() { fail "Update cancelled. The running QuizE was not touched. The new files are already in this folder, so please run “sudo bash install.sh” again before the next restart." "Update abgebrochen. Das laufende QuizE wurde nicht angefasst. Die neuen Dateien liegen schon in diesem Ordner, deshalb vor dem nächsten Neustart „sudo bash install.sh“ erneut ausführen."; }
if [ -f config.json ]; then
  # ein früher geladenes eigenes Node zählt mit
  if own_node_ok && ! node_min "$NODE_NEED"; then export PATH="$APP_DIR/.node/bin:$PATH"; hash -r; fi
  LIST=(); SELF=(); NODE_OLD=0; SPACE=100
  if ! node_min "$NODE_NEED"; then
    HAVE="$(node -v 2>/dev/null || L "not found" "nicht gefunden")"
    LINE="$(L "Node.js: installed $HAVE, needed $NODE_NEED or newer" "Node.js: installiert $HAVE, nötig $NODE_NEED oder neuer")"
    NODE_OLD=1; SPACE=400; LIST+=("$LINE → $(L "Node.js $NODE_MAJOR, only for QuizE in .node/" "Node.js $NODE_MAJOR, nur für QuizE in .node/")")
  fi
  FREE="$(df -Pm . 2>/dev/null | awk 'NR == 2 { print $4 }' || true)"
  if [[ "$FREE" =~ ^[0-9]+$ ]] && [ "$FREE" -lt "$SPACE" ]; then
    SELF+=("$(L "Disk space: $FREE MB free, $SPACE MB needed" "Speicherplatz: $FREE MB frei, nötig $SPACE MB")")
  fi
  for d in . config.json data; do
    if [ -e "$d" ] && [ ! -w "$d" ]; then SELF+=("$(L "Write permission missing: $APP_DIR/$d" "Schreibrecht fehlt: $APP_DIR/$d")"); fi
  done
  if [ "${#LIST[@]}" -gt 0 ] || [ "${#SELF[@]}" -gt 0 ]; then
    printf '\n%s%s%s\n' "$B$Y" "$(L "The following must be updated before the update:" "Folgendes muss vor dem Update aktualisiert werden:")" "$N"
    for x in ${LIST[@]+"${LIST[@]}"} ${SELF[@]+"${SELF[@]}"}; do printf '  • %s\n' "$x"; done
    echo
    if [ "${#SELF[@]}" -gt 0 ]; then
      say "  Please do this yourself first:" "  Bitte zuerst selbst erledigen:"
      for x in "${SELF[@]}"; do printf '  • %s\n' "$x"; done
      not_updated
    fi
    if [ "$YES" -eq 0 ]; then
      if [ ! -t 0 ]; then
        say "  No terminal for the question. To carry this out without asking: sudo bash install.sh --yes" "  Kein Terminal für die Rückfrage. Ohne Rückfrage durchführen: sudo bash install.sh --yes"
        not_updated
      fi
      ask_yes "Carry this out now? [Yes/No]" "Soll es jetzt durchgeführt werden? [Ja/Nein]" || not_updated
    fi
    if [ "$NODE_OLD" -eq 1 ]; then
      if fetch_node; then export PATH="$APP_DIR/.node/bin:$PATH"; hash -r; fi
      if ! node_min "$NODE_NEED"; then
        warn "Node.js could not be updated (internet access?)." "Node.js konnte nicht aktualisiert werden (Internetzugang?)."
        not_updated
      fi
    fi
  fi
fi
# Immer das eigene Node verwenden und auffrischen: So kommen Sicherheitsupdates mit jedem Lauf, egal was sonst installiert ist
if fetch_node; then export PATH="$APP_DIR/.node/bin:$PATH"; hash -r
elif ! command -v node >/dev/null 2>&1; then
  fail "Node.js could not be downloaded from nodejs.org (internet access, curl or wget?). Please install Node.js $NODE_MAJOR yourself: https://nodejs.org" "Node.js ließ sich nicht von nodejs.org laden (Internetzugang, curl oder wget?). Bitte Node.js $NODE_MAJOR selbst installieren: https://nodejs.org"
fi
node_min "$NODE_NEED" || fail "Node.js $(node -v) is too old – QuizE needs at least $NODE_NEED. Please update to Node.js $NODE_MAJOR." "Node.js $(node -v) ist zu alt – QuizE braucht mindestens $NODE_NEED. Bitte auf Node.js $NODE_MAJOR aktualisieren."
NODE_BIN="$(command -v node)"
OWN_NODE=0; [ "$NODE_BIN" = "$APP_DIR/.node/bin/node" ] && OWN_NODE=1
if [ "$OWN_NODE" -eq 1 ]; then ok "Node.js $(node -v) (separate copy for QuizE, in .node/)" "Node.js $(node -v) (eigenes für QuizE, in .node/)"; else ok "Node.js $(node -v)"; fi

# Wert aus config.json lesen (leer, wenn nicht vorhanden)
cfg() { [ -f config.json ] && node -p 'try { const v = require("./config.json")[process.argv[1]]; v == null ? "" : String(v) } catch { "" }' "$1" 2>/dev/null || true; }

is_domain() { [[ "$1" =~ ^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$ ]]; }
is_domain_dir() { is_domain "$(basename "$APP_DIR")" && [[ "$(basename "$APP_DIR")" =~ \.[A-Za-z]{2,}$ ]]; }

# Name vor der Domain erfragen und DOMAIN setzen: Standard ist quize.<domain>. Hat die Eingabe schon einen Namen davor
# (game.meine-schule.de), bleibt sie mit Enter, wie sie ist.
ask_subdomain() {
  local base="$1" std="quize.$1" sub
  [[ "$base" != quize.* ]] || { DOMAIN="$base"; return 0; }
  [[ "$base" != *.*.* ]] || std="$base"
  say "  Which name should come before it? Any name works, e.g. game for game.$base (- = none, just $base)." "  Welcher Name soll davor stehen? Er ist frei wählbar, z. B. game für game.$base (- = keiner, nur $base)."
  while :; do
    read -r -p "$(L "  Subdomain (Enter = $std)" "  Subdomain (Enter = $std)"): " sub || fail "Input cancelled." "Eingabe abgebrochen."
    sub="$(printf '%s' "$sub" | tr 'A-Z' 'a-z' | tr -d '[:space:]')"; sub="${sub#http*://}"; sub="${sub%%/*}"
    case "$sub" in
      '') DOMAIN="$std"; return 0 ;;
      -|"$base") DOMAIN="$base"; return 0 ;;
    esac
    sub="${sub%".$base"}"; sub="${sub%.}"   # auch die ganze Adresse oder „game.“ ist in Ordnung
    is_domain "$sub.$base" && { DOMAIN="$sub.$base"; return 0; }
    warn "Invalid name: $sub (letters, digits and hyphens)" "Ungültiger Name: $sub (Buchstaben, Ziffern und Bindestriche)"
  done
}

# ---------------------------------------------------------------------------- HTTPS
# QuizE richtet dafür Caddy selbst ein. domain = eigene Domain (Let's Encrypt über Port 80/443), free = DuckDNS + Let's Encrypt (DNS-Prüfung, keine Portfreigabe),
# offline = selbst-signiert. Die Wahl steht als httpsSetup in config.json und gilt auch beim Update.
CADDYFILE=/etc/caddy/Caddyfile
CADDY_MARK="# quize-https $APP_DIR"
CADDY_ENV=/etc/systemd/system/caddy.service.d/quize.conf
CERT_JOB=/etc/cron.daily/quize-cert
CRT=/etc/caddy/quize.crt
KEY=/etc/caddy/quize.key
CADDY_MORE=/etc/caddy/weitere    # eigene Dateien *.caddy (z. B. eine zweite Schule), die install.sh nicht anfasst
lan_ip() { hostname -I 2>/dev/null | awk '{print $1}' || true; }
caddy_is_ours() { [ -f "$CADDYFILE" ] && grep -qxF "$CADDY_MARK" "$CADDYFILE"; }
caddy_is_quize() { [ -f "$CADDYFILE" ] && grep -q "^# quize-https " "$CADDYFILE"; }
# Nur die unveränderte Beispielseite des Pakets darf ersetzt werden
caddy_is_default() {
  [ ! -f "$CADDYFILE" ] || [ "$(sed -e 's/#.*//' -e 's/[[:space:]]//g' "$CADDYFILE" | tr -d '\n')" = ':80{root*/usr/share/caddyfile_server}' ]
}
web_server_active() {
  local s
  for s in nginx apache2 httpd lighttpd; do systemctl is-active --quiet "$s" 2>/dev/null && return 0; done
  return 1
}

HTTPS_SAVED="$(cfg httpsSetup)"
HTTPS_MODE="${HTTPS_ARG:-$HTTPS_SAVED}"
case "$HTTPS_MODE" in ''|domain|free|offline|off) ;; *) fail "Unknown value for --https: $HTTPS_MODE (domain, free, offline or off)" "Unbekannter Wert für --https: $HTTPS_MODE (domain, free, offline oder off)" ;; esac
# Gefragt wird nur bei der Erstinstallation (noch keine config.json) und mit --install – nie beim Update.
# Läuft schon ein anderer Webserver oder ein eigener Caddy, bleibt es bei ihm.
CAN_CADDY=0
if { command -v caddy >/dev/null 2>&1 || command -v apt-get >/dev/null 2>&1; } && ! web_server_active && { caddy_is_ours || caddy_is_default; }; then CAN_CADDY=1; fi
if [ "$CAN_CADDY" -eq 1 ] && [ -z "$HTTPS_ARG$MODE_ARG" ] && { [ ! -f config.json ] || [ "$SETUP" -eq 1 ]; }; then
  if [ "$SETUP" -eq 0 ] && { [ -n "$DOMAIN_ARG" ] || is_domain_dir; } \
    && [[ ! "${DOMAIN_ARG:-$(basename "$APP_DIR")}" =~ \.(local|lan|home|internal|intern|box|test)$ ]]; then
    HTTPS_MODE=domain   # Domain ist schon bekannt
    [[ "${DOMAIN_ARG:-$(basename "$APP_DIR")}" == *.duckdns.org ]] && HTTPS_MODE=free
  elif [ -t 0 ]; then
    step "How should the devices connect?" "Wie sollen sich die Geräte verbinden?"
    [ -n "$HTTPS_SAVED" ] && say "  Enter keeps the current setup ($HTTPS_SAVED)." "  Enter behält die bisherige Einrichtung ($HTTPS_SAVED)."
    say "  1) Own domain, reachable from the internet, e.g. quize.my-school.org – HTTPS automatically (server, VPS)" "  1) Eigene Domain, aus dem Internet erreichbar, z. B. quize.meine-schule.de – HTTPS automatisch (Server, VPS)"
    say "  2) Home or school network with a free address name.duckdns.org – no warning (internet needed now and then)" "  2) Heim- oder Schulnetz mit kostenloser Adresse name.duckdns.org – keine Warnung (ab und zu Internet nötig)"
    say "  3) Network without internet – self-signed certificate, every device shows a warning" "  3) Netz ohne Internet – selbst-signiertes Zertifikat, jedes Gerät zeigt eine Warnung"
    say "  4) Without HTTPS: http://<server>:<port>, or a web server on another machine" "  4) Ohne HTTPS: http://<Server>:<Port>, oder ein Webserver auf einem anderen Rechner"
    while :; do
      read -r -p "$(L "  Choice" "  Auswahl")$([ -n "$HTTPS_SAVED" ] || echo ' [1]'): " pick || fail "No selection" "Keine Auswahl"
      case "${pick:-${HTTPS_SAVED:-1}}" in
        1) HTTPS_MODE=domain; break ;;
        2) HTTPS_MODE=free; break ;;
        3) HTTPS_MODE=offline; break ;;
        4) if [ -n "$HTTPS_SAVED" ]; then HTTPS_MODE=off; else MODE_ARG=public; fi; break ;;
        domain|free|offline) break ;;
      esac
    done
  fi
fi

# DuckDNS: Name auf die Adresse zeigen lassen. 0 = angenommen, 1 = Name/Token falsch, 2 = nicht erreichbar
duck_update() {
  MS_NAME="${1%.duckdns.org}" MS_TOKEN="$2" MS_IP="$3" node -e '
    const q = new URLSearchParams({ domains: process.env.MS_NAME, token: process.env.MS_TOKEN, ip: process.env.MS_IP });
    fetch("https://www.duckdns.org/update?" + q, { signal: AbortSignal.timeout(10000) }).then((r) => r.text()).then((t) => process.exit(t.trim() === "OK" ? 0 : 1)).catch(() => process.exit(2));'
}

DUCK_TOKEN=""
if [ -n "$HTTPS_MODE" ] && [ "$HTTPS_MODE" != "off" ]; then
  [ "$MODE_ARG" != "public" ] || fail "--https and --public do not go together." "--https und --public schließen sich aus."
  command -v caddy >/dev/null 2>&1 || command -v apt-get >/dev/null 2>&1 \
    || fail "Please install Caddy first (https://caddyserver.com/docs/install)." "Bitte zuerst Caddy installieren (https://caddyserver.com/docs/install)."
  ! web_server_active || fail "Another web server is running (nginx, Apache …). Use the templates in webserver/ with it, or stop it." "Es läuft schon ein Webserver (nginx, Apache …). Dafür die Vorlagen in webserver/ verwenden oder ihn beenden."
  caddy_is_ours || caddy_is_default \
    || fail "$CADDYFILE has its own content and is not overwritten. Add QuizE there yourself (template: webserver/Caddyfile)." "$CADDYFILE hat eigene Inhalte und wird nicht überschrieben. QuizE dort selbst eintragen (Vorlage: webserver/Caddyfile)."
fi
if [ "$HTTPS_MODE" = "free" ]; then
  # Name und Token: Option bzw. Umgebung > bereits gespeichert > Eingabe. Beim Update ist beides gespeichert.
  DUCK="$DOMAIN_ARG"
  DUCK_TOKEN="${DUCKDNS_TOKEN:-}"
  [ -z "$DUCK" ] && DUCK="$(cfg domain)"
  [[ "$DUCK" == *.duckdns.org ]] || DUCK=""
  [ -z "$DUCK_TOKEN" ] && [ -r "$CADDY_ENV" ] && DUCK_TOKEN="$(sed -n 's/^Environment=DUCKDNS_TOKEN=//p' "$CADDY_ENV")"
  duck_ok() { [[ "$1" =~ ^[a-z0-9-]+\.duckdns\.org$ ]] && [[ "$2" =~ ^[A-Za-z0-9-]+$ ]]; }
  if { [ "$FULL" -eq 1 ] || ! duck_ok "$DUCK" "$DUCK_TOKEN"; } && [ -t 0 ]; then
    OLD_DUCK="$DUCK"; OLD_TOKEN="$DUCK_TOKEN"
    [ -z "$OLD_DUCK" ] || say "  Press Enter to keep a value." "  Enter behält den bisherigen Wert."
    step "Free address (DuckDNS)" "Kostenlose Adresse (DuckDNS)"
    say "  Open https://www.duckdns.org on any device, sign in, create a name and copy the token shown at the top." "  Auf irgendeinem Gerät https://www.duckdns.org öffnen, anmelden, einen Namen anlegen und den oben angezeigten Token kopieren."
    TRIES=0
    while :; do
      TRIES=$((TRIES + 1))
      [ "$TRIES" -le 3 ] || fail "Setup cancelled after three attempts. Just run install.sh again." "Nach drei Versuchen abgebrochen. Einfach install.sh erneut ausführen."
      read -r -p "$(L "  Name (e.g. quize-myschool)" "  Name (z. B. quize-meineschule)")${OLD_DUCK:+ [$OLD_DUCK]}: " DUCK || fail "Input cancelled." "Eingabe abgebrochen."
      DUCK="${DUCK:-$OLD_DUCK}"
      DUCK="$(printf '%s' "$DUCK" | tr 'A-Z' 'a-z' | tr -d '[:space:]')"
      DUCK="${DUCK#https://}"; DUCK="${DUCK%/}"; DUCK="${DUCK%.duckdns.org}.duckdns.org"
      read -r -s -p "$(L "  Token (input stays hidden): " "  Token (Eingabe bleibt unsichtbar): ")" DUCK_TOKEN || fail "Input cancelled." "Eingabe abgebrochen."
      echo
      DUCK_TOKEN="$(printf '%s' "$DUCK_TOKEN" | tr -d '[:space:]')"
      DUCK_TOKEN="${DUCK_TOKEN:-$OLD_TOKEN}"
      if ! duck_ok "$DUCK" "$DUCK_TOKEN"; then
        warn "Name: letters, digits and hyphens. Token: paste it completely." "Name: Buchstaben, Ziffern und Bindestriche. Token: vollständig einfügen."
        continue
      fi
      rc=0; duck_update "$DUCK" "$DUCK_TOKEN" "$(lan_ip)" || rc=$?
      case "$rc" in
        0) ok "DuckDNS accepted name and token" "DuckDNS hat Name und Token angenommen"; break ;;
        1) warn "DuckDNS rejects this – is the name created in your account and the token correct?" "DuckDNS lehnt das ab – ist der Name in deinem Konto angelegt und der Token richtig?" ;;
        *) warn "DuckDNS is not reachable – continuing, the input could not be checked." "DuckDNS nicht erreichbar – weiter, die Eingabe ließ sich nicht prüfen."; break ;;
      esac
    done
  fi
  [[ "$DUCK" =~ ^[a-z0-9-]+\.duckdns\.org$ ]] || fail "--https free needs --domain name.duckdns.org (lower case)." "--https free braucht --domain name.duckdns.org (Kleinbuchstaben)."
  [[ "$DUCK_TOKEN" =~ ^[A-Za-z0-9-]+$ ]] || fail "DuckDNS token missing or invalid (DUCKDNS_TOKEN)." "DuckDNS-Token fehlt oder ist ungültig (DUCKDNS_TOKEN)."
  DOMAIN_ARG="$DUCK"
fi

# Domain: --domain > Ordnername (wenn er wie eine Domain aussieht) > früher gespeichert
DOMAIN="$DOMAIN_ARG"
if [ -z "$DOMAIN" ] && is_domain "$(basename "$APP_DIR")"; then DOMAIN="$(basename "$APP_DIR")"; fi
[ -z "$DOMAIN" ] && DOMAIN="$(cfg domain)"
[ "$HTTPS_MODE" = "offline" ] && DOMAIN=""   # ohne Internet gibt es nur IP und .local-Namen
# --install ohne HTTPS-Einrichtung: auch die Adresse erneut erfragen
DOMAIN_CLEAR=""
if [ "$HTTPS_MODE" = "domain" ]; then
  [[ "$DOMAIN" == *.duckdns.org ]] && [ -z "$DOMAIN_ARG" ] && DOMAIN=""   # von einer früheren Einrichtung
  if [ -t 0 ] && { [ -z "$DOMAIN" ] || [ "$FULL" -eq 1 ]; } && [ -z "$DOMAIN_ARG" ]; then
    step "Address" "Adresse"
    say "  The full address, e.g. quize.my-school.org, must already point to this server (DNS A record), and ports 80 and 443 must be reachable from the internet." "  Die ganze Adresse, z. B. quize.meine-schule.de, muss schon auf diesen Server zeigen (DNS-A-Eintrag), Port 80 und 443 müssen aus dem Internet erreichbar sein."
    while :; do
      read -r -p "$(L "  Domain (e.g. my-school.org)" "  Domain (z. B. meine-schule.de)")${DOMAIN:+ [$DOMAIN]}: " pick || fail "Input cancelled." "Eingabe abgebrochen."
      pick="$(printf '%s' "${pick:-$DOMAIN}" | tr 'A-Z' 'a-z' | tr -d '[:space:]')"; pick="${pick#http*://}"; pick="${pick%%/*}"
      if is_domain "$pick"; then
        [ "$pick" = "$DOMAIN" ] || ask_subdomain "$pick"   # Enter behält die bisherige Adresse
        break
      fi
      warn "Invalid domain: $pick" "Ungültige Domain: $pick"
    done
  fi
  [ -n "$DOMAIN" ] || fail "--https domain needs --domain quize.my-school.org." "--https domain braucht --domain quize.meine-schule.de."
elif [ "$FULL" -eq 1 ] && [ -t 0 ] && { [ -z "$HTTPS_MODE" ] || [ "$HTTPS_MODE" = "off" ]; }; then
  [[ "$HTTPS_MODE" = "off" && "$DOMAIN" == *.duckdns.org ]] && DOMAIN=""
  step "Address" "Adresse"
  while :; do
    read -r -p "$(L "  Domain (Enter keeps it, - = none)" "  Domain (Enter behält sie, - = keine)") [${DOMAIN:--}]: " pick || pick=""
    case "$pick" in
      '') break ;;
      -) DOMAIN=""; DOMAIN_CLEAR=1; web_server_active || MODE_ARG="${MODE_ARG:-public}"; break ;;
      *) is_domain "$pick" && { DOMAIN="$pick"; break; }; warn "Invalid domain: $pick" "Ungültige Domain: $pick" ;;
    esac
  done
fi
# Die DuckDNS-Adresse gehört zur Einrichtung und entfällt mit ihr
if [ "$HTTPS_MODE" = "off" ] && [ -z "$DOMAIN_ARG" ] && [[ "$DOMAIN" == *.duckdns.org ]]; then DOMAIN=""; fi
if [ -n "$DOMAIN" ] && ! is_domain "$DOMAIN"; then fail "Invalid domain: $DOMAIN" "Ungültige Domain: $DOMAIN"; fi
SITE="${DOMAIN:-$(basename "$APP_DIR")}"
SITE="${SITE//[^A-Za-z0-9.-]/-}"
NAME="quize-$SITE"                 # Name des Systemdienstes
OLD_NAME="mentiscore-$SITE"        # früherer Name (vor der Umbenennung) – wird abgelöst

[ -n "$DOMAIN" ] && ok "Domain: $DOMAIN" || warn "No domain (reachable via the IP address; set one with --domain)" "Keine Domain (erreichbar über die IP-Adresse; mit --domain festlegen)"

# ---------------------------------------------------------------------------- Dienst vorbereiten
# Laufende Instanz dieser Installation anhalten, damit ihr Port frei wird (Sitzungen werden dabei gespeichert;
# die App startet gleich wieder). So bleibt nur übrig, was wirklich ein anderes Programm belegt.
CUR_PORT="$(cfg port)"
# Bricht das Skript danach ab, die bisherige Instanz wieder starten – QuizE soll nie aus bleiben
STARTED=0
# Frühere Fassungen liefen auch mit PM2 (als root oder als normaler Benutzer). Diese Prozesse erst anhalten und nach dem
# geglückten Start als Systemdienst entfernen, sonst läuft QuizE doppelt. Gibt die betroffenen Benutzer aus.
PM2_FROM=""
pm2_all() {   # stop | restart | delete
  local u h
  for u in $(printf '%s\n' root "${SUDO_USER:-root}" "$(stat -c %U "$APP_DIR")" | sort -u); do
    h="$(getent passwd "$u" | cut -d: -f6)"
    { [ -n "$h" ] && [ -d "$h/.pm2" ] && command -v runuser >/dev/null 2>&1; } || continue
    runuser -u "$u" -- env ACT="$1" WHO="$u" APP="$APP_DIR" HOME="$h" PATH="$APP_DIR/.node/bin:$h/.local/bin:$PATH" bash -c '
      cd / || exit 0
      if ! command -v pm2 >/dev/null 2>&1; then
        for p in "$HOME"/.nvm/versions/node/*/bin; do [ -x "$p/pm2" ] && PATH="$PATH:$p"; done
      fi
      command -v pm2 >/dev/null 2>&1 || exit 0
      ids="$(pm2 jlist 2>/dev/null | node -e "let t=\"\";process.stdin.on(\"data\",(d)=>t+=d).on(\"end\",()=>{try{console.log(JSON.parse(t.slice(t.indexOf(\"[{\"))).filter((p)=>p.pm2_env.pm_cwd===process.env.APP).map((p)=>p.pm_id).join(\" \"))}catch{}})")"
      [ -n "$ids" ] || exit 0
      for i in $ids; do pm2 "$ACT" "$i" >/dev/null 2>&1; done
      [ "$ACT" = delete ] && pm2 save --force >/dev/null 2>&1
      echo "$WHO"' 2>/dev/null || true
  done
}
restore_app() {
  [ "$STARTED" -eq 1 ] && return 0
  if [ -n "$PM2_FROM" ]; then pm2_all restart >/dev/null; else systemctl start "$NAME" >/dev/null 2>&1 || true; fi
}
trap restore_app EXIT
PM2_FROM="$(pm2_all stop | tr '\n' ' ')"
systemctl stop "$NAME" >/dev/null 2>&1 || true
if [ -n "$HTTPS_MODE" ] || [ "$FULL" -eq 1 ]; then
  for u in /etc/systemd/system/quize-*.service; do
    [ -f "$u" ] && grep -qxF "WorkingDirectory=$APP_DIR" "$u" && systemctl stop "$(basename "$u")" >/dev/null 2>&1 || true
  done
fi
# ---------------------------------------------------------------------------- Port
step "Choosing the port" "Port wählen"
# belegt? (exit 0 = belegt) – prüft lokal und auf allen Adressen
port_busy() {
  node -e '
    const net = require("net"), p = +process.argv[1];
    const t = (h) => new Promise((r) => { const s = net.createServer(); s.once("error", (e) => r(e.code !== "EADDRNOTAVAIL")); s.listen(p, h, () => s.close(() => r(false))); });
    // nacheinander prüfen – gleichzeitig würden sich die beiden Test-Sockets unter Linux gegenseitig blockieren
    (async () => process.exit((await t("127.0.0.1")) || (await t("0.0.0.0")) ? 0 : 1))();' "$1"
}
# lauscht dort schon etwas? (exit 0 = ja), z. B. ein Webserver auf 80/443
listening() {
  node -e '
    const s = require("net").connect(+process.argv[1], "127.0.0.1");
    s.setTimeout(1500); s.on("connect", () => process.exit(0)); s.on("error", () => process.exit(1)); s.on("timeout", () => process.exit(1));' "$1"
}
# Ports, an die Webserver-Konfigurationen schon weiterleiten (andere Seiten) – die nicht vergeben,
# auch wenn die App dahinter gerade nicht läuft
proxy_ports() {
  { grep -hoE 'proxy_pass[[:space:]]+https?://(127\.0\.0\.1|localhost|\[::1\]):[0-9]+' \
      /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf 2>/dev/null || true
    grep -hoiE 'ProxyPass[[:space:]]+\S+[[:space:]]+https?://(127\.0\.0\.1|localhost):[0-9]+' \
      /etc/apache2/sites-enabled/* /etc/httpd/conf.d/*.conf 2>/dev/null || true
  } | grep -oE '[0-9]+$' | sort -u || true
}
# Webserver-Konfiguration dieser Domain (nginx), aus der der Port kommt: setzt VH_FILE und VH_PORT
VH_FILE=""; VH_PORT=""
if [ -n "$DOMAIN" ]; then
  for f in "/etc/nginx/sites-enabled/$DOMAIN.conf" "/etc/nginx/sites-available/$DOMAIN.conf" "/etc/nginx/sites-enabled/$DOMAIN" "/etc/nginx/conf.d/$DOMAIN.conf"; do
    if [ -r "$f" ]; then
      p="$(grep -oE 'proxy_pass[[:space:]]+https?://(127\.0\.0\.1|localhost):[0-9]+' "$f" | head -n1 | grep -oE '[0-9]+$' || true)"
      if [ -n "$p" ]; then VH_FILE="$f"; VH_PORT="$p"; break; fi
    fi
  done
fi
RESERVED=" $(proxy_ports | tr '\n' ' ') "
find_free() {
  local p="$1" n=0
  while [ "$n" -lt 2000 ]; do
    [ "$p" -gt 65000 ] && p=3000
    if [[ "$RESERVED" != *" $p "* ]] && ! port_busy "$p"; then echo "$p"; return 0; fi
    p=$((p + 1)); n=$((n + 1))
  done
  return 1
}
valid_port() { [[ "$1" =~ ^[0-9]+$ ]] && [ "$1" -ge 1024 ] && [ "$1" -le 65535 ]; }

# frisch angehaltene Instanz braucht evtl. einen Moment, bis der Port frei ist
if [ -n "$CUR_PORT" ] && valid_port "$CUR_PORT"; then
  for _ in 1 2 3 4 5 6 7 8 9 10; do port_busy "$CUR_PORT" || break; sleep 0.5; done
fi

PROXY_FIX=""   # gesetzt, wenn der Webserver auf einen anderen Port zeigt, als die App jetzt nutzt
if [ -n "$PORT_ARG" ]; then
  valid_port "$PORT_ARG" || fail "Invalid port: $PORT_ARG (1024–65535)" "Ungültiger Port: $PORT_ARG (1024–65535)"
  port_busy "$PORT_ARG" && fail "Port $PORT_ARG is already used by another program. Choose a different port or leave out --port (a free one is then chosen automatically)." "Port $PORT_ARG ist schon von einem anderen Programm belegt. Anderen Port angeben oder --port weglassen (dann wird automatisch ein freier gewählt)."
  PORT="$PORT_ARG"
  ok "Port $PORT (fixed)" "Port $PORT (fest vorgegeben)"
else
  # Wunsch: Port aus der Webserver-Konfiguration > bisheriger Port > 3000
  WANT="${VH_PORT:-$CUR_PORT}"
  valid_port "${WANT:-x}" || WANT=3000
  if port_busy "$WANT"; then
    PORT="$(find_free $((WANT + 1)))" || fail "No free port found." "Kein freier Port gefunden."
    warn "Port $WANT is used by another program – QuizE automatically uses port $PORT" "Port $WANT ist von einem anderen Programm belegt – QuizE nutzt automatisch Port $PORT"
  else
    PORT="$WANT"
    if [ -n "$VH_PORT" ] && [ -n "$CUR_PORT" ] && [ "$CUR_PORT" != "$VH_PORT" ]; then
      ok "Port $PORT (from the web server configuration; config.json had $CUR_PORT)" "Port $PORT (aus der Webserver-Konfiguration; config.json hatte $CUR_PORT)"
    elif [ -n "$VH_PORT" ]; then ok "Port $PORT (from the web server configuration)" "Port $PORT (aus der Webserver-Konfiguration)"
    else ok "Port $PORT is free" "Port $PORT ist frei"; fi
  fi
fi
[ -n "$VH_PORT" ] && [ "$VH_PORT" != "$PORT" ] && PROXY_FIX="$PORT"

# ---------------------------------------------------------------------------- Erreichbarkeit (Modus)
# local  = nur 127.0.0.1, ein Webserver (nginx/Apache/Caddy) leitet weiter (HTTPS)
# public = auf allen Adressen, direkt erreichbar unter http://<Server>:<Port> (ohne Webserver)
CUR_HOST="$(cfg host)"
if [ -n "$HTTPS_MODE" ] && [ "$HTTPS_MODE" != "off" ]; then MODE="local"
elif [ "$HTTPS_MODE" = "off" ] && [ -z "$MODE_ARG" ]; then MODE="public"
elif [ -n "$MODE_ARG" ]; then MODE="$MODE_ARG"
elif [ "$CUR_HOST" = "127.0.0.1" ]; then MODE="local"
elif [ "$CUR_HOST" = "0.0.0.0" ]; then MODE="public"
else MODE="local"; fi
if [ "$MODE" = "local" ]; then HOST="127.0.0.1"; else HOST="0.0.0.0"; fi

step "Configuration" "Konfiguration"
if [ -L config.json ] || [ -L data ]; then
  fail "Use regular config.json and data paths (mounts are supported)." "Für config.json und data reguläre Pfade verwenden (Mounts sind möglich)."
fi
if [ "$MODE" = public ]; then
  warn "Direct HTTP access. Restrict the port to your proxy or trusted test network." "Direkter HTTP-Zugriff. Port per Firewall auf den Proxy oder das vertrauenswürdige Testnetz beschränken."
fi
SCHOOL="$SCHOOL_ARG"
if [ -z "$SCHOOL" ] && [ "$FULL" -eq 1 ] && [ -f config.json ] && [ -t 0 ]; then
  read -r -p "$(L "  Name of the school or organisation" "  Name der Schule oder Organisation") [$(cfg schoolName)]: " SCHOOL || SCHOOL=""
elif [ -z "$SCHOOL" ] && [ ! -f config.json ] && [ -t 0 ]; then
  read -r -p "$(L "  Name of the school or organisation (shown in the app) [My school]: " "  Name der Schule oder Organisation (erscheint in der App) [Meine Schule]: ")" SCHOOL
fi
# Automatische Systemupdates: --system-updates > gespeichert > bei Erstinstallation und --install an.
# Auf bestehenden Servern nie ungefragt einschalten, sie würden dann nachts neu starten (leer = nur Hinweis)
SYSUP="$SYSUP_ARG"
if [ -z "$SYSUP" ]; then
  case "$(cfg systemUpdates)" in
    true) SYSUP=on ;;
    false) SYSUP=off ;;
    *) if [ ! -f config.json ] || [ "$FULL" -eq 1 ]; then SYSUP=on; fi ;;
  esac
fi
# config.json anlegen bzw. ergänzen (vorhandene Werte bleiben, Geheimnisse werden nur einmal erzeugt)
(umask 077; mkdir -p data)
if [ -f config.json ]; then chmod 600 config.json; fi
chmod 700 data
MS_PORT="$PORT" MS_HOST="$HOST" MS_SCHOOL="$SCHOOL" MS_DOMAIN="$DOMAIN" MS_LANG="$LANGUAGE" MS_LANG_SET="$LANG_ARG" MS_HTTPS="$HTTPS_MODE" MS_DOMAIN_CLEAR="$DOMAIN_CLEAR" MS_SYSUP="$SYSUP" node <<'EOF'
const fs = require('fs');
const crypto = require('crypto');
const f = 'config.json';
const fresh = !fs.existsSync(f);
const c = fresh ? {} : JSON.parse(fs.readFileSync(f, 'utf8'));
// Standardsprache: beim ersten Mal und mit --lang; je Organisation in der Verwaltung änderbar
if (fresh || process.env.MS_LANG_SET) c.language = process.env.MS_LANG;
c.schoolName = process.env.MS_SCHOOL || c.schoolName || (process.env.MS_LANG === 'de' ? 'Meine Schule' : 'My school');
c.port = Number(process.env.MS_PORT);
c.host = process.env.MS_HOST;
if (process.env.MS_DOMAIN) c.domain = process.env.MS_DOMAIN;
if (process.env.MS_DOMAIN_CLEAR) delete c.domain;
if (['domain', 'free', 'offline'].includes(process.env.MS_HTTPS)) c.httpsSetup = process.env.MS_HTTPS;
if (process.env.MS_HTTPS === 'offline') delete c.domain;
if (process.env.MS_HTTPS === 'off') { delete c.httpsSetup; if (!process.env.MS_DOMAIN && /\.duckdns\.org$/.test(c.domain || '')) delete c.domain; }
if (process.env.MS_SYSUP) c.systemUpdates = process.env.MS_SYSUP === 'on';
c.registrationCode = c.registrationCode || crypto.randomBytes(4).toString('hex').toUpperCase();
c.secret = c.secret || crypto.randomBytes(32).toString('hex');
fs.writeFileSync(f, JSON.stringify(c, null, 2) + '\n', { mode: 0o600 });
EOF
find data -type d -exec chmod 700 {} +
find data -type f -exec chmod 600 {} +
if [ "$MODE" = "local" ]; then ok "config.json (port $PORT, reachable locally only – the web server forwards to it)" "config.json (Port $PORT, nur lokal erreichbar – der Webserver leitet weiter)"
else ok "config.json (port $PORT, directly reachable without a web server)" "config.json (Port $PORT, direkt erreichbar ohne Webserver)"; fi
ok "Default language: $(lang_name "$LANGUAGE")" "Standardsprache: $(lang_name "$LANGUAGE")"
# feste Adresse (publicUrl) von einer früheren Domain mitgenommen? Dann zeigt der KI-Connector ins Leere
PUB_URL="$(cfg publicUrl)"
if [ -n "$PUB_URL" ] && [ -n "$DOMAIN" ] && [[ "$PUB_URL" != *"//$DOMAIN"* ]]; then
  warn "config.json: publicUrl = $PUB_URL does not match $DOMAIN – please change or remove it." "config.json: publicUrl = $PUB_URL passt nicht zu $DOMAIN – bitte anpassen oder entfernen."
fi

# ---------------------------------------------------------------------------- Eigener Webserver
# Vorlagen für nginx, Apache und Caddy mit Domain und Port – bei jedem Lauf neu (der Port kann sich ändern)
if [ -z "$HTTPS_MODE" ] || [ "$HTTPS_MODE" = "off" ]; then
  SN="${DOMAIN:-_}"
  mkdir -p webserver
  cat > webserver/nginx.conf <<EOF
# $(L "QuizE behind nginx – copy to /etc/nginx/sites-available/${DOMAIN:-quize}.conf and enable it." "QuizE hinter nginx – nach /etc/nginx/sites-available/${DOMAIN:-quize}.conf kopieren und aktivieren.")
# $(L "Then set up HTTPS, e.g. with" "HTTPS danach z. B. mit"): certbot --nginx -d ${DOMAIN:-<domain>}
server {
    listen 80;
    listen [::]:80;
    server_name $SN;
    client_max_body_size 50m;
    # Keine IP-Adressen, Sitzungscodes oder URL-Parameter im Zugriffsprotokoll.
    access_log off;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header Connection "";
        proxy_buffering off;        # $(L "pass on the live connection (server-sent events) immediately" "Live-Verbindung (Server-Sent Events) sofort weitergeben")
        proxy_read_timeout 1h;
    }
}
EOF
  cat > webserver/apache.conf <<EOF
# $(L "QuizE behind Apache – modules" "QuizE hinter Apache – Module"): a2enmod proxy proxy_http headers
# $(L "Then set up HTTPS, e.g. with" "HTTPS danach z. B. mit"): certbot --apache -d ${DOMAIN:-<domain>}
<VirtualHost *:80>
    ServerName ${DOMAIN:-quize.example.de}
    # Keine Zugriffe ins allgemeine Apache-Protokoll übernehmen.
    CustomLog /dev/null common
    ProxyPreserveHost On
    ProxyTimeout 3600
    RequestHeader set X-Forwarded-Proto expr=%{REQUEST_SCHEME}
    ProxyPass / http://127.0.0.1:$PORT/ flushpackets=on
    ProxyPassReverse / http://127.0.0.1:$PORT/
    LimitRequestBody 52428800
</VirtualHost>
EOF
  cat > webserver/Caddyfile <<EOF
# $(L "QuizE behind Caddy – gets the HTTPS certificate itself. Caddy set up by another QuizE on this server: copy to $CADDY_MORE/${DOMAIN:-quize}.caddy, otherwise add to /etc/caddy/Caddyfile. Then" "QuizE hinter Caddy – holt das HTTPS-Zertifikat selbst. Hat ein anderes QuizE auf diesem Server Caddy eingerichtet: nach $CADDY_MORE/${DOMAIN:-quize}.caddy kopieren, sonst in /etc/caddy/Caddyfile einfügen. Dann"): systemctl reload caddy
${DOMAIN:-quize.example.de} {
    request_body {
        max_size 50MB
    }
    reverse_proxy 127.0.0.1:$PORT {
        flush_interval -1
    }
}
EOF
  ok "Templates for nginx, Apache and Caddy in webserver/ (with port $PORT)" "Vorlagen für nginx, Apache und Caddy in webserver/ (mit Port $PORT)"

  # root + nginx + Domain, aber noch keine Konfiguration dafür → automatisch einrichten
  if [ "$MODE" = "local" ] && [ -n "$DOMAIN" ] && [ -z "$VH_FILE" ] && command -v nginx >/dev/null 2>&1; then
    if [ -d /etc/nginx/sites-available ] && [ -d /etc/nginx/sites-enabled ]; then
      VH_NEW="/etc/nginx/sites-available/$DOMAIN.conf"; cp webserver/nginx.conf "$VH_NEW"; ln -sf "$VH_NEW" "/etc/nginx/sites-enabled/$DOMAIN.conf"
    else
      VH_NEW="/etc/nginx/conf.d/$DOMAIN.conf"; cp webserver/nginx.conf "$VH_NEW"
    fi
    if nginx -t >/dev/null 2>&1 && { systemctl reload nginx >/dev/null 2>&1 || nginx -s reload >/dev/null 2>&1; }; then
      ok "nginx set up: $VH_NEW (http://$DOMAIN → QuizE)" "nginx eingerichtet: $VH_NEW (http://$DOMAIN → QuizE)"
      command -v certbot >/dev/null 2>&1 && warn "HTTPS still to be set up: certbot --nginx -d $DOMAIN" "HTTPS noch einrichten: certbot --nginx -d $DOMAIN" \
        || warn "HTTPS still to be set up (e.g. with certbot: apt install certbot python3-certbot-nginx; certbot --nginx -d $DOMAIN)" "HTTPS noch einrichten (z. B. mit certbot: apt install certbot python3-certbot-nginx; certbot --nginx -d $DOMAIN)"
    else
      rm -f "$VH_NEW" "/etc/nginx/sites-enabled/$DOMAIN.conf"
      warn "nginx configuration not applied (nginx -t reports errors) – template: webserver/nginx.conf" "nginx-Konfiguration nicht übernommen (nginx -t meldet Fehler) – Vorlage: webserver/nginx.conf"
    fi
  fi
fi

# Webserver zeigt auf den alten Port → anpassen (eigener nginx als root) bzw. sagen, wo es geht
PROXY_HINT=""
if [ -n "$PROXY_FIX" ]; then
  # sites-enabled/… ist meist ein Link → die eigentliche Datei bearbeiten (der Link bleibt erhalten).
  # Sicherung im QuizE-Ordner, nicht neben der Datei: nginx lädt alles in sites-enabled/ bzw. conf.d/
  VH_REAL="$(readlink -f "$VH_FILE" 2>/dev/null || echo "$VH_FILE")"
  VH_BAK="$APP_DIR/webserver/nginx-vorher-$(date +%Y%m%d-%H%M%S).conf"
  if [ -w "$VH_REAL" ] && command -v nginx >/dev/null 2>&1; then
    mkdir -p "$APP_DIR/webserver"; cp "$VH_REAL" "$VH_BAK"
    sed -i -E "s#(proxy_pass[[:space:]]+https?://(127\.0\.0\.1|localhost):)$VH_PORT\b#\1$PORT#g" "$VH_REAL"
    if nginx -t >/dev/null 2>&1 && { systemctl reload nginx >/dev/null 2>&1 || nginx -s reload >/dev/null 2>&1; }; then
      ok "nginx now forwards to port $PORT ($VH_REAL; previous version: $VH_BAK)" "nginx leitet jetzt an Port $PORT weiter ($VH_REAL; vorherige Fassung: $VH_BAK)"
    else
      cp "$VH_BAK" "$VH_REAL"
      PROXY_HINT="$(L "In $VH_FILE, replace port $VH_PORT with $PORT in proxy_pass, then: nginx -t && systemctl reload nginx" "In $VH_FILE bei proxy_pass den Port $VH_PORT durch $PORT ersetzen, dann: nginx -t && systemctl reload nginx")"
    fi
  else
    PROXY_HINT="$(L "In $VH_FILE, replace port $VH_PORT with $PORT in proxy_pass (as root), then: nginx -t && systemctl reload nginx" "In $VH_FILE bei proxy_pass den Port $VH_PORT durch $PORT ersetzen (als root), dann: nginx -t && systemctl reload nginx")"
  fi
fi

# ---------------------------------------------------------------------------- Dienst + Autostart
step "Starting QuizE and setting up autostart" "QuizE starten und Autostart einrichten"
# läuft als Besitzer des Ordners; gehört er root, bekommt QuizE einen eigenen Benutzer ohne Anmeldung
RUN_USER="$(stat -c %U "$APP_DIR")"
as_user() { local u="$1"; shift; if command -v runuser >/dev/null 2>&1; then runuser -u "$u" -- "$@"; else su -s /bin/sh "$u" -c 'exec "$0" "$@"' -- "$@"; fi; }
can_run() { as_user "$1" test -x "$NODE_BIN" 2>/dev/null && as_user "$1" test -x "$APP_DIR" 2>/dev/null; }
# Systemkonto ohne Anmeldung? (ein Mensch, der zufällig „quize“ heißt, bleibt außen vor)
is_service_user() { getent passwd "$1" | grep -qE '(nologin|/false)$'; }
SVC_USER="quize"
if id "$SVC_USER" >/dev/null 2>&1 && ! is_service_user "$SVC_USER"; then SVC_USER="quize-dienst"; fi
WHY_ROOT=""
if [ "$RUN_USER" = "root" ] || [ "$RUN_USER" = "UNKNOWN" ] || [ "$(id -u "$RUN_USER")" = 0 ]; then
  RUN_USER="root"
  case "$APP_DIR" in
    # Sammelordner nie an einen anderen Benutzer übergeben
    /|/root|/home|/opt|/srv|/mnt|/media|/tmp|/var|/var/www|/var/www/html|/usr|/usr/*|/etc|/etc/*)
      WHY_ROOT="$(L "QuizE is located directly in $APP_DIR. A folder of its own is better, e.g. /opt/quize" "QuizE liegt direkt in $APP_DIR. Besser ein eigener Ordner, z. B. /opt/quize")" ;;
    *)
      if ! id "$SVC_USER" >/dev/null 2>&1; then
        useradd --system --user-group --no-create-home --home-dir /nonexistent --shell "$(command -v nologin || echo /bin/false)" "$SVC_USER" >/dev/null 2>&1 \
          && ok "Created the user $SVC_USER (for QuizE only, no login)" "Benutzer $SVC_USER angelegt (nur für QuizE, ohne Anmeldung)" || true
      fi
      if ! is_service_user "$SVC_USER"; then WHY_ROOT="$(L "the user $SVC_USER could not be created" "Benutzer $SVC_USER konnte nicht angelegt werden")"
      elif ! as_user "$SVC_USER" test -x "$(dirname "$APP_DIR")" 2>/dev/null; then
        WHY_ROOT="$(L "$SVC_USER cannot access $APP_DIR. A folder such as /opt/quize is better" "$SVC_USER kommt nicht an $APP_DIR. Besser ein Ordner wie /opt/quize")"
      else
        RUN_USER="$SVC_USER"
      fi ;;
  esac
fi
if [ -n "$WHY_ROOT" ] || [ "$(id -u "$RUN_USER")" = 0 ]; then
  fail "No unprivileged account: $WHY_ROOT" "Kein unprivilegiertes Konto verfügbar: $WHY_ROOT"
fi
# ganzer Ordner, damit auch das Update im Browser die Dateien austauschen kann (das Archiv entpackt meist root)
if [ "$RUN_USER" != "root" ]; then chown -R "$RUN_USER": "$APP_DIR"; fi
# Node.js z. B. unter /root/.nvm: für andere Benutzer gesperrt → eigenes Node für QuizE holen
if [ "$RUN_USER" != "root" ] && ! can_run "$RUN_USER"; then
  if fetch_node; then
    OWN_NODE=1; NODE_BIN="$APP_DIR/.node/bin/node"; export PATH="$APP_DIR/.node/bin:$PATH"; hash -r
    ok "Node.js $(node -v) (separate copy for QuizE, in .node/)" "Node.js $(node -v) (eigenes für QuizE, in .node/)"
  fi
  can_run "$RUN_USER" || fail "$RUN_USER cannot run $NODE_BIN" "$RUN_USER darf $NODE_BIN nicht ausführen"
fi
setup_ai_directory
if [ ! -e "$AI_DIR/initialized" ] && [ ! -e "$AI_DIR/master" ] && [ ! -e "$AI_DIR/pin" ] && [ -z "$(find data -name secrets.db -print -quit)" ]; then
  "$AI_DIR/rotate" --disconnect-all >/dev/null
  ok "AI master key created in $AI_DIR. Keep it separate from application backups." "KI-Hauptschlüssel in $AI_DIR erstellt. Getrennt von App-Sicherungen aufbewahren."
elif [ -f "$AI_DIR/master" ] && [ -f "$AI_DIR/pin" ] && [ "$(sha256sum "$AI_DIR/master" | cut -d' ' -f1)" = "$(cut -d' ' -f2 "$AI_DIR/pin")" ]; then
  ok "AI master key retained: $AI_DIR" "KI-Hauptschlüssel beibehalten: $AI_DIR"
else
  warn "AI credentials locked. To disconnect all and regenerate: sudo $AI_DIR/rotate --disconnect-all" "KI-Zugänge gesperrt. Alle trennen und Ersatz erzeugen: sudo $AI_DIR/rotate --disconnect-all"
fi
cat > "/etc/systemd/system/$NAME.service" <<EOF
[Unit]
Description=QuizE ($SITE)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
SupplementaryGroups=$AI_GROUP
Environment=QUIZE_AI_KEY_DIR=$AI_DIR
WorkingDirectory=$APP_DIR
UMask=0077
PrivateTmp=true
LimitCORE=0
CapabilityBoundingSet=
ExecStart=$NODE_BIN $APP_DIR/server.js
Environment=NODE_ENV=production
NoNewPrivileges=true
Restart=always
RestartSec=2
KillSignal=SIGINT
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
EOF
# Mit --https ändert sich die Domain und damit der Dienstname – den bisherigen Dienst dieses Ordners ablösen
if [ -n "$HTTPS_MODE" ] || [ "$FULL" -eq 1 ]; then
  for u in /etc/systemd/system/quize-*.service; do
    [ -f "$u" ] && [ "$u" != "/etc/systemd/system/$NAME.service" ] && grep -qxF "WorkingDirectory=$APP_DIR" "$u" || continue
    systemctl disable --now "$(basename "$u")" >/dev/null 2>&1 || true
    rm -f "$u"
  done
fi
systemctl daemon-reload
systemctl enable "$NAME" >/dev/null 2>&1 || warn "systemctl enable $NAME failed" "systemctl enable $NAME fehlgeschlagen"
systemctl restart "$NAME"
STARTED=1
if [ -n "$PM2_FROM" ]; then
  pm2_all delete >/dev/null
  ok "Removed the previous PM2 process (user: ${PM2_FROM% }) – QuizE is now a system service" "Bisherigen PM2-Prozess entfernt (Benutzer: ${PM2_FROM% }) – QuizE ist jetzt ein Systemdienst"
fi
ok "Started: service $NAME (runs as $RUN_USER)" "Gestartet: Dienst $NAME (läuft als $RUN_USER)"
if [ "$(systemctl is-enabled "$NAME" 2>/dev/null || true)" = "enabled" ]; then
  ok "Autostart after a server reboot: active (systemd)" "Autostart nach Server-Neustart: aktiv (systemd)"
else
  warn "Autostart after a server reboot could not be enabled: systemctl enable $NAME" "Autostart nach Server-Neustart konnte nicht aktiviert werden: systemctl enable $NAME"
fi
SU="${SUDO_USER:+sudo }"   # auf Servern mit root-Anmeldung gibt es sudo nicht immer
LOGS="${SU}journalctl -u $NAME -f"; RESTART="${SU}systemctl restart $NAME"
ADMIN="node admin.js help"
[ "$OWN_NODE" -eq 1 ] && ADMIN=".node/bin/node admin.js help"
# Als root nicht direkt starten: Die Dateien gehören dem Benutzer, unter dem QuizE läuft
if [ "$RUN_USER" != "root" ]; then ADMIN="${SU}runuser -u $RUN_USER -- $ADMIN"; fi

# Firewall (ufw) im direkten Modus: Port öffnen
if [ "$MODE" = "public" ] && command -v ufw >/dev/null 2>&1; then
  if ufw status 2>/dev/null | grep -q "Status: active"; then
    ufw allow "$PORT/tcp" >/dev/null 2>&1 && ok "Firewall (ufw): port $PORT opened" "Firewall (ufw): Port $PORT geöffnet"
  fi
fi

# ---------------------------------------------------------------------------- Prüfen
step "Checking that QuizE is reachable" "Erreichbarkeit prüfen"
check() { node -e 'fetch(process.argv[1], { signal: AbortSignal.timeout(4000) }).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))' "$1"; }
up=0
for _ in $(seq 1 30); do
  if check "http://127.0.0.1:$PORT/api/info"; then up=1; break; fi
  sleep 0.5
done
if [ "$up" -ne 1 ]; then
  journalctl -u "$NAME" -n 25 --no-pager 2>/dev/null || true
  fail "The app does not respond on port $PORT (see the log above)." "Die App antwortet nicht auf Port $PORT (Protokoll siehe oben)."
fi
ok "App is running on $HOST:$PORT" "App läuft auf $HOST:$PORT"

# ---------------------------------------------------------------------------- HTTPS einrichten (Caddy)
if [ "$HTTPS_MODE" = "off" ]; then
  rm -f "$CERT_JOB"
  if caddy_is_ours; then
    systemctl disable --now caddy >/dev/null 2>&1 || true
    rm -f "$CADDY_ENV" "$CADDYFILE"
    systemctl daemon-reload
    ok "HTTPS setup removed, Caddy stopped" "HTTPS-Einrichtung entfernt, Caddy beendet"
  fi
elif [ -n "$HTTPS_MODE" ]; then
  step "Setting up HTTPS" "HTTPS einrichten"
  LAN_IP="$(lan_ip)"
  [ -n "$LAN_IP" ] || fail "No network address found. Please connect the server to the network." "Keine Netzwerkadresse gefunden. Bitte den Server mit dem Netz verbinden."
  if ! command -v caddy >/dev/null 2>&1; then
    say "  Installing Caddy …" "  Caddy wird installiert …"
    export DEBIAN_FRONTEND=noninteractive
    # Paketquelle von Caddy selbst: Die Fassungen von Debian und Ubuntu sind Jahre alt. Updates kommen dann mit „apt upgrade“
    if apt-get update -qq && apt-get install -y -qq gnupg ca-certificates >/dev/null 2>&1 \
      && get https://dl.cloudsmith.io/public/caddy/stable/gpg.key /tmp/quize-caddy.key && get https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt /tmp/quize-caddy.list \
      && gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg /tmp/quize-caddy.key 2>/dev/null; then
      install -m 644 /tmp/quize-caddy.list /etc/apt/sources.list.d/caddy-stable.list
      chmod 644 /usr/share/keyrings/caddy-stable-archive-keyring.gpg
      apt-get update -qq || rm -f /etc/apt/sources.list.d/caddy-stable.list
    fi
    rm -f /tmp/quize-caddy.key /tmp/quize-caddy.list
    { apt-get update -qq && apt-get install -y -qq caddy >/dev/null; } \
      || fail "Caddy could not be installed (internet is needed once for the setup)." "Caddy konnte nicht installiert werden (für die Einrichtung ist einmal Internet nötig)."
  fi
  mkdir -p "$(dirname "$CADDYFILE")"
  [ -f "$CADDYFILE" ] && ! caddy_is_ours && cp "$CADDYFILE" "$CADDYFILE.vor-quize"
  if [ "$HTTPS_MODE" = "domain" ]; then
    rm -f "$CERT_JOB" "$CADDY_ENV"
    cat > "$CADDYFILE" <<EOF
$CADDY_MARK
$DOMAIN {
    request_body {
        max_size 50MB
    }
    reverse_proxy 127.0.0.1:$PORT {
        flush_interval -1
    }
}
EOF
  elif [ "$HTTPS_MODE" = "free" ]; then
    rm -f "$CERT_JOB"
    if ! caddy list-modules 2>/dev/null | grep -q '^dns\.providers\.duckdns'; then
      caddy add-package github.com/caddy-dns/duckdns >/dev/null \
        || fail "The DuckDNS module for Caddy could not be loaded." "Das DuckDNS-Modul für Caddy konnte nicht geladen werden."
      # sonst ersetzt ein Systemupdate das Programm wieder ohne Modul
      command -v apt-mark >/dev/null 2>&1 && apt-mark hold caddy >/dev/null 2>&1 || true
      warn "Caddy is now excluded from normal system updates. The automatic system updates renew it once a week; by hand: caddy upgrade" "Caddy ist jetzt von normalen Systemupdates ausgenommen. Die automatischen Systemupdates erneuern es einmal pro Woche, von Hand: caddy upgrade"
    fi
    # Token nur für root lesbar, nicht im Caddyfile und nicht in der Befehlszeile
    mkdir -p "$(dirname "$CADDY_ENV")"
    ( umask 077; printf '[Service]\nEnvironment=DUCKDNS_TOKEN=%s\n' "$DUCK_TOKEN" > "$CADDY_ENV" )
    chmod 600 "$CADDY_ENV"
    # Name auf die interne Adresse zeigen lassen (prüft zugleich den Token)
    if duck_update "$DOMAIN" "$DUCK_TOKEN" "$LAN_IP"; then
      ok "$DOMAIN points to $LAN_IP" "$DOMAIN zeigt auf $LAN_IP"
    else
      warn "DuckDNS did not accept the update – check name and token, or enter $LAN_IP on duckdns.org yourself." "DuckDNS hat die Änderung nicht angenommen – Name und Token prüfen oder $LAN_IP selbst auf duckdns.org eintragen."
    fi
    cat > "$CADDYFILE" <<EOF
$CADDY_MARK
$DOMAIN {
    tls {
        dns duckdns {env.DUCKDNS_TOKEN}
    }
    reverse_proxy 127.0.0.1:$PORT {
        flush_interval -1
    }
}
EOF
  else
    command -v openssl >/dev/null 2>&1 || fail "openssl is missing (apt install openssl)." "openssl fehlt (apt install openssl)."
    LAN_NAME="$(hostname).local"
    rm -f "$CADDY_ENV"
    # Erzeugt das Zertifikat, wenn es fehlt, älter als gut zwei Jahre ist oder Adresse/Name nicht mehr passen.
    # Höchstens 825 Tage gültig (Grenze der Apple-Geräte); jedes neue Zertifikat löst die Warnung erneut aus.
    cat > "$CERT_JOB" <<EOF
#!/bin/sh
# QuizE: selbst-signiertes Zertifikat (von install.sh --https offline)
WANT="DNS:$LAN_NAME, IP Address:$LAN_IP"
if [ -f $CRT ] && [ -z "\$(find $CRT -mtime +764)" ] && openssl x509 -in $CRT -noout -text | grep -qF "\$WANT"; then exit 0; fi
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 825 -keyout $KEY -out $CRT \\
  -subj "/CN=$LAN_NAME" -addext "subjectAltName=DNS:$LAN_NAME,IP:$LAN_IP" -addext "extendedKeyUsage=serverAuth" 2>/dev/null || exit 1
chown root:caddy $CRT $KEY
chmod 644 $CRT
chmod 640 $KEY
# Neustart, weil ein bloßes Neuladen geänderte Zertifikatsdateien nicht sicher übernimmt
systemctl try-restart caddy
EOF
    chmod 755 "$CERT_JOB"
    "$CERT_JOB" || fail "The certificate could not be created." "Das Zertifikat konnte nicht erzeugt werden."
    cat > "$CADDYFILE" <<EOF
$CADDY_MARK
https://$LAN_IP, https://$LAN_NAME {
    tls $CRT $KEY
    reverse_proxy 127.0.0.1:$PORT {
        flush_interval -1
    }
}
EOF
    command -v crontab >/dev/null 2>&1 || warn "cron is missing: the certificate is not renewed by itself (apt install cron)." "cron fehlt: Das Zertifikat erneuert sich nicht von selbst (apt install cron)."
  fi
  mkdir -p "$CADDY_MORE"
  printf '\n# weitere Seiten auf diesem Server\nimport %s/*.caddy\n' "$CADDY_MORE" >> "$CADDYFILE"
  systemctl daemon-reload
  systemctl enable caddy >/dev/null 2>&1 || true
  systemctl restart caddy || fail "Caddy does not start: journalctl -u caddy -e" "Caddy startet nicht: journalctl -u caddy -e"
  ok "Caddy set up ($CADDYFILE)" "Caddy eingerichtet ($CADDYFILE)"
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
    ufw allow 80/tcp >/dev/null 2>&1; ufw allow 443/tcp >/dev/null 2>&1
    ok "Firewall (ufw): ports 80 and 443 opened" "Firewall (ufw): Ports 80 und 443 geöffnet"
  fi
fi

# Adresse, unter der Schüler und Lehrkräfte QuizE öffnen
SERVER_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
HTTPS_OK=0
if [ "$HTTPS_MODE" = "offline" ]; then
  BASE="https://${SERVER_IP:-<server-ip>}"
  warn "Self-signed certificate: every device shows a warning once; the QuizE app does not connect – use the browser." "Selbst-signiertes Zertifikat: Jedes Gerät zeigt eine Warnung; die QuizE-App verbindet sich damit nicht – Browser verwenden."
  warn "Give the server a fixed address in the router. If it changes, run install.sh again." "Dem Server im Router eine feste Adresse geben. Ändert sie sich, install.sh erneut ausführen."
elif [ "$HTTPS_MODE" = "domain" ]; then
  BASE="https://$DOMAIN"
  say "  Waiting for the certificate …" "  Warten auf das Zertifikat …"
  for _ in $(seq 1 18); do check "$BASE/api/info" && { HTTPS_OK=1; break; }; sleep 5; done
  if [ "$HTTPS_OK" -eq 1 ]; then ok "$BASE is reachable" "$BASE ist erreichbar"
  else warn "$BASE is not reachable yet. Check: does the DNS entry of $DOMAIN point to this server, and are ports 80 and 443 open (firewall of the provider, port forwarding in the router)? Caddy keeps trying by itself. Cause: journalctl -u caddy -e" "$BASE noch nicht erreichbar. Prüfen: Zeigt der DNS-Eintrag von $DOMAIN auf diesen Server, und sind Port 80 und 443 offen (Firewall des Anbieters, Portfreigabe im Router)? Caddy versucht es von selbst weiter. Ursache: journalctl -u caddy -e"; fi
elif [ "$HTTPS_MODE" = "free" ]; then
  BASE="https://$DOMAIN"
  say "  Waiting for the certificate …" "  Warten auf das Zertifikat …"
  for _ in $(seq 1 24); do check "$BASE/api/info" && { HTTPS_OK=1; break; }; sleep 5; done
  if [ "$HTTPS_OK" -eq 1 ]; then ok "$BASE is reachable" "$BASE ist erreichbar"
  else warn "$BASE is not reachable yet. Causes: journalctl -u caddy -e; many routers block names that point to internal addresses (FRITZ!Box: DNS rebind protection → add an exception)." "$BASE noch nicht erreichbar. Ursache: journalctl -u caddy -e; viele Router blockieren Namen, die auf interne Adressen zeigen (FRITZ!Box: DNS-Rebind-Schutz → Ausnahme eintragen)."; fi
  warn "Give the server a fixed address in the router. It needs internet now and then to renew the certificate." "Dem Server im Router eine feste Adresse geben. Zum Erneuern des Zertifikats braucht er ab und zu Internet."
elif [ "$MODE" = "public" ]; then
  BASE="http://${DOMAIN:-${SERVER_IP:-<server-ip>}}:$PORT"
elif [ -n "$DOMAIN" ]; then
  BASE="https://$DOMAIN"
  if [ -z "$PROXY_HINT" ] && check "https://$DOMAIN/api/info"; then
    HTTPS_OK=1; ok "https://$DOMAIN is reachable" "https://$DOMAIN ist erreichbar"
  elif [ -z "$PROXY_HINT" ] && check "http://$DOMAIN/api/info"; then
    BASE="http://$DOMAIN"; warn "http://$DOMAIN works, HTTPS does not yet – set up a certificate (e.g. certbot)." "http://$DOMAIN funktioniert, HTTPS noch nicht – Zertifikat einrichten (z. B. mit certbot)."
  elif [ -z "$PROXY_HINT" ]; then
    warn "https://$DOMAIN is not reachable yet – check the DNS entry, web server and certificate." "https://$DOMAIN noch nicht erreichbar – DNS-Eintrag, Webserver und Zertifikat prüfen."
    if [ "$CAN_CADDY" -eq 1 ]; then say "    No web server is set up here yet. Let QuizE do it: sudo bash install.sh --https domain" "    Hier ist noch kein Webserver eingerichtet. QuizE übernimmt das mit: sudo bash install.sh --https domain"
    elif caddy_is_quize; then say "    Caddy already serves another QuizE: cp webserver/Caddyfile $CADDY_MORE/$DOMAIN.caddy && systemctl reload caddy" "    Caddy bedient schon ein anderes QuizE: cp webserver/Caddyfile $CADDY_MORE/$DOMAIN.caddy && systemctl reload caddy"; fi
  fi
else
  BASE="http://127.0.0.1:$PORT"
  warn "Local only. Set up an HTTPS proxy for network access." "Nur lokal erreichbar. Für Netzwerkzugriff einen HTTPS-Proxy einrichten."
fi

# 3D-Abenteuer: lädt JavaScript-Module (world/, vendor/three/) – der Webserver muss sie von der App holen und als
# JavaScript ausliefern, sonst bleibt die 3D-Ansicht leer (Browser lehnen Module mit falschem Typ ab)
# bad_js <Basis-URL> <Pfad …>: gibt die Pfade aus, die nicht als JavaScript ankommen (leer = alles gut)
bad_js() {
  node -e '
    const [base, ...files] = process.argv.slice(1);
    Promise.all(files.map((p) => fetch(base + p, { signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok && /javascript/.test(r.headers.get("content-type") || "") ? "" : p + " (" + r.status + ", " + (r.headers.get("content-type") || "-") + ")"))
      .catch(() => p + " (no response)")))
      .then((bad) => console.log(bad.filter(Boolean).join(", ")));' "$@"
}
JS3D="$(bad_js "http://127.0.0.1:$PORT" /world/world.js /world/ceremony.js /vendor/three/three.module.min.js)"
if [ -n "$JS3D" ]; then
  fail "3D files are missing in the app: $JS3D – please upload the complete public/ folder." "3D-Dateien fehlen in der App: $JS3D – bitte den Ordner public/ vollständig hochladen."
fi
ok "3D adventure: files complete" "3D-Abenteuer: Dateien vollständig"
if [ "$HTTPS_OK" -eq 1 ]; then
  JS3D="$(bad_js "https://$DOMAIN" /world/world.js /vendor/three/three.module.min.js)"
  if [ -z "$JS3D" ]; then
    ok "3D adventure available at https://$DOMAIN" "3D-Abenteuer über https://$DOMAIN abrufbar"
  else
    warn "3D adventure: the web server does not deliver the modules correctly: $JS3D" "3D-Abenteuer: der Webserver liefert die Module nicht richtig aus: $JS3D"
    say "  In the web server configuration: if there is a separate block for file extensions" "  In der Webserver-Konfiguration: Gibt es einen eigenen Block für Dateiendungen"
    say "  (location ~* ^.+\\.(css|js|…)\$), it must forward to the app like “location /” (proxy_pass)." "  (location ~* ^.+\\.(css|js|…)\$), muss er wie „location /“ an die App weiterleiten (proxy_pass)."
  fi
fi

# ---------------------------------------------------------------------------- KI-Connector (Claude, ChatGPT, Gemini)
step "AI connector (Claude, ChatGPT, Gemini)" "KI-Connector (Claude, ChatGPT, Gemini)"
if [ "$HTTPS_MODE" = "free" ] || [ "$HTTPS_MODE" = "offline" ]; then
  warn "Not available: AI services cannot reach a server that is only in your network." "Nicht verfügbar: KI-Dienste erreichen einen Server nur im eigenen Netz nicht."
elif [ "$MODE" = "public" ] || [ -z "$DOMAIN" ]; then
  warn "The AI connector needs a domain with HTTPS – set it up with: sudo bash install.sh --https domain --domain quize.my-school.org" "Der KI-Connector braucht eine Domain mit HTTPS – einrichten mit: sudo bash install.sh --https domain --domain quize.meine-schule.de"
else
  WK_HINT="$(L "  The web server must also forward /.well-known/… to QuizE (as in the templates in webserver/)." "  Der Webserver muss auch /.well-known/… an QuizE weiterleiten (wie in den Vorlagen in webserver/).")"
  WK="$(node -e 'fetch(process.argv[1], { signal: AbortSignal.timeout(5000) }).then(async (r) => { const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} console.log(r.headers.get("x-quize") ? "app" : "none"); }).catch(() => console.log("offline"))' "https://$DOMAIN/.well-known/oauth-authorization-server")"
  case "$WK" in
    app) ok "AI connector ready for Claude, ChatGPT and Gemini: https://$DOMAIN/mcp" "KI-Connector bereit für Claude, ChatGPT und Gemini: https://$DOMAIN/mcp" ;;
    offline) warn "The connector can only be checked once https://$DOMAIN is reachable (then run install.sh again)." "Connector-Prüfung erst möglich, wenn https://$DOMAIN erreichbar ist (danach install.sh erneut ausführen)." ;;
    *) warn "For the AI connector, /.well-known must be forwarded to the app:" "Für den KI-Connector muss /.well-known an die App weitergeleitet werden:"; echo "$WK_HINT" ;;
  esac
fi

# ---------------------------------------------------------------------------- Automatische Systemupdates
# unattended-upgrades spielt jede Nacht alle Paketupdates der laufenden Systemversion und von Caddy ein, nicht nur die für Sicherheit.
# Der Wechsel auf die nächste Version (z. B. Debian 13 → 14) bleibt Handarbeit. Andere fremde Paketquellen sind nicht dabei.
APT_AUTO=/etc/apt/apt.conf.d/52quize-updates   # nach 20auto-upgrades und 50unattended-upgrades, gilt also zuletzt
APT_TIMER=/etc/systemd/system/apt-daily-upgrade.timer.d/quize.conf
CADDY_UP=/etc/systemd/system/caddy-upgrade     # .service und .timer
caddy_up_off() {
  [ -f "$CADDY_UP.timer" ] || return 0
  systemctl disable --now caddy-upgrade.timer >/dev/null 2>&1 || true
  rm -f "$CADDY_UP.timer" "$CADDY_UP.service"
}
sysup_on() {
  local first=0
  case "$(. /etc/os-release 2>/dev/null; printf '%s' "${ID:-}")" in debian|ubuntu|raspbian) ;; *) return 1 ;; esac
  if ! command -v unattended-upgrade >/dev/null 2>&1; then
    apt-get update -qq >/dev/null 2>&1 || true
    DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=300 install -y -qq unattended-upgrades </dev/null >/dev/null 2>&1 || return 1
  fi
  [ -f "$APT_AUTO" ] || first=1
  # Quellen einzeln nennen: Mit origin=* kämen auch Backports herein
  cat > "$APT_AUTO" <<'EOF' || return 1
// QuizE: automatische Systemupdates (von install.sh, wird bei jedem Lauf neu geschrieben)
// Abschalten: sudo bash install.sh --system-updates off
APT::Periodic::Enable "1";
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Download-Upgradeable-Packages "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
Unattended-Upgrade::Origins-Pattern {
  "origin=Debian,codename=${distro_codename}";
  "origin=Debian,codename=${distro_codename}-updates";
  "origin=Debian,codename=${distro_codename}-security";
  "origin=Raspbian,codename=${distro_codename}";
  "origin=Raspberry Pi Foundation,codename=${distro_codename}";
  "origin=Ubuntu,archive=${distro_codename}";
  "origin=Ubuntu,archive=${distro_codename}-security";
  "origin=Ubuntu,archive=${distro_codename}-updates";
  "origin=UbuntuESMApps,archive=${distro_codename}-apps-security";
  "origin=UbuntuESM,archive=${distro_codename}-infra-security";
  "origin=cloudsmith/caddy/stable";
};
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-New-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
// Geänderte Einstellungsdateien behalten (z. B. das Caddyfile), sonst bliebe das Paket ohne Update liegen
Dpkg::Options { "--force-confdef"; "--force-confold"; };
EOF
  chmod 644 "$APT_AUTO" || return 1
  # Nachts statt morgens, damit der Neustart um 4:30 Uhr in derselben Nacht liegt. War der Rechner aus, wird es nach dem Start nachgeholt
  mkdir -p "$(dirname "$APT_TIMER")" || return 1
  printf '# QuizE\n[Timer]\nOnCalendar=\nOnCalendar=*-*-* 03:00\nRandomizedDelaySec=30m\n' > "$APT_TIMER" || return 1
  # Caddy mit DuckDNS-Modul ist von apt ausgenommen (apt-mark hold) und braucht deshalb einen eigenen Weg
  if apt-mark showhold 2>/dev/null | grep -x caddy >/dev/null; then
    cat > "$CADDY_UP.service" <<'EOF' || return 1
[Unit]
Description=Update Caddy including its modules (QuizE)
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
Environment=HOME=/root
ExecStart=/bin/sh -c 'old="$$(caddy version)"; caddy upgrade || exit 1; [ "$$old" = "$$(caddy version)" ] || systemctl try-restart caddy'
EOF
    printf '[Unit]\nDescription=Weekly update of Caddy (QuizE)\n\n[Timer]\nOnCalendar=Sun *-*-* 03:45\nRandomizedDelaySec=15m\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n' > "$CADDY_UP.timer" || return 1
  else
    caddy_up_off
  fi
  if [ "$first" -eq 1 ]; then
    say "  Installing the latest system updates (this can take several minutes) …" "  Aktuelle Systemupdates werden eingespielt (das kann einige Minuten dauern) …"
    { apt-get update -qq && unattended-upgrade; } </dev/null >/dev/null 2>&1 \
      || warn "Not all updates could be installed now; the server tries again every night. Log: /var/log/unattended-upgrades/" "Jetzt ließen sich nicht alle Updates einspielen, der Server versucht es jede Nacht erneut. Protokoll: /var/log/unattended-upgrades/"
  fi
  systemctl daemon-reload || return 1
  if [ -f "$CADDY_UP.timer" ]; then systemctl enable --now caddy-upgrade.timer >/dev/null 2>&1 || return 1; fi
  systemctl enable apt-daily.timer apt-daily-upgrade.timer >/dev/null 2>&1 && systemctl restart apt-daily.timer apt-daily-upgrade.timer >/dev/null 2>&1
}
sysup_off() {
  caddy_up_off
  rm -f "$APT_AUTO" "$APT_TIMER"
  systemctl daemon-reload
  systemctl try-restart apt-daily-upgrade.timer >/dev/null 2>&1 || true
}
# Node.js in .node/ kennt apt nicht: eigener Timer je Installation. Geladen wird als Benutzer von QuizE, nur der Neustart läuft als root.
# Das Skript liegt außerhalb des QuizE-Ordners, damit root nichts ausführt, was dieser Benutzer ändern kann.
NODE_UP_SH=/usr/local/lib/quize/node-update.sh
NODE_UP="quize-node-$(printf '%s' "$APP_DIR" | cksum | cut -d' ' -f1)"   # hängt nur am Ordner, nicht an der Domain
NODE_UNIT="/etc/systemd/system/$NODE_UP"
# 2:30 Uhr liegt vor den Systemupdates und dem möglichen Neustart
node_up_on() {
  mkdir -p "$(dirname "$NODE_UP_SH")" || return 1
  cat > "$NODE_UP_SH" <<'EOF' || return 1
#!/bin/bash
# QuizE: Node.js in .node/ innerhalb seiner Reihe aktualisieren (von install.sh, wird bei jedem Lauf neu geschrieben)
#   update  neueste Fassung laden, prüfen, austauschen     check  antwortet QuizE damit? Sonst zurück zur alten
set -u
MODE="$1"; APP="$2"; SERVICE="$3"; RUN="$4"
TMP="$APP/.node-update"; OLD="$TMP/alt"
cd "$APP" || exit 1
get() { if command -v curl >/dev/null 2>&1; then curl -fsSL --connect-timeout 10 --max-time 300 -o "$2" "$1"; else wget -q --timeout=30 --tries=2 -O "$2" "$1"; fi; }
if [ "$MODE" = check ]; then
  [ -e "$RUN/changed" ] || exit 0
  for _ in $(seq 1 30); do
    if .node/bin/node -e 'fetch("http://127.0.0.1:" + JSON.parse(require("fs").readFileSync("config.json", "utf8")).port + "/api/info", { signal: AbortSignal.timeout(4000) }).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))'; then
      rm -rf "$TMP"; echo "QuizE läuft mit Node.js $(.node/bin/node -v)"; exit 0
    fi
    sleep 1
  done
  BAD="$(.node/bin/node -v 2>/dev/null || cat "$TMP/neu")"
  mv .node "$TMP/defekt" && mv "$OLD" .node || exit 1
  printf '%s\n' "$BAD" > .node/.defekt   # diese Fassung nicht jede Nacht erneut versuchen
  touch "$RUN/back"; rm -rf "$TMP"
  echo "QuizE antwortet mit Node.js $BAD nicht, zurück zu $(.node/bin/node -v)"
  exit 0
fi
# Abbruch mitten im Austausch (z. B. Stromausfall)?
if [ ! -x .node/bin/node ] && [ -x "$OLD/bin/node" ]; then rm -rf .node; mv "$OLD" .node; fi
HAVE="$(.node/bin/node -v)" || exit 1
MAJOR="${HAVE#v}"; MAJOR="${MAJOR%%.*}"
case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64|arm64) ARCH=arm64 ;; *) exit 1 ;; esac
BASE="https://nodejs.org/dist/latest-v$MAJOR.x"
rm -rf "$TMP"; mkdir -p "$TMP/node" || exit 1
fail() { echo "$1"; rm -rf "$TMP"; exit 1; }
get "$BASE/SHASUMS256.txt" "$TMP/summen" || fail "nodejs.org nicht erreichbar"
FILE="$(grep -oE "node-v[0-9.]+-linux-$ARCH\.tar\.gz" "$TMP/summen" | head -n1)"
VER="$(printf '%s' "$FILE" | grep -oE 'v[0-9]+\.[0-9]+\.[0-9]+' | head -n1)"
[ -n "$VER" ] || fail "Keine Fassung für $ARCH gefunden"
if [ "$VER" = "$HAVE" ] || [ "$VER" = "$(cat .node/.defekt 2>/dev/null)" ]; then rm -rf "$TMP"; exit 0; fi
get "$BASE/$FILE" "$TMP/$FILE" || fail "Laden von $VER fehlgeschlagen"
(cd "$TMP" && grep " $FILE\$" summen | sha256sum -c - >/dev/null 2>&1) || fail "Prüfsumme von $VER stimmt nicht"
tar xzf "$TMP/$FILE" -C "$TMP/node" --strip-components=1 --no-same-owner || fail "Entpacken von $VER fehlgeschlagen"
"$TMP/node/bin/node" -e 0 || fail "Node.js $VER läuft hier nicht"
echo "$VER" > "$TMP/neu"
mv .node "$OLD" || fail "Austausch fehlgeschlagen"
mv "$TMP/node" .node || { mv "$OLD" .node; fail "Austausch fehlgeschlagen"; }
echo "Node.js $HAVE → $VER"
# Neu starten und prüfen nur, wenn QuizE gerade läuft; sonst gilt es beim nächsten Start
if systemctl is-active --quiet "$SERVICE"; then touch "$RUN/changed"; else rm -rf "$TMP"; fi
EOF
  chmod 755 "$(dirname "$NODE_UP_SH")" "$NODE_UP_SH" || return 1
  if [ "$RUN_USER" != "root" ]; then chown -R "$RUN_USER": "$APP_DIR/.node" || return 1; fi
  cat > "$NODE_UNIT.service" <<EOF || return 1
[Unit]
Description=Update Node.js for QuizE ($APP_DIR)
ConditionPathIsDirectory=$APP_DIR
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$RUN_USER
RuntimeDirectory=$NODE_UP
NoNewPrivileges=true
TimeoutStartSec=20min
ExecStart=/bin/bash $NODE_UP_SH update "$APP_DIR" $NAME /run/$NODE_UP
ExecStartPost=+/bin/sh -c '[ ! -e /run/$NODE_UP/changed ] || systemctl restart $NAME || true'
ExecStartPost=/bin/bash $NODE_UP_SH check "$APP_DIR" $NAME /run/$NODE_UP
ExecStartPost=+/bin/sh -c '[ ! -e /run/$NODE_UP/back ] || systemctl restart $NAME'
EOF
  printf '[Unit]\nDescription=Nightly update of Node.js for QuizE\n\n[Timer]\nOnCalendar=*-*-* 02:30\nRandomizedDelaySec=10m\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n' > "$NODE_UNIT.timer" || return 1
  systemctl daemon-reload && systemctl enable --now "$NODE_UP.timer" >/dev/null 2>&1
}
node_up_off() {
  [ -f "$NODE_UNIT.timer" ] || return 0
  systemctl disable --now "$NODE_UP.timer" >/dev/null 2>&1 || true
  rm -f "$NODE_UNIT.timer" "$NODE_UNIT.service"
  systemctl daemon-reload
}
step "Automatic system updates" "Automatische Systemupdates"
if [ "$SYSUP" = "on" ]; then
  if sysup_on; then
    ok "Active: every night from 3:00, with a restart at 4:30 if needed (server time). Switch off: --system-updates off" "Aktiv: jede Nacht ab 3:00 Uhr, bei Bedarf mit Neustart um 4:30 Uhr (Serverzeit). Abschalten: --system-updates off"
    if [ -f /run/reboot-required ]; then warn "The server has to restart to finish the updates. It does so by itself at 4:30, or now with: ${SU}reboot" "Zum Abschluss der Updates muss der Server neu starten. Das geschieht um 4:30 Uhr von selbst oder jetzt mit: ${SU}reboot"; fi
  else
    warn "Could not be set up completely (internet access? Debian, Ubuntu or Raspberry Pi OS?). QuizE runs anyway. Try again: ${SU}bash install.sh" "Ließen sich nicht vollständig einrichten (Internetzugang? Debian, Ubuntu oder Raspberry Pi OS?). QuizE läuft trotzdem. Erneut versuchen: ${SU}bash install.sh"
  fi
  if [ "$OWN_NODE" -eq 0 ]; then node_up_off
  elif node_up_on; then ok "Node.js for QuizE: every night from 2:30, QuizE only restarts if there is a new version" "Node.js für QuizE: jede Nacht ab 2:30 Uhr, QuizE startet nur bei einer neuen Version kurz neu"
  else warn "The nightly update of Node.js could not be set up. Try again: ${SU}bash install.sh" "Die nächtliche Aktualisierung von Node.js ließ sich nicht einrichten. Erneut versuchen: ${SU}bash install.sh"; fi
elif [ "$SYSUP" = "off" ]; then
  node_up_off
  if [ -f "$APT_AUTO" ] || [ -f "$APT_TIMER" ] || [ -f "$CADDY_UP.timer" ]; then sysup_off; fi
  ok "Not managed by QuizE. Switch on: --system-updates on" "Nicht von QuizE verwaltet. Einschalten: --system-updates on"
else
  warn "Not set up by QuizE yet. Switch on, with a restart at night if needed: ${SU}bash install.sh --system-updates on" "Von QuizE noch nicht eingerichtet. Einschalten, bei Bedarf mit Neustart in der Nacht: ${SU}bash install.sh --system-updates on"
fi

CODE="$(cfg registrationCode)"
if [ ! -t 1 ]; then CODE="(config.json)"; fi
SCHOOL_NOW="$(cfg schoolName)"
if [ "$UI" = de ]; then
cat <<EOF

${B}${G}Fertig! QuizE läuft.${N}

  Name:                $SCHOOL_NOW
  Mitmachen:           $BASE
  Anmelden:            $BASE/teacher
  Registrierungscode:  ${B}$CODE${N}   (nur an Personen weitergeben, die ein Konto bekommen sollen)
  Standardsprache:     $(lang_name "$LANGUAGE")   (je Organisation änderbar: Verwaltung → Organisationen → Aussehen)
  Admin:               das erste registrierte Konto (Konto → Verwaltung: Einladen, Konten, E-Mail-Versand)
EOF
else
cat <<EOF

${B}${G}Done! QuizE is running.${N}

  Name:                $SCHOOL_NOW
  Join:                $BASE
  Sign in:             $BASE/teacher
  Registration code:   ${B}$CODE${N}   (only give it to people who should get an account)
  Default language:    $(lang_name "$LANGUAGE")   (can be changed per organisation: Administration → Organisations → Appearance)
  Admin:               the first registered account (account → administration: invitations, accounts, email)
EOF
fi
[ "$MODE" = "local" ] && [ -n "$DOMAIN" ] && [ "$HTTPS_MODE" != "free" ] && say "  AI connector:        https://$DOMAIN/mcp   (Claude, ChatGPT, Gemini – instructions after signing in: Connect AI)" "  KI-Connector:        https://$DOMAIN/mcp   (Claude, ChatGPT, Gemini – Anleitung nach dem Anmelden: KI verbinden)"
if [ -n "$PROXY_HINT" ]; then
  printf '\n  %s%s! %s%s\n    %s\n' "$B" "$Y" "$(L "One more step to make QuizE reachable at $BASE:" "Noch ein Schritt, damit QuizE unter $BASE erreichbar ist:")" "$N" "$PROXY_HINT"
fi
if [ "$UI" = de ]; then
cat <<EOF

  Läuft dauerhaft und startet nach einem Neustart des Servers von selbst.
  Nützlich:
    Protokoll ansehen:     $LOGS
    Neu starten:           $RESTART
    Konten verwalten:      $ADMIN
    Nach einem Update:     ${SU}bash install.sh
    Sprache ändern:        ${SU}bash install.sh --lang en

EOF
else
cat <<EOF

  Runs permanently and starts by itself after a server reboot.
  Useful:
    View the log:          $LOGS
    Restart:               $RESTART
    Manage accounts:       $ADMIN
    After an update:       ${SU}bash install.sh
    Change the language:   ${SU}bash install.sh --lang de

EOF
fi
