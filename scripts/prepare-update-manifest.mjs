import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

const [archive] = process.argv.slice(2);
if (!archive || !archive.endsWith('.app.tar.gz')) {
  throw new Error('Pass the signed macOS updater archive (.app.tar.gz).');
}

const root = new URL('../', import.meta.url);
const config = JSON.parse(await readFile(new URL('src-tauri/tauri.conf.json', root), 'utf8'));
const changelog = await readFile(new URL('CHANGELOG.md', root), 'utf8');
const heading = `## ${config.version} · `;
const section = changelog.split(/^## /m).slice(1).find(entry => (`## ${entry}`).startsWith(heading));
if (!section) throw new Error(`Missing changelog for ${config.version}`);
const notes = section.slice(section.indexOf('\n') + 1).trim();
const signature = (await readFile(`${archive}.sig`, 'utf8')).trim();
if (!signature) throw new Error('Missing updater signature');

const arch = { arm64:'aarch64', x64:'x86_64' }[process.arch];
if (process.platform !== 'darwin' || !arch) throw new Error('Run on the Mac architecture used to build the release.');
const manifest = {
  version:config.version,
  notes,
  platforms:{
    [`darwin-${arch}`]:{
      signature,
      url:`https://github.com/charonzen/PeeKO/releases/download/v${config.version}/${encodeURIComponent(basename(archive))}`,
    },
  },
};
await writeFile(join(dirname(archive), 'latest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
