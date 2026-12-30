// Assembles the Windows desktop distribution from the already-built renderer
// (dist/) and Electron bundles (dist-electron/).
//
// The result is a self-contained folder:
//   release/HI-win32-x64/HI.exe            the Electron runtime, renamed
//   release/HI-win32-x64/resources/app/    package.json, dist/, dist-electron/
//
// No installer, code signing or auto-update yet — see HANDOFF.md.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const distElectron = path.join(root, 'dist-electron');
const electronDist = path.join(root, 'node_modules', 'electron', 'dist');
const outDir = path.join(root, 'release', 'HI-win32-x64');

function fail(message) {
  console.error(`package-windows: ${message}`);
  process.exit(1);
}

if (!existsSync(path.join(dist, 'index.html'))) fail('run the renderer build first (dist/index.html is missing)');
if (!existsSync(path.join(distElectron, 'main.cjs'))) fail('run scripts/build-electron.mjs first');
const electronExe = path.join(electronDist, 'electron.exe');
if (!existsSync(electronExe)) fail('Electron runtime is not installed (node_modules/electron/dist/electron.exe is missing)');

const rootPackage = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const appPackage = {
  name: 'hi',
  productName: 'HI',
  version: rootPackage.version ?? '0.0.0',
  description: 'HI — local-only specialist desktop applications',
  main: 'dist-electron/main.cjs',
  private: true,
};

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// The Electron runtime (HI.exe, DLLs, locales, resources).
cpSync(electronDist, outDir, { recursive: true });
const defaultApp = path.join(outDir, 'resources', 'default_app.asar');
if (existsSync(defaultApp)) rmSync(defaultApp);
if (existsSync(electronExe.replace(electronDist, outDir))) {
  renameSync(path.join(outDir, 'electron.exe'), path.join(outDir, 'HI.exe'));
}

// The HI application inside resources/app, where Electron looks for package.json.
const appDir = path.join(outDir, 'resources', 'app');
mkdirSync(appDir, { recursive: true });
cpSync(dist, path.join(appDir, 'dist'), { recursive: true });
cpSync(distElectron, path.join(appDir, 'dist-electron'), { recursive: true });
const iconPath = path.join(root, 'build', 'icon.ico');
if (existsSync(iconPath)) {
  mkdirSync(path.join(appDir, 'build'), { recursive: true });
  cpSync(iconPath, path.join(appDir, 'build', 'icon.ico'));
}
writeFileSync(path.join(appDir, 'package.json'), `${JSON.stringify(appPackage, null, 2)}\n`);

// Installer: a self-contained PowerShell script that copies the app folder,
// creates Start Menu/Desktop shortcuts and registers an uninstall entry.
const installerDir = path.join(root, 'installer');
if (existsSync(installerDir)) {
  cpSync(installerDir, path.join(outDir, 'installer'), { recursive: true });
  console.log(`  installer scripts -> ${path.join('release', 'HI-win32-x64', 'installer')}`);
}

function directorySize(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? directorySize(full) : statSync(full).size;
  }
  return total;
}

const megabytes = (directorySize(outDir) / (1024 * 1024)).toFixed(0);
console.log(`HI packaged -> ${path.relative(root, outDir)} (${megabytes} MB)`);
console.log(`  run ${path.join('release', 'HI-win32-x64', 'HI.exe')}`);
