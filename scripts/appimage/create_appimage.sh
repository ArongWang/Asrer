#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TARGET_ARCH="${1:-x64}"
SOURCE_DIR="${2:-$ROOT/../Aster-linux-$TARGET_ARCH}"
OUTPUT="${3:-$ROOT/Aster-$(node -p "require('$ROOT/product.json').orbitVersion")-linux-$TARGET_ARCH.AppImage}"
WORK_DIR="$(mktemp -d)"
APP_DIR="$WORK_DIR/Aster.AppDir"
TOOL="$WORK_DIR/appimagetool.AppImage"
trap 'rm -rf "$WORK_DIR"' EXIT

case "$TARGET_ARCH" in
	x64) APPIMAGE_ARCH=x86_64 ;;
	arm64) APPIMAGE_ARCH=arm_aarch64 ;;
	*) echo "Unsupported AppImage architecture: $TARGET_ARCH (expected x64 or arm64)" >&2; exit 1 ;;
esac

case "$(uname -m)" in
	x86_64|amd64)
		TOOL_ARCH=x86_64
		DEFAULT_TOOL_SHA256=b90f4a8b18967545fda78a445b27680a1642f1ef9488ced28b65398f2be7add2
		;;
	aarch64|arm64)
		TOOL_ARCH=aarch64
		DEFAULT_TOOL_SHA256=a48972e5ae91c944c5a7c80214e7e0a42dd6aa3ae979d8756203512a74ff574d
		;;
	*) echo "Unsupported build host architecture: $(uname -m)" >&2; exit 1 ;;
esac

if [[ "$(uname -s)" != Linux ]]; then
	echo "AppImages must be assembled on Linux." >&2
	exit 1
fi
if [[ ! -x "$SOURCE_DIR/aster" || ! -x "$SOURCE_DIR/bin/aster" ]]; then
	echo "Built Aster bundle not found at $SOURCE_DIR" >&2
	exit 1
fi

mkdir -p "$APP_DIR/usr/share/aster" "$APP_DIR/usr/bin" "$APP_DIR/usr/share/applications"
cp -a "$SOURCE_DIR/." "$APP_DIR/usr/share/aster/"
ln -s ../share/aster/bin/aster "$APP_DIR/usr/bin/aster"
install -m 0644 "$ROOT/resources/linux/code.png" "$APP_DIR/aster.png"
ln -s aster.png "$APP_DIR/.DirIcon"

cat > "$APP_DIR/aster.desktop" <<'EOF'
[Desktop Entry]
Name=Aster
Comment=Open-source AI-powered code editor
GenericName=Text Editor
Exec=aster %F
Icon=aster
Type=Application
StartupNotify=false
StartupWMClass=Aster
Categories=TextEditor;Development;IDE;
MimeType=application/x-aster-workspace;
Actions=new-empty-window;
Keywords=aster;ai;

[Desktop Action new-empty-window]
Name=New Empty Window
Exec=aster --new-window %F
Icon=aster
EOF

cat > "$APP_DIR/usr/share/applications/aster-url-handler.desktop" <<'EOF'
[Desktop Entry]
Name=Aster - URL Handler
Comment=Open-source AI-powered code editor
GenericName=Text Editor
Exec=aster --open-url %U
Icon=aster
Type=Application
NoDisplay=true
StartupNotify=true
Categories=TextEditor;Development;IDE;
MimeType=x-scheme-handler/aster;
Keywords=aster;ai;
EOF
cp "$APP_DIR/aster.desktop" "$APP_DIR/usr/share/applications/aster.desktop"

cat > "$APP_DIR/AppRun" <<'EOF'
#!/usr/bin/env sh
HERE="$(dirname "$(readlink -f "$0")")"
export APPDIR="$HERE"
export PATH="$HERE/usr/bin:$PATH"

# A FUSE-mounted AppImage cannot provide a root-owned setuid sandbox helper.
# Prefer Chromium's user-namespace sandbox, and fall back only on systems where
# the kernel or AppArmor explicitly blocks unprivileged user namespaces.
SANDBOX_ARG=--disable-setuid-sandbox
if { [ -r /proc/sys/kernel/unprivileged_userns_clone ] && [ "$(cat /proc/sys/kernel/unprivileged_userns_clone)" = 0 ]; } ||
	{ [ -r /proc/sys/kernel/apparmor_restrict_unprivileged_userns ] && [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns)" = 1 ]; }; then
	echo "Aster: unprivileged user namespaces are unavailable; launching the AppImage without Chromium sandboxing." >&2
	SANDBOX_ARG=--no-sandbox
fi

exec "$HERE/usr/bin/aster" "$SANDBOX_ARG" "$@"
EOF
chmod 0755 "$APP_DIR/AppRun"
chmod 0755 "$APP_DIR/usr/share/aster/chrome-sandbox"

APPIMAGETOOL_URL="${APPIMAGETOOL_URL:-https://github.com/AppImage/AppImageKit/releases/download/continuous/appimagetool-${TOOL_ARCH}.AppImage}"
echo "Downloading appimagetool from $APPIMAGETOOL_URL"
curl --fail --location --silent --show-error "$APPIMAGETOOL_URL" --output "$TOOL"
EXPECTED_TOOL_SHA256="${APPIMAGETOOL_SHA256:-$DEFAULT_TOOL_SHA256}"
printf '%s  %s\n' "$EXPECTED_TOOL_SHA256" "$TOOL" | sha256sum --check --status
chmod 0755 "$TOOL"
mkdir -p "$(dirname "$OUTPUT")"
(
	cd "$WORK_DIR"
	"$TOOL" --appimage-extract >/dev/null
	export ARCH="$APPIMAGE_ARCH"
	"$WORK_DIR/squashfs-root/AppRun" -n "$APP_DIR" "$OUTPUT"
)
chmod 0755 "$OUTPUT"
echo "Created $OUTPUT"
