# shellcheck shell=bash
# Build one pair of fixture RPMs in the test workspace.
build_fixture_rpms() {
  : "${work:?fixture workspace required}"
  local version=$1 package=${2:-blanc-beta} arch
  cat > "$work/fixture.spec" <<SPEC
Name: $package
Version: $version
Release: 1
Summary: Local package manager fixture
License: MIT
Provides: blanc-browser-fixture = %{version}
Conflicts: blanc-fixture-obsolete
Requires(post): /bin/sh
Recommends: blanc-fixture-language >= 2:1.2-3
%description
Local package manager fixture.
%install
mkdir -p %{buildroot}/usr/share/blanc-fixture
echo %{version} > %{buildroot}/usr/share/blanc-fixture/version
mkdir -p %{buildroot}/etc
cp %{buildroot}/usr/share/blanc-fixture/version %{buildroot}/etc/blanc-fixture
%if "%{name}" == "blanc-player"
mkdir -p %{buildroot}/usr/share/metainfo
cp "$work/deb-player/usr/share/metainfo/blanc-player.metainfo.xml" %{buildroot}/usr/share/metainfo/
%endif
%files
%if "%{name}" == "blanc-player"
/usr/share/metainfo/blanc-player.metainfo.xml
%endif
/usr/share/blanc-fixture/version
/etc/blanc-fixture
SPEC
  for arch in x86_64 aarch64; do
    if [[ $package == blanc-player && $arch != x86_64 ]]; then continue; fi
    rpmbuild --define "_tmppath $work" --target "$arch" --define "_topdir $work/build" --define '_build_id_links none' \
      --define '_binary_payload w1.gzdio' --define '_smp_build_ncpus 1' -bb "$work/fixture.spec"
    local rpm="$work/build/RPMS/$arch/$package-$version-1.$arch.rpm"
    if [[ $package == blanc-player ]]; then
      cp "$rpm" "$work/originals/$package-$version.$arch.rpm"
    else
      cp "$rpm" "$work/originals/"
    fi
  done
}
