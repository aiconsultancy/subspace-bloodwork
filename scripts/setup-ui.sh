#!/bin/sh
# Install wgpu-native and a Clang wrapper for Blood's `ui` package on Linux.
# No root access is needed. See docs/ui-setup.md.
set -eu

version=v29.0.1.1
prefix=${SUBSPACE_UI_PREFIX:-$HOME/.local/opt/wgpu-native-$version}

case "$(uname -sm)" in
    "Linux x86_64")
        asset=wgpu-linux-x86_64-release.zip
        sha256=95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a
        ;;
    "Linux aarch64")
        asset=wgpu-linux-aarch64-release.zip
        sha256=015fcdf1dbae82e614a783cc38017e5399ae0927a889fe9b69c9b664bc61b47a
        ;;
    *)
        echo "setup-ui: only Linux needs this step" >&2
        exit 1
        ;;
esac

clang=${CLANG:-$(command -v clang || true)}
[ -n "$clang" ] || { echo "setup-ui: clang 19 or newer is required" >&2; exit 1; }
case $clang in
    "$prefix"/*) echo "setup-ui: CLANG must not be the wrapper itself" >&2; exit 1 ;;
esac

if [ ! -f "$prefix/lib/libwgpu_native.so" ]; then
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    curl -fsSL -o "$work/$asset" \
        "https://github.com/gfx-rs/wgpu-native/releases/download/$version/$asset"
    echo "$sha256  $work/$asset" | sha256sum -c - >&2
    mkdir -p "$prefix"
    unzip -qo "$work/$asset" -d "$prefix"
fi

mkdir -p "$prefix/bin"
cat > "$prefix/bin/clang" <<EOF
#!/bin/sh
# Written by scripts/setup-ui.sh. See docs/ui-setup.md.
prefix='$prefix'
clang='$clang'
EOF
cat >> "$prefix/bin/clang" <<'EOF'
link=1
ui=
for arg do
    case $arg in
        -c | -S | -E | -M | -MM | -fsyntax-only | --version | -v | -print-* | -dumpmachine) link= ;;
        */linux/*_linux.c | */linux/wayland_stubs.c) ui=1 ;;
    esac
done
if [ -n "$link" ]; then
    set -- "$@" -L"$prefix/lib" -Wl,-rpath,"$prefix/lib" -Wl,--as-needed \
        -lwgpu_native -lwayland-client -lxkbcommon -lxcb -lxcb-randr \
        -lharfbuzz -lfontconfig -lfreetype
elif [ -n "$ui" ]; then
    set -- -U__ELF__ -DUI_LINUX_HAS_WGPU=1 -I"$prefix/include" "$@"
fi
exec "$clang" "$@"
EOF
chmod +x "$prefix/bin/clang"

echo "export BLOOD_CC='$prefix/bin/clang'"
