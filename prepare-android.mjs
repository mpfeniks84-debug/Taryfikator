// Tworzy projekt Android (jeśli go nie ma), wgrywa ikony i ekran startowy
// oraz dodaje podpisywanie wersji do Sklepu Play. Uruchamiane automatycznie na GitHubie.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, cpSync } from 'node:fs';

const run = c => execSync(c, { stdio: 'inherit' });
if (!existsSync('android')) run('npx cap add android');
run('npx cap sync android');

// ikony, ekran startowy, kolor tła ikony
cpSync('native/android-res', 'android/app/src/main/res', { recursive: true });

// numer wersji i podpis z sekretów GitHuba
const p = 'android/app/build.gradle';
let g = readFileSync(p, 'utf8');
if (!g.includes('KEYSTORE_FILE')) {
  g = g.replace(/versionCode \d+/, 'versionCode Integer.parseInt(System.getenv("VERSION_CODE") ?: "1")')
       .replace(/versionName "[^"]*"/, 'versionName "1.0." + (System.getenv("VERSION_CODE") ?: "1")')
       .replace(/buildTypes \{\s*release \{/, `signingConfigs {
        release {
            if (System.getenv("KEYSTORE_FILE")) {
                storeFile file(System.getenv("KEYSTORE_FILE"))
                storePassword System.getenv("KEYSTORE_PASSWORD")
                keyAlias "taryfikator"
                keyPassword System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            if (System.getenv("KEYSTORE_FILE")) { signingConfig = signingConfigs.release }`);
  writeFileSync(p, g);
}
if (!g.includes('KEYSTORE_FILE')) throw new Error('Nie udało się dodać podpisywania do build.gradle');
console.log('Projekt Android gotowy.');
