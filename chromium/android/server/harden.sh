#!/usr/bin/env bash
# Prepares a fresh Ubuntu 24.04 server as an Android build server, as the first one was set up by
# hand in November 2026 (README.md, "A second server"). Run once, as root, before bootstrap.sh:
#
#   bash harden.sh "ssh-ed25519 AAAA… claude@blanc-android-build"            # the public key to admit
#   bash harden.sh --dry-run "ssh-ed25519 AAAA…"                              # print, change nothing
#
# It makes the build user `blanc` (key login only, passwordless sudo, in kvm and libvirt for the
# emulators), turns off root and password SSH logins, lets only SSH through the firewall and
# upgrades the system. Re-running it is safe. Keep a root console open until a key login as
# `blanc` works: a wrong key locks you out of SSH.
set -euo pipefail

DRY=0
[[ "${1:-}" == --dry-run ]] && { DRY=1; shift; }
KEY="${1:-}"
die() { echo "harden.sh: $*" >&2; exit 1; }
step() { echo "+ $*"; (( DRY )) || "$@"; }
[[ "${KEY}" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ .*)?$ ]] || die "give the build user's ed25519 public key as the one argument"
if (( ! DRY )); then
  (( EUID == 0 )) || die "run as root"
  [[ "$(uname -m)" == x86_64 ]] || die "the Android lane builds only on x86-64 Linux"
  grep -q 'VERSION_ID="24.04"' /etc/os-release || die "expected Ubuntu 24.04"
fi

step apt-get update
step env DEBIAN_FRONTEND=noninteractive apt-get -y upgrade
step env DEBIAN_FRONTEND=noninteractive apt-get -y install git curl python3 tmux ufw qemu-kvm libvirt-daemon-system zstd
if ! id blanc >/dev/null 2>&1; then step adduser --disabled-password --gecos "" blanc; fi
step usermod -aG sudo,kvm,libvirt blanc
step install -d -m 700 -o blanc -g blanc /home/blanc/.ssh
if (( DRY )); then echo "+ write /home/blanc/.ssh/authorized_keys"; else
  touch /home/blanc/.ssh/authorized_keys
  grep -qxF "${KEY}" /home/blanc/.ssh/authorized_keys || echo "${KEY}" >> /home/blanc/.ssh/authorized_keys
  chown blanc:blanc /home/blanc/.ssh/authorized_keys; chmod 600 /home/blanc/.ssh/authorized_keys
fi
if (( DRY )); then echo "+ write /etc/sudoers.d/blanc and /etc/ssh/sshd_config.d/10-blanc.conf"; else
  echo 'blanc ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/blanc; chmod 440 /etc/sudoers.d/blanc
  visudo -cf /etc/sudoers.d/blanc
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\n' > /etc/ssh/sshd_config.d/10-blanc.conf
  sshd -t
fi
step ufw allow OpenSSH
step ufw --force enable
step systemctl reload ssh
echo "Done. From the Mac: ssh -i ~/.ssh/id_ed25519_blanc_android -o IdentitiesOnly=yes blanc@<address>"
