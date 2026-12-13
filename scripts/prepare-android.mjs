import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, cpSync } from 'node:fs';

const run = c => execSync(c, { stdio: 'inherit' });
try { run('node scripts/przepisy.mjs'); } catch (e) { console.log('Nie udało się pobrać przepisów – aplikacja pokaże linki.'); }
try { run('node scripts/formularze.mjs'); } catch (e) { console.log('Nie udało się przygotować druków.'); }
if (!existsSync('android')) run('npx cap add android');
run('npx cap sync android');
cpSync('native/android-res', 'android/app/src/main/res', { recursive: true });

const vc = parseInt(process.env.GITHUB_RUN_NUMBER || '1', 10);
const p = 'android/app/build.gradle';
let g = readFileSync(p, 'utf8');
g = g.replace(/versionCode .*/, 'versionCode ' + vc)
     .replace(/versionName .*/, 'versionName "1.0.' + vc + '"');
if (!g.includes('KEYSTORE_FILE')) {
  g = g.replace(/buildTypes \{\s*release \{/, `signingConfigs {
        release {
            if (System.getenv("KEYSTORE_FILE") != null) {
                storeFile file(System.getenv("KEYSTORE_FILE"))
                storePassword System.getenv("KEYSTORE_PASSWORD")
                keyAlias "taryfikator"
                keyPassword System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            if (System.getenv("KEYSTORE_FILE") != null) { signingConfig = signingConfigs.release }`);
}
writeFileSync(p, g);
console.log(g.split('\n').slice(10, 45).join('\n'));
