#!/bin/bash
# Turn the stock Electron.app into a separate signed app, so macOS gives it its own permissions.
# Usage: pack.sh <work-dir> [bundle-id]   A new bundle id makes macOS ask for permission again.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); WORK=$1; APP="$WORK/Audio Spike.app"
mkdir -p "$WORK"; cd "$WORK"
V=45.8.2; ZIP="electron-v$V-darwin-arm64.zip"; URL="https://github.com/electron/electron/releases/download/v$V"
if [ ! -d dist/Electron.app ]; then
  for _ in 1 2 3 4 5 6 7 8; do curl -fL --http1.1 -sS -C - --retry 3 --retry-all-errors -o "$ZIP" "$URL/$ZIP" && break; sleep 2; done
  curl -fL --http1.1 -sS --retry 5 --retry-all-errors -o SHASUMS256.txt "$URL/SHASUMS256.txt"
  grep " \*$ZIP\$" SHASUMS256.txt | shasum -a 256 -c -
  mkdir -p dist && ditto -x -k "$ZIP" dist && rm "$ZIP"
fi
rm -rf "$APP"; cp -R dist/Electron.app "$APP"
cp -R "$HERE/app" "$APP/Contents/Resources/app"
say -v Samantha -o "$WORK/t.aiff" "This is a sound test for the meeting translator. One, two, three, four, five."
afconvert -f WAVE -d LEI16@44100 "$WORK/t.aiff" "$APP/Contents/Resources/app/test.wav"
P="$APP/Contents/Info.plist"; pb() { /usr/libexec/PlistBuddy -c "$1" "$P"; }
pb "Set :CFBundleIdentifier ${2:-org.meetingtranslator.audiospike}"
pb 'Set :CFBundleName Audio Spike'; pb 'Set :CFBundleDisplayName Audio Spike' 2>/dev/null || pb 'Add :CFBundleDisplayName string Audio Spike'
pb 'Add :NSAudioCaptureUsageDescription string To turn meeting speech into subtitles.' 2>/dev/null || pb 'Set :NSAudioCaptureUsageDescription To turn meeting speech into subtitles.'
codesign --force --deep -s - "$APP"; codesign --verify --deep "$APP" && echo "ready: $APP"
