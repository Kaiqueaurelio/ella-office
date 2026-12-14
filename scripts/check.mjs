#!/usr/bin/env node
// Verificação de sintaxe de todos os arquivos JS/MJS do projeto.
import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git' || entry === '.vercel') continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(js|mjs)$/.test(entry)) files.push(full);
  }
}
walk(root);
let failed = 0;
for (const file of files.sort()) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    console.log(`ok  ${path.relative(root, file)}`);
  } catch (err) {
    failed += 1;
    console.error(`ERRO ${path.relative(root, file)}\n${err.stderr}`);
  }
}
if (failed) process.exit(1);
console.log(`\n${files.length} arquivos verificados, nenhuma falha de sintaxe.`);
