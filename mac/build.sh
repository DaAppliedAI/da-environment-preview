#!/bin/bash
set -eu
cd "$(dirname "$0")"
test -s Workspace/index.html || { echo 'Use the extracted desktop download or run node mac/build.mjs from the repository root first.'; exit 1; }
out="${1:-$PWD/Da Environment Preview.app}"
if test -e "$out"; then echo "Choose an unused output path ending in .app"; exit 1; fi
case "$out" in *.app) ;; *) echo "Output must end in .app"; exit 1;; esac
tmp=$(mktemp -d "$PWD/.preview.XXXXXXXX")
base="$tmp/Da Environment Preview.app"
mkdir -p "$base/Contents/MacOS" "$base/Contents/Resources"
cp -R Workspace "$base/Contents/Resources/"
cat > "$base/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Preview</string>
<key>CFBundleIdentifier</key><string>org.daappliedai.environment.research.preview</string>
<key>CFBundleName</key><string>Da Environment Preview</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>0.1.0</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
</dict></plist>
PLIST
MACOSX_DEPLOYMENT_TARGET=13.0 xcrun swiftc -parse-as-library -swift-version 5 -O Preview.swift -o "$base/Contents/MacOS/Preview"
codesign --force -s - "$base"
codesign --verify --strict "$base"
mv "$base" "$out"
rmdir "$tmp"
echo "Built $out"
