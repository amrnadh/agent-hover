#!/usr/bin/env node
// Release gate: what each package would publish. Fails on missing entry points, stray sources or tests,
// version drift between packages, internal dependencies that point at another version, or published code
// that imports a package it does not declare (it would only work where something else happens to install it).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';

const PACKAGES = ['core', 'overlay', 'bridge', 'vite', 'next', 'mcp', 'cli'];
const root = path.resolve(import.meta.dirname, '..');
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const problems = [];

for (const dir of PACKAGES) {
  const cwd = path.join(root, 'packages', dir);
  const pkg = JSON.parse(readFileSync(path.join(cwd, 'package.json'), 'utf8'));
  const [info] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' }));
  const files = info.files.map((f) => f.path);
  const fail = (msg) => problems.push(`${pkg.name}: ${msg}`);

  if (pkg.version !== version) fail(`version ${pkg.version}, expected ${version}`);
  for (const [name, range] of Object.entries(pkg.dependencies || {})) {
    if (name.startsWith('@agent-hover/') && range !== `^${version}`) fail(`depends on ${name}@${range}, expected ^${version}`);
  }
  for (const required of ['package.json', 'README.md', 'LICENSE']) if (!files.includes(required)) fail(`missing ${required}`);
  const entries = [pkg.main, ...Object.values(pkg.bin || {})].filter(Boolean).map((f) => f.replace(/^\.\//, ''));
  for (const entry of entries) if (!files.includes(entry)) fail(`entry ${entry} is not in the package (did the build run?)`);
  const stray = files.filter((f) => /(^|\/)(src|__tests__)\/|\.test\.|\.map$/.test(f));
  if (stray.length) fail(`ships ${stray.slice(0, 3).join(', ')}${stray.length > 3 ? ' …' : ''}`);
  if (!pkg.engines?.node) fail('no engines.node');
  const declared = new Set(Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies }));
  for (const file of files.filter((f) => f.endsWith('.js'))) {
    const code = readFileSync(path.join(cwd, file), 'utf8');
    for (const [, spec] of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)['"]([^'"./][^'"]*)['"]/g)) {
      const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (spec.includes('${') || spec.startsWith('node:') || builtinModules.includes(name) || name === pkg.name || declared.has(name)) continue;
      fail(`${file} imports ${name}, which is not in dependencies`);
      declared.add(name); // report each missing package once
    }
  }
  console.log(`${pkg.name.padEnd(22)} ${pkg.version}  ${String(files.length).padStart(3)} files  ${(info.size / 1024).toFixed(0).padStart(4)} kB`);
}

// Inlined into the app's HTML, so it must read the same whatever encoding the page declares.
if (/[^\x00-\x7f]/.test(readFileSync(path.join(root, 'packages/overlay/dist/overlay.iife.js'), 'utf8'))) problems.push('@agent-hover/overlay: overlay.iife.js has characters outside ASCII');

if (problems.length) {
  console.error('\n' + problems.map((p) => '✗ ' + p).join('\n'));
  process.exit(1);
}
console.log('\nAll packages ready to publish.');
