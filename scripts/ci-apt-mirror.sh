#!/usr/bin/env bash
set -euo pipefail
# Points apt on a GitHub-hosted Linux runner away from its default mirror,
# azure.archive.ubuntu.com, which failed to resolve on November 11, 2026 and
# stopped every job that installs packages. apt still checks every package
# against Ubuntu's archive keys; only the download host changes. The release
# workflow does the same inline (#1449), because its runs check out a tag.
if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_OS:-} != Linux ]]; then
  echo 'The apt mirror is only changed on disposable GitHub Linux runners.' >&2
  exit 1
fi
if [ -f /etc/apt/apt-mirrors.txt ]; then
  # kernel.org ranked first: unranked, apt tried a failing archive.ubuntu.com
  # before it on every index, and the DNS timeouts used up browser-shortcuts'
  # 10 minutes. archive.ubuntu.com ranked second, used only for a file
  # kernel.org can't serve: on December 17, 2026 kernel.org's index listed
  # pango 1.57.0-1ubuntu0.1 but its pool returned 404, failing every browser install.
  printf 'http://mirrors.edge.kernel.org/ubuntu/\tpriority:1\nhttp://archive.ubuntu.com/ubuntu/\tpriority:2\n' | sudo tee /etc/apt/apt-mirrors.txt >/dev/null
fi
for file in /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
  if [ -f "$file" ]; then
    sudo sed -E -i 's#https?://azure\.archive\.ubuntu\.com/ubuntu/?#http://mirrors.edge.kernel.org/ubuntu/#g' "$file"
  fi
done
if grep -rqs 'azure\.archive\.ubuntu\.com' /etc/apt/apt-mirrors.txt /etc/apt/sources.list /etc/apt/sources.list.d; then
  echo "azure.archive.ubuntu.com is still configured" >&2
  exit 1
fi
printf 'Acquire::Retries "5";\nAcquire::http::Timeout "30";\n' | sudo tee /etc/apt/apt.conf.d/80-blanc-retries >/dev/null
# IPv4 only: on November 23, 2026 runners got kernel.org's IPv6 address and
# no IPv6 route ("Network is unreachable"), and apt gave up on every package.
echo 'Acquire::ForceIPv4 "true";' | sudo tee /etc/apt/apt.conf.d/80-blanc-ipv4 >/dev/null
