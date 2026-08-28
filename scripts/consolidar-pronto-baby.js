/**
 * Organiza downloads novos da Pronto Baby (Jul-Ago/2026) em:
 *   Pronto Baby/{Convenio}/{Unidade}/Demonstrativo de Pagamento|Analise de Conta/
 *
 * Origem: Pronto Baby/downloads/{Bot}/ (staging — somente esta execucao).
 * Uso: node scripts/consolidar-pronto-baby.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const STAGING = path.join(ROOT, 'Pronto Baby', 'downloads');
const OUT = path.join(ROOT, 'Pronto Baby');

const PAG = 'Demonstrativo de Pagamento';
const ANA = 'Demonstrativo de Analise de Conta';

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function copyAllFiles(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0;
  let count = 0;
  const stack = [srcDir];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else {
        ensureDir(destDir);
        let finalDest = path.join(destDir, entry.name);
        let i = 1;
        while (fs.existsSync(finalDest)) {
          const ext = path.extname(entry.name);
          const base = path.basename(entry.name, ext);
          finalDest = path.join(destDir, `${base}_dup${i}${ext}`);
          i++;
        }
        fs.copyFileSync(full, finalDest);
        count++;
      }
    }
  }
  return count;
}

function copyFilesByPredicate(srcDir, destDir, predicate) {
  if (!fs.existsSync(srcDir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isFile() && predicate(entry.name)) {
      ensureDir(destDir);
      fs.copyFileSync(path.join(srcDir, entry.name), path.join(destDir, entry.name));
      count++;
    }
  }
  return count;
}

function walkDirs(base, fn) {
  if (!fs.existsSync(base)) return;
  const stack = [base];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      fn(full, entry.name, dir);
      stack.push(full);
    }
  }
}

/** "Pronto Baby (PB)" -> "PB", "Pronto Baby (CPL Filial)" -> "CPL Filial" */
function unitFromFolder(name) {
  const m = String(name).match(/Pronto\s*Baby\s*\(([^)]+)\)/i);
  if (m) return m[1].trim().toUpperCase();
  if (/^Pronto\s*Baby/i.test(name)) return 'PB';
  return null;
}

const results = [];
function report(convenio, unit, tipo, n) {
  if (n > 0) results.push({ convenio, unit, tipo, n });
}

if (!fs.existsSync(STAGING)) {
  console.log('Nada para consolidar — pasta ausente:', STAGING);
  process.exit(0);
}

// ---------- BRADESCO ----------
{
  const base = path.join(STAGING, 'Bradesco-Recebimento');
  for (const sub of ['XML', 'XML-Demonstrativo']) {
    const tipo = sub === 'XML' ? ANA : PAG;
    const dir = path.join(base, sub);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
      const unit = unitFromFolder(name);
      if (!unit) continue;
      report('Bradesco', unit, tipo === ANA ? 'Analise' : 'Pagamento', copyAllFiles(path.join(dir, name), path.join(OUT, 'Bradesco', unit, tipo)));
    }
  }
}

