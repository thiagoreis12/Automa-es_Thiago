/**
 * Injeta lib/forceRedownload.js nos robôs JS e guarda em funções de idempotência.
 * Idempotente: não duplica require/guard se já aplicado.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '__tests__']);

const IDEMPOTENCY_FN =
  /function (arquivoJaBaixado|jaBaixado|linhaJaBaixada|analiseJaBaixadaValida|pagamentoJaBaixadoValido)\([^)]*\)\s*\{/g;

const GUARD = '\n  if (isForceRedownload()) return false;';

function walk(dir, acc = []) {
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(name.name)) continue;
    const full = path.join(dir, name.name);
    if (name.isDirectory()) walk(full, acc);
    else if (/^baixar.*\.js$/i.test(name.name) || name.name === 'faturamento.js') acc.push(full);
  }
  return acc;
}

function relRequire(file) {
  let rel = path.relative(path.dirname(file), path.join(REPO, 'lib', 'forceRedownload.js'));
  if (!rel.startsWith('.')) rel = `./${rel}`;
  return rel.split(path.sep).join('/');
}

function patchFile(file) {
  let src = fs.readFileSync(file, 'utf8');
  if (!IDEMPOTENCY_FN.test(src) && !/Já baixado|já baixado|ja baixado/.test(src)) return false;
  IDEMPOTENCY_FN.lastIndex = 0;

  if (!src.includes('forceRedownload.js')) {
    const req = `const { isForceRedownload } = require('${relRequire(file)}');\n`;
    const anchor = src.match(/^const .+ require\(/m);
    if (anchor) {
      const idx = src.indexOf(anchor[0]);
      const lineEnd = src.indexOf('\n', idx) + 1;
      src = src.slice(0, lineEnd) + req + src.slice(lineEnd);
    } else {
      src = req + src;
    }
  }

  src = src.replace(IDEMPOTENCY_FN, (m) => {
    if (src.includes(`${m}${GUARD}`)) return m;
    return `${m}${GUARD}`;
  });

  // Silvestre / exists destino skip
  src = src.replace(
    /if \(fs\.existsSync\(destino\)\) \{\s*\n\s*log\(`\s*⏭️ Já baixado/g,
    (m) => `if (!isForceRedownload() && fs.existsSync(destino)) {\n    log(\`  ⏭️ Já baixado`
  );

  fs.writeFileSync(file, src);
  return true;
}

const extra = [
  path.join(REPO, 'Economus', 'src', 'reports', 'pagamento.js'),
  path.join(REPO, 'Economus', 'src', 'reports', 'analiseConta.js'),
];

const files = [...new Set([...walk(REPO), ...extra])];
let n = 0;
for (const f of files) {
  if (patchFile(f)) {
    n += 1;
    console.log('patched', path.relative(REPO, f));
  }
}
console.log(`Done: ${n} file(s).`);
