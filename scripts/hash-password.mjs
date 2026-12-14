#!/usr/bin/env node
// Gera o hash scrypt de uma senha para usar em SITE_PASSWORD_HASH
// (por exemplo, num .env local de teste ou nas variáveis da Vercel).
// Uso: node scripts/hash-password.mjs "minha-senha"
//  ou: echo "minha-senha" | node scripts/hash-password.mjs
// Imprime só o hash. A senha nunca é gravada em arquivo nenhum.
import { hashPassword } from '../api/_auth.js';

let password = process.argv[2] || '';
if (!password) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  password = Buffer.concat(chunks).toString('utf8').trim();
}
if (!password) {
  console.error('Informe a senha: node scripts/hash-password.mjs "minha-senha"');
  process.exit(1);
}
console.log(await hashPassword(password));
