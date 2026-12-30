#!/usr/bin/env bash
# Aus dem Installationsordner starten. Verändert weder Firewall noch Dienste.
set -euo pipefail
umask 077
die() { echo "$*" >&2; exit 1; }
case "${1:-}" in
  check)
    [[ $# == 3 && $2 =~ ^quize-[a-zA-Z0-9.-]+$ && $3 =~ ^[a-zA-Z0-9.-]+$ ]] ||
      die "check DIENST DOMAIN"
    errors=0
    inspect() {
      local label=$1
      shift
      if "$@"; then echo "OK  $label"; else echo "OFFEN  $label"; errors=1; fi
    }
    unit=$2
    pid=$(systemctl show "$unit" -p MainPID --value)
    [[ $pid =~ ^[1-9][0-9]*$ ]] || die "Kein laufender Dienst"
    uid=$(awk '/^Uid:/{print $3}' "/proc/$pid/status")
    inspect "Prozess ohne Root-Rechte" test "$uid" -gt 0
    inspect "Arbeitsverzeichnis" test "$(readlink -f "/proc/$pid/cwd")" = "$(pwd -P)"
    inspect "Private Dateimaske" grep -Eq '^Umask:[[:space:]]+0077$' "/proc/$pid/status"
    inspect "Keine neuen Privilegien" grep -Eq '^NoNewPrivs:[[:space:]]+1$' "/proc/$pid/status"
    private_files() {
      [[ -f config.json && -d data ]] || return 1
      local bad
      bad=$(find config.json data \( -type l -o -perm /077 -o ! -uid "$uid" \) -print -quit) || return 1
      [[ -z $bad ]]
    }
    inspect "Dateirechte und Eigentümer von config.json und data" private_files
    listeners=$(ss -H -ltnp | awk -v id="pid=$pid," 'index($0,id){print $4}')
    local_only() {
      [[ -n $listeners ]] && ! grep -Evq '^(127\.0\.0\.1|\[::1\]):[0-9]+$' <<<"$listeners"
    }
    inspect "Nur lokale TCP-Listener (externe Proxys separat absichern)" local_only
    https_ok() {
      local status
      status=$(curl -q -fsS --max-time 12 -o /dev/null -w '%{http_code}' "https://$1/api/info") && [[ $status == 200 ]]
    }
    inspect "HTTPS mit Zertifikatsprüfung und HTTP 200" https_ok "$3"
    timer() {
      systemctl is-enabled --quiet "$1.timer" && systemctl is-active --quiet "$1.timer" &&
        [[ $(systemctl show "$1.service" -p Result --value) == success ]]
    }
    inspect "APT-Updates" timer apt-daily-upgrade
    apt_enabled() {
      local settings
      [[ $(dpkg-query -W -f='${Status}' unattended-upgrades) == "install ok installed" ]] || return 1
      settings=$(apt-config dump) || return 1
      grep -Fxq 'APT::Periodic::Unattended-Upgrade "1";' <<<"$settings" &&
        grep -Fxq 'APT::Periodic::Update-Package-Lists "1";' <<<"$settings" &&
        ! grep -Fxq 'APT::Periodic::Enable "0";' <<<"$settings"
    }
    inspect "Tägliche automatische Paketaktualisierung" apt_enabled
    if [[ -d .node ]]; then
      inspect "Node.js-Updates" timer "quize-node-$(printf '%s' "$(pwd -P)" | cksum | cut -d' ' -f1)"
    fi
    if [[ -f /etc/systemd/system/caddy-upgrade.timer ]]; then inspect "Caddy-Updates" timer caddy-upgrade; fi
    echo "Separat prüfen: Firewall, externe Proxys, Zertifikatserneuerung, Patchstand und Backup-Protokoll."
    exit "$errors" ;;
  backup|restore)
    [[ $# == 3 ]] || die "backup ARCHIV SCHLÜSSELDATEI oder restore ARCHIV SCHLÜSSELDATEI"
    [[ -s $3 && -f $3 && ! -L $3 ]] || die "Schlüsseldatei fehlt"
    key=$(realpath "$3")
    [[ $key != "$(pwd -P)"/* ]] || die "Schlüssel außerhalb des Anwendungsordners aufbewahren"
    rights=$(find "$key" -perm /077 -print -quit)
    [[ -z $rights ]] || die "Schlüsseldatei benötigt private Rechte (600)"
    IFS= read -r secret < "$key" || [[ -n $secret ]]
    (( ${#secret} >= 32 )) || die "Mindestens 32 zufällige Zeichen erforderlich"
    unset secret
    gpg_args=(--no-options --batch --pinentry-mode loopback --passphrase-file "$key" --no-symkey-cache)
    archive=$(realpath -m "$2")
    if [[ $1 == backup ]]; then
      [[ $archive != "$(pwd -P)"/* && ! -e $archive && ! -L $2 ]] || die "Neues Archiv außerhalb des Anwendungsordners wählen"
      [[ -f config.json && -d data ]] || die "Konfiguration oder Daten fehlen"
      special=$(find config.json data ! -type f ! -type d -print -quit)
      [[ -z $special ]] || die "Daten enthalten Links oder Sonderdateien"
      tmp=$(mktemp "$(dirname "$archive")/.quize.XXXXXXXX")
      trap 'rm -f -- "$tmp"' EXIT
      tar -cf - config.json data | gpg "${gpg_args[@]}" --symmetric --output - > "$tmp"
      gpg "${gpg_args[@]}" --decrypt "$tmp" | tar -tf - >/dev/null
      ln -T -- "$tmp" "$archive"
      echo "Sicherung verschlüsselt und lesbar"
    else
      [[ -f $archive ]] || die "Archiv fehlt"
      dest=$(mktemp -d ./quize-restore.XXXXXXXX)
      trap 'rm -rf -- "$dest"' EXIT
      gpg "${gpg_args[@]}" --decrypt "$archive" > "$dest/backup.tar"
      tar --no-same-owner --no-same-permissions -xf "$dest/backup.tar" -C "$dest" config.json data
      rm -- "$dest/backup.tar"
      [[ -f $dest/config.json && -d $dest/data ]] || die "Unvollständige Sicherung"
      trap - EXIT
      echo "$dest"
    fi ;;
  *) die "Aufruf: bash operations.sh check DIENST DOMAIN | backup ARCHIV SCHLÜSSELDATEI | restore ARCHIV SCHLÜSSELDATEI" ;;
esac
