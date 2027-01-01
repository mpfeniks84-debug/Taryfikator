// Przygotowanie projektu iOS (iPhone) – uruchamiane w GitHub Actions na macOS albo na Macu: node scripts/prepare-ios.mjs
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, copyFileSync, readdirSync, rmSync } from 'node:fs';

const run = c => execSync(c, { stdio: 'inherit' });
const VER = (process.env.APP_VERSION || '').trim() || (() => { try { return JSON.parse(readFileSync('www/zmiany.json', 'utf8')).nazwa; } catch (e) { return '1.0'; } })();
const BUILD = String(parseInt(process.env.BUILD_NUMBER || process.env.GITHUB_RUN_NUMBER || '1', 10));
const TEAM = (process.env.APPLE_TEAM_ID || '').trim();
const BUNDLE = 'pl.taryfikator.mandaty';

if (!process.env.SKIP_DATA) {
  try { run('node scripts/przepisy.mjs'); } catch (e) { console.log('Nie udało się pobrać przepisów – aplikacja pokaże linki.'); }
  try { run('node scripts/formularze.mjs'); } catch (e) { console.log('Nie udało się przygotować druków.'); }
}
if (!existsSync('ios')) run('npx cap add ios');
run('npx cap sync ios');

// 1) ustawienia projektu: wersja, numer kompilacji, tylko iPhone, identyfikator, zespół
const pbx = 'ios/App/App.xcodeproj/project.pbxproj';
let p = readFileSync(pbx, 'utf8');
p = p.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${VER};`)
     .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${BUILD};`)
     .replace(/TARGETED_DEVICE_FAMILY = [^;]+;/g, 'TARGETED_DEVICE_FAMILY = 1;')
     .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${BUNDLE};`);
if (TEAM) {
  p = p.replace(/\s*DEVELOPMENT_TEAM = [^;]+;/g, '');
  p = p.replace(/CODE_SIGN_STYLE = Automatic;/g, `CODE_SIGN_STYLE = Automatic;\n\t\t\t\tDEVELOPMENT_TEAM = ${TEAM};`);
}
writeFileSync(pbx, p);

// 2) Info.plist: nazwa, język, szyfrowanie (tylko HTTPS), tylko pion
const ip = 'ios/App/App/Info.plist';
let x = readFileSync(ip, 'utf8');
const setStr = (k, v) => { const re = new RegExp(`(<key>${k}</key>\\s*<string>)[^<]*(</string>)`); x = re.test(x) ? x.replace(re, `$1${v}$2`) : x.replace('<dict>', `<dict>\n\t<key>${k}</key>\n\t<string>${v}</string>`); };
setStr('CFBundleDisplayName', 'Taryfikator');
setStr('CFBundleDevelopmentRegion', 'pl');
if (!x.includes('ITSAppUsesNonExemptEncryption')) x = x.replace('<dict>', '<dict>\n\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>');
x = x.replace(/(<key>UISupportedInterfaceOrientations<\/key>\s*<array>)[\s\S]*?(<\/array>)/, '$1\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t$2');
setStr('UIStatusBarStyle', 'UIStatusBarStyleLightContent'); // białe napisy na czerwonym pasku
x = x.replace('<string>armv7</string>', '<string>arm64</string>');
writeFileSync(ip, x);

// 2a) deklaracja prywatności: wtyczka Filesystem odczytuje daty plików aplikacji (C617.1); aplikacja nie zbiera danych
const PRIV = 'PrivacyInfo.xcprivacy', ID1 = 'A1F0000000000000000000A1', ID2 = 'A1F0000000000000000000A2';
writeFileSync('ios/App/App/' + PRIV, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>NSPrivacyTracking</key><false/>
<key>NSPrivacyTrackingDomains</key><array/>
<key>NSPrivacyCollectedDataTypes</key><array/>
<key>NSPrivacyAccessedAPITypes</key><array><dict>
<key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
<key>NSPrivacyAccessedAPITypeReasons</key><array><string>C617.1</string></array>
</dict></array>
</dict></plist>
`);
p = readFileSync(pbx, 'utf8');
if (!p.includes(PRIV)) {
  p = p.replace('/* Begin PBXBuildFile section */', `/* Begin PBXBuildFile section */\n\t\t${ID1} /* ${PRIV} in Resources */ = {isa = PBXBuildFile; fileRef = ${ID2} /* ${PRIV} */; };`)
       .replace('/* Begin PBXFileReference section */', `/* Begin PBXFileReference section */\n\t\t${ID2} /* ${PRIV} */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = ${PRIV}; sourceTree = "<group>"; };`)
       .replace(/(\t+)(\w+ \/\* config\.xml \*\/,)/, `$1$2\n$1${ID2} /* ${PRIV} */,`)
       .replace(/(\t+)(\w+ \/\* config\.xml in Resources \*\/,)/, `$1$2\n$1${ID1} /* ${PRIV} in Resources */,`);
  if (p.split(PRIV).length < 7) throw new Error('Nie udało się dodać ' + PRIV);
  writeFileSync(pbx, p);
}

// 3) ikona 1024 px i ekran startowy
const icDir = 'ios/App/App/Assets.xcassets/AppIcon.appiconset';
for (const f of readdirSync(icDir)) if (f.endsWith('.png')) rmSync(`${icDir}/${f}`);
copyFileSync('native/ios/AppIcon-1024.png', `${icDir}/AppIcon-1024.png`);
writeFileSync(`${icDir}/Contents.json`, JSON.stringify({ images: [{ filename: 'AppIcon-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { author: 'xcode', version: 1 } }, null, 2));
const spDir = 'ios/App/App/Assets.xcassets/Splash.imageset';
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) copyFileSync('native/ios/splash-2732x2732.png', `${spDir}/${f}`);

console.log(`iOS gotowy: wersja ${VER} (${BUILD}), ${BUNDLE}${TEAM ? ', zespół ' + TEAM : ''}`);
