/**
 * Lista arquivos baixados em Arquivos_Dowloads_Clínicas/Gastro imagem (e variantes).
 */
import { readdirSync, statSync } from 'fs';
import { join } from 'path';

const ROOT = join(process.cwd(), 'Arquivos_Dowloads_Clínicas');
const NAMES = ['Gastro imagem', 'GastroImagem'];

function walk(dir, acc = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (/\.(xml|pdf|zip|xlsx?)$/i.test(e.name)) {
      const st = statSync(p);
      acc.push({ path: p, size: st.size, mtime: st.mtime });
    }
  }
  return acc;
}

const bases = NAMES.map((n) => join(ROOT, n)).filter((p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
});

if (!bases.length) {
  console.error('Pasta Gastro não encontrada em', ROOT);
  process.exit(1);
}

const files = bases.flatMap((base) => walk(base)).sort((a, b) => b.mtime - a.mtime);
const recent = files.filter((f) => {
  const t = f.mtime.getTime();
  const start = new Date('2026-09-01T00:00:00').getTime();
  return t >= start;
});

const relFromBase = (filePath) => {
  for (const b of bases) {
    if (filePath.startsWith(b + '\\') || filePath.startsWith(b + '/')) {
      return filePath.slice(b.length + 1);
    }
  }
  return filePath;
};

console.log(`\n=== Relatório downloads — ${bases.join(' + ')} ===\n`);
console.log(`Total de arquivos (xml/pdf/zip/xls): ${files.length}`);
console.log(`Modificados desde 01/09/2026: ${recent.length}\n`);

const byConvenio = {};
for (const f of recent) {
  const rel = relFromBase(f.path);
  const conv = rel.split(/[/\\]/)[0] || '(raiz)';
  byConvenio[conv] = (byConvenio[conv] || 0) + 1;
}

console.log('Por convênio (arquivos recentes):');
for (const [k, v] of Object.entries(byConvenio).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k}: ${v}`);
}

console.log('\nÚltimos 40 arquivos (data modificação):');
for (const f of recent.slice(0, 40)) {
  const rel = relFromBase(f.path);
  console.log(`  ${f.mtime.toISOString().slice(0, 19)} | ${(f.size / 1024).toFixed(1)} KB | ${rel}`);
}