// ---------- CASSI ----------
{
  const base = path.join(STAGING, 'Cassi-Recebimento');
  if (fs.existsSync(base)) {
  for (const name of fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    if (!['Analise', 'Pagamento', 'Arquivo'].includes(name)) continue;
    const tipoDir = path.join(base, name);
    for (const emp of fs.readdirSync(tipoDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
      const unit = unitFromFolder(emp);
      if (!unit) continue;
      if (name === 'Pagamento') {
        report('Cassi', unit, 'Pagamento', copyAllFiles(path.join(tipoDir, emp), path.join(OUT, 'Cassi', unit, PAG)));
      } else {
        report('Cassi', unit, 'Analise', copyAllFiles(path.join(tipoDir, emp), path.join(OUT, 'Cassi', unit, ANA)));
      }
    }
  }
  }
}

// ---------- ASSIM (XML + XLSX na pasta da empresa) ----------
{
  const base = path.join(STAGING, 'Assim-Recebimento');
  if (fs.existsSync(base)) {
    for (const name of fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
      const unit = unitFromFolder(name);
      if (!unit) continue;
      report('Assim', unit, 'Analise', copyFilesByPredicate(path.join(base, name), path.join(OUT, 'Assim', unit, ANA), (n) => /\.xml$/i.test(n)));
    }
  }
}

// ---------- MEDISERVICE ----------
{
  const base = path.join(STAGING, 'Mediservice-Recebimento');
  if (fs.existsSync(base)) {
    for (const name of fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
      const unit = unitFromFolder(name);
      if (!unit) continue;
      report('Mediservice', unit, 'Analise', copyAllFiles(path.join(base, name, 'Analise'), path.join(OUT, 'Mediservice', unit, ANA)));
      report('Mediservice', unit, 'Pagamento', copyAllFiles(path.join(base, name, 'Pagamento'), path.join(OUT, 'Mediservice', unit, PAG)));
    }
  }
}

// ---------- PORTO SEGURO ----------
{
  const base = path.join(STAGING, 'PortoSeguro-Recebimento');
  if (fs.existsSync(base)) {
    for (const name of fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
      const unit = unitFromFolder(name);
      if (!unit) continue;
      const dir = path.join(base, name);
      report('Porto Seguro', unit, 'Analise', copyFilesByPredicate(dir, path.join(OUT, 'Porto Seguro', unit, ANA), (n) => n.startsWith('analise_conta_') || /\.xml$/i.test(n)));
      report('Porto Seguro', unit, 'Pagamento', copyAllFiles(path.join(dir, 'Pagamento'), path.join(OUT, 'Porto Seguro', unit, PAG)));
    }
  }
}

// ---------- SULAMERICA (downloads/data/empresa/) ----------
{
  const base = path.join(STAGING, 'Sulamerica-Recebimento');
  if (fs.existsSync(base)) {
    walkDirs(base, (full, name) => {
      const unit = unitFromFolder(name);
      if (!unit) return;
      report('Sulamerica', unit, 'Analise', copyFilesByPredicate(full, path.join(OUT, 'Sulamerica', unit, ANA), (n) => n.startsWith('DC_')));
      report('Sulamerica', unit, 'Pagamento', copyFilesByPredicate(full, path.join(OUT, 'Sulamerica', unit, PAG), (n) => n.startsWith('DP_')));
    });
  }
}

// ---------- KLINI (downloads/{periodo}/{prestador}/analise|pagamento) ----------
{
  const base = path.join(STAGING, 'Klini-Recebimento');
  if (fs.existsSync(base)) {
    walkDirs(base, (full, name, parent) => {
      if (name !== 'analise' && name !== 'pagamento') return;
      const prestadorDir = parent;
      const prestadorName = path.basename(prestadorDir);
      const periodoParent = path.dirname(prestadorDir);
      if (path.basename(periodoParent) === 'Klini-Recebimento') return;
      let unit = unitFromFolder(prestadorName);
      if (!unit && /prontobaby|hospital.*crianca/i.test(prestadorName)) unit = 'PB';
      if (!unit && /iep/i.test(prestadorName)) unit = 'IEP';
      if (!unit && /cpl|ipanema/i.test(prestadorName)) unit = 'CPL';
      if (!unit && /prosil/i.test(prestadorName)) unit = 'PROSIL';
      if (!unit && /24|aica|c24/i.test(prestadorName)) unit = 'C24H';
      if (!unit) return;
      const dest = path.join(OUT, 'Klini', unit, name === 'analise' ? ANA : PAG);
      report('Klini', unit, name === 'analise' ? 'Analise' : 'Pagamento', copyAllFiles(full, dest));
    });
  }
}

// ---------- LEVE SAUDE (downloads/{acesso}/{convenio}/...) ----------
{
  const base = path.join(STAGING, 'LeveSaude-Recebimento');
  if (fs.existsSync(base)) {
    for (const name of fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
      const unit = unitFromFolder(name);
      if (!unit) continue;
      const convDir = path.join(base, name, 'Leve Saúde', 'Leve Saude');
      const altDir = fs.existsSync(convDir) ? convDir : path.join(base, name, 'Leve Saúde');
      for (const sub of ['analise', 'pagamento']) {
        if (!fs.existsSync(path.join(altDir, sub)) && !fs.existsSync(path.join(base, name, sub))) continue;
        const src = fs.existsSync(path.join(altDir, sub)) ? path.join(altDir, sub) : path.join(base, name, sub);
        const dest = path.join(OUT, 'Leve Saude', unit, sub === 'analise' ? ANA : PAG);
        report('Leve Saude', unit, sub === 'analise' ? 'Analise' : 'Pagamento', copyAllFiles(src, dest));
      }
    }
  }
}

// ---------- AMIL ----------
{
  const base = path.join(STAGING, 'Amil-Automação');
  if (fs.existsSync(base)) {
    walkDirs(base, (full, name) => {
      if (name !== 'Demonstrativo de Conta' && name !== 'Demonstrativo de Pagamento') return;
      const tipo = name === 'Demonstrativo de Conta' ? ANA : PAG;
      const amilDir = path.join(path.dirname(full), '..');
      let unit = 'TODOS';
      const parts = full.split(path.sep);
      const pbIdx = parts.findIndex((p) => /Pronto Baby/i.test(p));
      if (pbIdx >= 0 && parts[pbIdx + 1]) {
        const m = parts.slice(pbIdx).join(' ').match(/\(([^)]+)\)/);
        if (m) unit = m[1].trim().toUpperCase();
      }
      report('Amil', unit, tipo === ANA ? 'Analise' : 'Pagamento', copyAllFiles(full, path.join(OUT, 'Amil', unit, tipo)));
    });
  }
}

console.log('\n=== Consolidacao Pronto Baby ===');
console.log('Origem:', STAGING);
console.log('Destino:', OUT);
console.log('\nConvenio\tUnidade\tTipo\tArquivos');
for (const r of results) {
  console.log(`${r.convenio}\t${r.unit}\t${r.tipo}\t${r.n}`);
}
const total = results.reduce((a, r) => a + r.n, 0);
console.log('\nTOTAL:', total, 'arquivo(s)');
