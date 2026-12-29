#!/bin/bash
# Build "Live Demo.app" next to this script's build folder. Usage: pack.sh   (Apple Silicon only)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd); WORK="$HERE/build"; APP="$WORK/Live Demo.app"
mkdir -p "$WORK"; cd "$WORK"
V=45.8.2; ZIP="electron-v$V-darwin-arm64.zip"; URL="https://github.com/electron/electron/releases/download/v$V"
if [ ! -d electron/Electron.app ]; then
  for _ in 1 2 3 4 5 6 7 8; do curl -fL --http1.1 -sS -C - --retry 3 --retry-all-errors -o "$ZIP" "$URL/$ZIP" && break; sleep 2; done
  curl -fL --http1.1 -sS --retry 5 --retry-all-errors -o SHASUMS256.txt "$URL/SHASUMS256.txt"
  grep " \\*$ZIP\$" SHASUMS256.txt | shasum -a 256 -c -
  mkdir -p electron && ditto -x -k "$ZIP" electron && rm "$ZIP"
fi
rm -rf "$APP"; cp -cR electron/Electron.app "$APP"; cp -R "$HERE/app" "$APP/Contents/Resources/app"
cat > "$APP/Contents/Resources/app/paths.json" <<JSON
{ "whisper": "/opt/homebrew/bin/whisper-server", "whisperModel": "$HOME/.cache/whisper/ggml-large-v3-turbo-q5_0.bin",
  "translator": "$ROOT/resources/engines/darwin-arm64/voxnexus-mt-cli", "translatorModel": "$ROOT/models/VoxNexus-MT-0.6B-Q4_0.gguf" }
JSON
P="$APP/Contents/Info.plist"; pb() { /usr/libexec/PlistBuddy -c "$1" "$P"; }
pb 'Set :CFBundleIdentifier org.meetingtranslator.livedemo'; pb 'Set :CFBundleName Live Demo'
pb 'Set :CFBundleDisplayName Live Demo' 2>/dev/null || pb 'Add :CFBundleDisplayName string Live Demo'
pb 'Add :NSAudioCaptureUsageDescription string To turn speech into Burmese subtitles.' 2>/dev/null || pb 'Set :NSAudioCaptureUsageDescription To turn speech into Burmese subtitles.'
codesign --force --deep -s - "$APP" 2>/dev/null; codesign --verify --deep "$APP" && echo "ready: $APP"
