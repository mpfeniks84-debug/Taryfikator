#!/bin/bash
# Test w symulatorze: uruchamia aplikację, przechodzi po widokach, robi zrzuty i zapisuje wyniki (out-ios/)
set -uo pipefail
ID=pl.taryfikator.mandaty; O=$PWD/out-ios; mkdir -p "$O"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/dd ARCHS=$(uname -m) CODE_SIGNING_ALLOWED=NO build | tail -8
APP=/tmp/dd/Build/Products/Debug-iphonesimulator/App.app
[ -d "$APP" ] || { echo "::error::Aplikacja się nie skompilowała"; exit 1; }
xcrun simctl list devices available | head -30
faza() { # urządzenie, katalog, kroki
  local N="$1" K="$2"; shift 2; mkdir -p "$O/$K"
  local U; U=$(xcrun simctl list devices available -j | python3 -c "import json,sys;d=json.load(sys.stdin)['devices'];l=[x['udid'] for k in sorted(d) for x in d[k] if x['name']==sys.argv[1]];print(l[-1] if l else '')" "$N")
  [ -n "$U" ] || { echo "::error::Brak symulatora $N"; return 1; }
  xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b >/dev/null
  xcrun simctl status_bar "$U" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
  xcrun simctl install "$U" "$APP"
  local B; B=$(xcrun simctl get_app_container "$U" $ID app); local P="$B/public"
  cp "$P/index.html" /tmp/czysty.html
  for S in "$@"; do
    local krok="${S%%:*}" pro="${S##*:}"
    python3 - "$P/index.html" "$pro" <<'PY'
import sys
s=open('/tmp/czysty.html').read().replace('<head>','<head><script src="tf-test.js"></script>',1)
if sys.argv[2]=='pro': s=s.replace('const TEST_OPEN=false;','const TEST_OPEN=true;')
open(sys.argv[1],'w').write(s)
PY
    (echo "window.TFT='$krok';"; cat scripts/test-ios.js) > "$P/tf-test.js"
    xcrun simctl terminate "$U" $ID 2>/dev/null
    local D; D=$(xcrun simctl get_app_container "$U" $ID data); rm -f "$D/Documents/wynik.json"
    xcrun simctl launch "$U" $ID >/dev/null
    for i in $(seq 1 60); do [ -s "$D/Documents/wynik.json" ] && break; sleep 1; done
    sleep 3
    xcrun simctl io "$U" screenshot "$O/$K/$krok.png" 2>/dev/null
    if [ -s "$D/Documents/wynik.json" ]; then cp "$D/Documents/wynik.json" "$O/$K/$krok.json"; echo "$K/$krok: $(cat "$D/Documents/wynik.json")"; else echo "::warning::$K/$krok: brak wyniku"; fi
  done
  xcrun simctl shutdown "$U"
}
faza "iPhone 17 Pro Max" duzy tar:pro det:pro kalk:pro zn:pro dr:pro kre:pro pol:pro eur:pro lock:nie plany:nie blok:nie info:nie set:nie pokaz:nie drukuj:nie pobierz:nie
faza "iPhone 17e" maly tar:nie lock:nie pokaz:nie dr:nie
ls "$O"/*/*.json | wc -l
