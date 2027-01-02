#!/bin/bash
# Wersja tylko na własny telefon autora: PRO otwarte, osobny identyfikator. NIGDY nie wysyłać do App Store.
# użycie: wersja-prywatna.sh <rozpakowany projekt> <folder docelowy>
set -euo pipefail
P="$1"; O="$2"; mkdir -p "$O"; cp -R "$P/ios" "$P/node_modules" "$O/"
python3 - "$O" <<'PY'
import sys
o=sys.argv[1]
def z(f,*pary):
    s=open(f,encoding='utf-8').read()
    for a,b in pary:
        assert a in s,(f,a); s=s.replace(a,b)
    open(f,'w',encoding='utf-8').write(s)
z(o+'/ios/App/App/public/index.html',('const TEST_OPEN=false;','const TEST_OPEN=true;'),('Wersja testowa – wersja PRO jest tymczasowo odblokowana.','Wersja prywatna – całe PRO jest otwarte.'))
z(o+'/ios/App/App.xcodeproj/project.pbxproj',('PRODUCT_BUNDLE_IDENTIFIER = pl.taryfikator.mandaty;','PRODUCT_BUNDLE_IDENTIFIER = pl.taryfikator.prywatna2027;'))
z(o+'/ios/App/App/Info.plist',('<string>Taryfikator</string>','<string>Taryfikator PRO</string>'))
PY
