// Bundles the TypeScript entry points and copies the static files.
// Usage: node build.mjs [--firefox] [--watch] [--zip]
//   Chrome/Edge build into dist/, Firefox (--firefox) into dist-firefox/.
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const watch = process.argv.includes('--watch');
const zip = process.argv.includes('--zip');
const firefox = process.argv.includes('--firefox');
const outdir = firefox ? 'dist-firefox' : 'dist';

// Firefox needs an add-on id, and addons.mozilla.org asks every new add-on to declare
// what data it collects; that declaration needs Firefox 140 (142 on Android).
const GECKO = {
  id: 'marktplaats-filter@reinoudvanzoelen',
  strict_min_version: '140.0',
  data_collection_permissions: { required: ['none'] },
};

rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });

function copyPublic() {
  cpSync('public', outdir, { recursive: true });
  if (!firefox) return;
  const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
  // Firefox has its own sidebar instead of Chrome's side panel, and background scripts
  // instead of a service worker.
  delete manifest.side_panel;
  delete manifest.minimum_chrome_version;
  manifest.permissions = manifest.permissions.filter((p) => p !== 'sidePanel');
  manifest.sidebar_action = {
    default_panel: 'popup.html',
    default_title: manifest.action.default_title,
    default_icon: manifest.action.default_icon,
    open_at_install: false,
  };
  manifest.background = { scripts: ['background.js'] };
  manifest.browser_specific_settings = {
    gecko: GECKO,
    gecko_android: { strict_min_version: '142.0' },
  };
  writeFileSync(`${outdir}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
}

const options = {
  entryPoints: {
    content: 'src/content.ts',
    'page-hook': 'src/page-hook.ts',
    popup: 'src/popup.ts',
    background: 'src/background.ts',
  },
  outdir,
  bundle: true,
  format: 'iife',
  target: firefox ? 'firefox140' : 'chrome120',
  define: { FIREFOX_BUILD: String(firefox) },
  // Drops the other browser's branches; names and layout stay readable for store reviewers.
  minifySyntax: true,
  sourcemap: watch ? 'inline' : false,
  logLevel: 'info',
  plugins: [{ name: 'copy-public', setup: (b) => b.onEnd(copyPublic) }],
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log(`Watching… reload the extension after changes (${outdir}/).`);
} else {
  await esbuild.build(options);
  if (zip) {
    const { version } = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
    const file = `marktplaats-filter-${version}${firefox ? '-firefox' : ''}.zip`;
    rmSync(file, { force: true });
    // Windows ships tar.exe (bsdtar), which can write zip files.
    execFileSync('tar', ['-a', '-c', '-f', `../${file}`, '*'], { cwd: outdir, shell: true });
    console.log(`Wrote ${file}`);
  }
}
