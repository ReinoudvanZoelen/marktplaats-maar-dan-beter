// Bundles the TypeScript entry points into dist/ and copies the static files.
// Usage: node build.mjs [--watch] [--zip]
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const watch = process.argv.includes('--watch');
const zip = process.argv.includes('--zip');

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

const copyPublic = () => cpSync('public', 'dist', { recursive: true });

const options = {
  entryPoints: {
    content: 'src/content.ts',
    'page-hook': 'src/page-hook.ts',
    popup: 'src/popup.ts',
  },
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  sourcemap: watch ? 'inline' : false,
  logLevel: 'info',
  plugins: [{ name: 'copy-public', setup: (b) => b.onEnd(copyPublic) }],
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log('Watching… reload the extension on chrome://extensions after changes.');
} else {
  await esbuild.build(options);
  if (zip) {
    const { version } = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
    const file = `marktplaats-filter-${version}.zip`;
    rmSync(file, { force: true });
    // Windows ships tar.exe (bsdtar), which can write zip files.
    execFileSync('tar', ['-a', '-c', '-f', `../${file}`, '*'], { cwd: 'dist', shell: true });
    console.log(`Wrote ${file}`);
  }
}
