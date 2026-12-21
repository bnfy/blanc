#!/bin/bash
set -e

# dpkg remove or purge, or the final RPM erase. Leave upgrades alone.
case "$1" in
  remove|purge|0) ;;
  *) exit 0 ;;
esac
rm -f '/usr/bin/${executable}'
APPARMOR_PROFILE_DEST='/etc/apparmor.d/${executable}'

# Remove and unload apparmor profile.
if [ -f "$APPARMOR_PROFILE_DEST" ]; then
  # Unload the profile from the running kernel before deleting the file so the
  # policy is not left enforced until the next reboot.  Mirror the chroot guard
  # used in the after-install script — live AppArmor operations are not
  # meaningful inside a chroot.
  # https://wiki.debian.org/AppArmor/HowToUse
  if apparmor_status --enabled > /dev/null 2>&1; then
    if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
      apparmor_parser --remove "$APPARMOR_PROFILE_DEST" || true
    fi
  fi
  rm -f "$APPARMOR_PROFILE_DEST"
fi
state=/var/lib/blanc-player
remove_managed() {
  saved="$state/$(basename "$1")"
  if cmp -s "$saved" "$1"; then rm -f "$1"; fi
  rm -f "$saved"
}

case "$1" in
  purge|0)
    # Stable Blanc uses the same source. Blanc Beta has its own.
    if dpkg-query -W -f='${db:Status-Status}' blanc 2>/dev/null | grep -qx installed ||
       rpm -q blanc >/dev/null 2>&1; then
      exit 0
    fi
    remove_managed /etc/apt/sources.list.d/blanc.list
    remove_managed /usr/share/keyrings/blanc.gpg
    remove_managed /etc/yum.repos.d/blanc.repo
    remove_managed /etc/pki/rpm-gpg/RPM-GPG-KEY-blanc
    rmdir "$state" 2>/dev/null || true
    ;;
esac
