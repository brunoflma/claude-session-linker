// Execute na raiz com node .dominios/verificar.mjs. Não requer credenciais.
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const plan = JSON.parse(readFileSync(new URL('politica.json', import.meta.url), 'utf8'));
const files = (...options) => execFileSync('git', ['ls-files','-z',...options], {
  cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
}).split('\0').filter(Boolean);
const ignored = new Set(['.ignore','.claudeignore','.codexignore'].flatMap(name =>
  files('-ci', '--exclude-per-directory=' + name)));
const skip = /(^|\/)(?:\.dominios|node_modules|\.wrangler|dist|\.tmp[^/]*|\.env(?:\..*)?|\.dev\.vars.*|worker-configuration\.d\.ts|package-lock\.json|\.git)(\/|$)/i;
if (process.argv[2] === '--origens') {
  const target = process.argv[3];
  if (!['atual', 'futuro'].includes(target)) throw Error('Escolha atual ou futuro.');
  const hosts = Object.fromEntries(Object.entries(plan.produtos).map(([name, label]) => {
    const issuer = 'https://' + label + '.' + plan[target];
    return [name, { issuer, recurso: issuer + '/mcp', icone: issuer + '/icon.svg' }];
  }));
  console.log(JSON.stringify({ suporte: plan.suporte, produtos: hosts }, null, 2));
  process.exit(0);
}
const previous = plan.atual.replaceAll('.', '\\.');
const legacy = new RegExp('(?:[a-z0-9-]+\\.)*' + previous + '(?![a-z0-9-])','gi');
const pathStyle = new RegExp('(?:^|[^a-z0-9.-])(?:' + previous + '|' + plan.futuro.replaceAll('.', '\\.') +
  ')/(?:cnpja|dissero|eluxi|fons|zetema)/mcp(?:$|[^a-z0-9_-])','i');
const counts = {};
let issues = 0;
function reject(file, reason) {
  console.error(JSON.stringify(file), reason);
  issues++;
}
const tracked = files('-c');
for (const file of tracked) {
  if (ignored.has(file) || skip.test(file)) continue;
  const path = resolve(root, file);
  if (!lstatSync(path).isFile()) continue;
  const content = readFileSync(path);
  if (content.subarray(0,8192).includes(0)) continue;
  const source = content.toString('utf8').replaceAll('\\.', '.').replaceAll('\\/', '/').replace(/%2f/gi, '/');
  if (plan.contatos.includes(file) && !source.includes(plan.suporte)) reject(file, 'Contato de suporte divergente.');
  if (pathStyle.test(source) && !plan.testesDeRejeicao.includes(file)) reject(file, 'Use o subdomínio do produto para o MCP.');
  for (const match of source.matchAll(legacy)) {
    const host = match[0].toLowerCase();
    const key = file + '|' + host;
    counts[key] = (counts[key] ?? 0) + 1;
  }
}
if (process.argv[2] === '--inventario') {
  console.log(JSON.stringify(counts));
} else {
  for (const [key, n] of Object.entries(counts)) {
    const max = plan.limites[key] ?? 0;
    if (n > max) reject(key, 'Novas referências ao domínio anterior (' + n + ' > ' + max + ').');
  }
  for (const file of plan.contatos) {
    if (!tracked.includes(file)) reject(file, 'Contato obrigatório ausente.');
  }
  if (issues) process.exitCode = 1;
  else console.log('Domínios conferidos em ' + plan.projeto + '.');
}
