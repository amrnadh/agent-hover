#!/usr/bin/env node
// Bundles the Claude Code plugin's programs into claude-plugin/server, and keeps its version in step.
//   node scripts/build-plugin.mjs           write them (after npm run build)
//   node scripts/build-plugin.mjs --check   fail if what is committed is out of date (CI)
// They are committed because Claude Code installs the plugin straight from this repository, without a build.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'claude-plugin', 'server');
const manifestFile = path.join(root, 'claude-plugin', '.claude-plugin', 'plugin.json');
const check = process.argv.includes('--check');
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
/** Claude's plugin directory accepts files up to this size, unminified. */
const MAX_FILE = 256 * 1024;

const result = await esbuild.build({
  absWorkingDir: root,
  entryPoints: {
    mcp: 'packages/mcp/src/index.ts',
    listen: 'packages/mcp/src/listen.ts',
    cli: 'packages/cli/src/cli.ts',
    // Split out of mcp.mjs so no file passes MAX_FILE.
    'lib-ajv': 'ajv',
    'lib-uri': 'fast-uri',
    'lib-types': '@modelcontextprotocol/sdk/types.js',
  },
  bundle: true, splitting: true, write: false, metafile: true,
  platform: 'node', format: 'esm', target: 'node20', outdir: out, outExtension: { '.js': '.mjs' }, chunkNames: 'chunk-[hash]',
  legalComments: 'none', // every license is in LICENSES.txt
  define: { __AGENT_HOVER_VERSION__: JSON.stringify(version) },
  banner: { js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);" },
});

const files = new Map(result.outputFiles.map((f) => [path.basename(f.path), f.text]));

// The licenses of everything bundled.
const packages = new Set(Object.keys(result.metafile.inputs).map((f) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean));
files.set('LICENSES.txt', [...packages].sort().map((dir) => {
  const at = path.join(root, dir);
  const pkg = JSON.parse(readFileSync(path.join(at, 'package.json'), 'utf8'));
  const license = readdirSync(at).find((f) => /^licen[sc]e/i.test(f));
  if (!license) throw new Error(`${pkg.name} has no license file`);
  return `${pkg.name} ${pkg.version} (${pkg.license})\n\n${readFileSync(path.join(at, license), 'utf8').replace(/\r\n/g, '\n').trim()}\n`;
}).join('\n' + '-'.repeat(80) + '\n\n'));

const problems = [];
for (const [name, text] of files) {
  if (Buffer.byteLength(text) > MAX_FILE) problems.push(`${name} is ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB; the limit is ${MAX_FILE / 1024} KB`);
}

const manifestText = readFileSync(manifestFile, 'utf8');
const manifest = JSON.parse(manifestText);
const lf = (s) => s.replace(/\r\n/g, '\n');
const present = existsSync(out) ? readdirSync(out) : [];
const stale = present.filter((f) => !files.has(f));
const changed = [...files].filter(([name, text]) => !present.includes(name) || lf(readFileSync(path.join(out, name), 'utf8')) !== text).map(([name]) => name);

if (check) {
  if (manifest.version !== version) problems.push(`plugin.json has version ${manifest.version}, expected ${version}`);
  if (changed.length || stale.length) problems.push(`out of date: ${[...changed, ...stale].join(', ')}. Run npm run build && npm run plugin:build and commit claude-plugin.`);
} else if (!problems.length) {
  mkdirSync(out, { recursive: true });
  for (const f of stale) rmSync(path.join(out, f));
  for (const [name, text] of files) writeFileSync(path.join(out, name), text);
  if (manifest.version !== version) writeFileSync(manifestFile, manifestText.replace(/("version":\s*")[^"]*/, `$1${version}`));
}

for (const [name, text] of files) console.log(`${name.padEnd(22)} ${(Buffer.byteLength(text) / 1024).toFixed(0).padStart(4)} KB`);
if (problems.length) {
  console.error('\n' + problems.map((p) => '✗ ' + p).join('\n'));
  process.exit(1);
}
console.log(check ? '\nThe plugin matches the source.' : '\nPlugin built.');
