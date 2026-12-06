const fs = require('fs');
const { build, context } = require('esbuild');

const webviewBundle = {
  entryPoints: ['./media/webview/d2-entry.js'],
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  outfile: './out/webview/d2-preview.js',
};

const extensionBundle = {
  entryPoints: ['./src/extension.ts'],
  bundle: true,
  minify: true,
  platform: 'node',
  target: 'node16',
  format: 'cjs',
  outfile: './out/native/extension.js',
  external: ['vscode'],
};

function copyPreviewAssets() {
  fs.copyFileSync('./media/webview/preview.css', './out/webview/preview.css');
  const d2Root = require('path').resolve(
    require('path').dirname(require.resolve('@d2lang/d2')),
    '../..',
  );
  fs.mkdirSync('./out/licenses', { recursive: true });
  for (const license of ['LICENSE.txt', 'THIRD_PARTY_NOTICES.txt']) {
    fs.copyFileSync(`${d2Root}/${license}`, `./out/licenses/D2-${license}`);
  }
}

function cleanGeneratedFiles() {
  fs.rmSync('./out', { recursive: true, force: true });
}

async function buildAll() {
  cleanGeneratedFiles();
  fs.mkdirSync('./out/webview', { recursive: true });
  await Promise.all([build(extensionBundle), build(webviewBundle)]);
  copyPreviewAssets();
  console.log('D2 preview extension built.');
}

async function watchAll() {
  cleanGeneratedFiles();
  fs.mkdirSync('./out', { recursive: true });
  fs.mkdirSync('./out/webview', { recursive: true });
  await build(webviewBundle);
  copyPreviewAssets();
  const extensionContext = await context(extensionBundle);
  await extensionContext.watch();
  console.log('Watching D2 preview builds.');
}

const task = process.argv.includes('--watch') ? watchAll : buildAll;
task().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
