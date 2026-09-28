/**
 * Move downloads de dentro de cada automação para Arquivos_Dowloads_Clínicas/{Clínica}/{Operadora}/…
 *
 * Uso:
 *   node scripts/migrar-downloads-para-clinicas.js           # executa
 *   node scripts/migrar-downloads-para-clinicas.js --dry-run # só mostra
 */
const fs = require('fs');
const path = require('path');
const { getClinicasRoot, getRepoRoot } = require('../lib/clinicaDownloads.js');
const { sanitizeClinicaName } = require('../lib/clinicaPortal.js');

const dryRun = process.argv.includes('--dry-run');
const REPO = getRepoRoot();
const DEST_ROOT = getClinicasRoot();

/** Normaliza nomes de pasta intermediária (_novos, etc.) */
const CLINICA_ALIASES = {
  santacasacruzeiro_novos: 'Santa Casa de Cruzeiro',
  santacasacruzeiro: 'Santa Casa de Cruzeiro',
  gastroimagem_novos: 'GastroImagem',
  inep: 'INEP',
  prontobaby: 'Pronto Baby',
};

function normalizarClinica(nome) {
  const key = String(nome || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (CLINICA_ALIASES[key]) return CLINICA_ALIASES[key];
  return sanitizeClinicaName(nome);
}

function inferirOperadora(segmentos, robotDir) {
  const joined = segmentos.join('/').toLowerCase();
  const known = [
    'Bradesco',
    'Mediservice',
    'Petrobras',
    'Cassi',
    'Sulamerica',
    'SulAmérica',
    'Porto',
    'Porto Seguro',
    'Amil',
    'Economus',
    'Cabesp',
    'Hapvida',
    'Unimed',
    'Assefaz',
    'Gama',
    'INB',
    'Plano_Medico_INB',
    'IAMSPE',
    'Funcesp',
    'Integral',
    'Silvestre',
    'TOTVS',
    'Leve',
    'Assim',
    'Real Grandeza',
    'Unafisco',
    'BNDES',
    'Caberj',
    'Camperj',
    'Policlin',
    'São Francisco',
  ];
  for (const k of known) {
    if (joined.includes(k.toLowerCase().replace(/\s/g, '')) || joined.includes(k.toLowerCase())) {
      if (k === 'Plano_Medico_INB') return 'INB';
      if (k === 'SulAmérica') return 'Sulamerica';
      return k;
    }
  }
  const base = path.basename(robotDir);
  if (/bradesco/i.test(base)) return 'Bradesco';
  if (/mediservice/i.test(base)) return 'Mediservice';
  if (/petrobras/i.test(base)) return 'Petrobras';
  if (/cassi/i.test(base)) return 'Cassi';
  if (/sulamerica/i.test(base)) return 'Sulamerica';
  if (/porto/i.test(base)) return 'Porto Seguro';
  if (/amil/i.test(base)) return 'Amil';
  if (/economus/i.test(base)) return 'Economus';
  if (/cabesp/i.test(base)) return 'Cabesp';
  if (/feegow/i.test(base)) return 'Feegow';
  return sanitizeClinicaName(segmentos.find((s) => !/^(xml|analise|pagamento|arquivo|demonstrativo)/i.test(s)) || 'Outros');
}

function listarDownloadsDirs(dir, acc = [], depth = 0) {
  if (depth > 8) return acc;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entries) {
    if (
      e.name === 'node_modules' ||
      e.name === '.git' ||
      e.name === 'Clinicas' ||
      e.name.startsWith('Arquivos_Dowloads')
    ) {
      continue;
    }
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'downloads') acc.push(full);
      else listarDownloadsDirs(full, acc, depth + 1);
    }
  }
  return acc;
}

function ensureDirSafe(dir) {
  if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) {
    const bak = `${dir}.bak-${Date.now()}`;
    fs.renameSync(dir, bak);
  }
  fs.mkdirSync(dir, { recursive: true });
}

function destinoRelativo(downloadsRoot, filePath) {
  const rel = path.relative(downloadsRoot, filePath);
  const parts = rel.split(path.sep);
  if (parts.length === 0) return null;

  const robotDir = path.basename(path.dirname(downloadsRoot));
  let clinica;
  let rest;

  if (/(_novos)$/i.test(parts[0]) && parts.length >= 2) {
    clinica = normalizarClinica(parts[1]);
    rest = parts.slice(2);
  } else if (parts.length >= 2 && /^(xml|xml-demonstrativo|analise|pagamento|arquivo)$/i.test(parts[0])) {
    clinica = normalizarClinica(parts[1]);
    rest = parts.slice(2);
  } else {
    clinica = normalizarClinica(parts[0]);
    rest = parts.slice(1);
  }

  if (/^mediservice\s*\(/i.test(rest[0] || '')) {
    const m = rest[0].match(/Mediservice\s*\(([^)]+)\)/i);
    if (m) clinica = normalizarClinica(m[1]);
    rest = rest.slice(1);
  }
  if (/^bradesco\s*\(/i.test(rest[0] || '')) {
    const m = rest[0].match(/\(([^)]+)\)/);
    if (m && /^(PB|IEP|CPL|HOME|BARRA|PROSIL|C24H)$/i.test(m[1])) {
      clinica = 'Pronto Baby';
    }
    rest = rest.slice(1);
  }

  const operadora = inferirOperadora(rest.length ? rest : [robotDir], path.dirname(downloadsRoot));
  let sub = [...rest];
  if (sub[0] && new RegExp(`^${operadora.replace(/\s/g, '')}`, 'i').test(sub[0].replace(/\s/g, ''))) {
    sub = sub.slice(1);
  }
  if (/^xml-demonstrativo$/i.test(parts[0])) {
    sub = ['Demonstrativo de Pagamento', ...sub];
  } else if (/^xml$/i.test(parts[0])) {
    sub = ['Demonstrativo de Análise de Contas', ...sub];
  }

  return path.join(DEST_ROOT, clinica, operadora, ...sub);
}

function moverArvore(downloadsRoot) {
  let moved = 0;
  let skipped = 0;
  const stack = [downloadsRoot];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile()) {
        const dest = destinoRelativo(downloadsRoot, full);
        if (!dest) {
          skipped++;
          continue;
        }
        const destDir = path.dirname(dest);
        if (dryRun) {
          console.log(`[dry-run] ${full}\n        -> ${dest}`);
        } else {
          ensureDirSafe(destDir);
          if (fs.existsSync(dest)) {
            const ext = path.extname(dest);
            const base = path.basename(dest, ext);
            let alt = path.join(destDir, `${base}_dup${Date.now()}${ext}`);
            fs.renameSync(full, alt);
          } else {
            fs.renameSync(full, dest);
          }
        }
        moved++;
      }
    }
  }
  return { moved, skipped };
}

function main() {
  console.log(`Destino: ${DEST_ROOT}`);
  console.log(dryRun ? 'Modo: dry-run' : 'Modo: mover arquivos');
  const dirs = listarDownloadsDirs(REPO);
  console.log(`Pastas downloads encontradas: ${dirs.length}`);
  let total = 0;
  for (const d of dirs) {
    console.log(`\n📂 ${path.relative(REPO, d)}`);
    const { moved, skipped } = moverArvore(d);
    total += moved;
    console.log(`   ${moved} arquivo(s)${skipped ? `, ${skipped} ignorado(s)` : ''}`);
  }
  console.log(`\n✅ Total: ${total} arquivo(s) ${dryRun ? 'seriam movidos' : 'movidos'}.`);
}

main();
