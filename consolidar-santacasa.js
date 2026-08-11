const fs = require('fs');
const path = require('path');

const ROOT = 'C:\\Users\\Hp\\Documents\\Automações_Thiago';
const OUT = path.join(ROOT, 'Santa Casa de Ourinhos');
const PAG = 'Demonstrativo de Pagamento';
const ANA = 'Demonstrativo de Analise de Conta';

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }

function copyAllFiles(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0;
  let count = 0;
  const stack = [srcDir];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else {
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

const results = [];
function report(convenio, tipo, n) { results.push({ convenio, tipo, n }); }

// ---------- CASSI ----------
{
  const base = path.join(ROOT, 'Cassi-Recebimento', 'downloads');
  const nome = 'CASSI (Santa Casa Ourinhos)';
  let anaN = copyAllFiles(path.join(base, 'Analise', nome), path.join(OUT, 'Cassi', ANA));
  anaN += copyAllFiles(path.join(base, 'Arquivo', nome), path.join(OUT, 'Cassi', ANA));
  report('Cassi', 'Analise', anaN);
  report('Cassi', 'Pagamento', copyAllFiles(path.join(base, 'Pagamento', nome), path.join(OUT, 'Cassi', PAG)));
}

// ---------- MEDISERVICE ----------
{
  const base = path.join(ROOT, 'Mediservice-Recebimento', 'downloads', 'Mediservice (Santa Casa Ourinhos)');
  report('Mediservice', 'Analise', copyAllFiles(path.join(base, 'Analise'), path.join(OUT, 'Mediservice', ANA)));
  report('Mediservice', 'Pagamento', copyAllFiles(path.join(base, 'Pagamento'), path.join(OUT, 'Mediservice', PAG)));
}

// ---------- HAPVIDA (so pagamento) ----------
{
  const base = path.join(ROOT, 'Hapvida-Demonstrativo', 'downloads');
  report('GNDI-Hapvida', 'Pagamento', copyAllFiles(base, path.join(OUT, 'GNDI-Hapvida', PAG)));
}

// ---------- UNIMED ----------
{
  const base = path.join(ROOT, 'Unimed-Demonstrativo', 'downloads');
  report('Unimed', 'Pagamento', copyFilesByPredicate(base, path.join(OUT, 'Unimed', PAG), (n) => n.includes('_PAG_')));
  report('Unimed', 'Analise', copyFilesByPredicate(base, path.join(OUT, 'Unimed', ANA), (n) => n.includes('_ANA_')));
}

// ---------- FUNCESP (so pagamento) ----------
{
  const base = path.join(ROOT, 'Funcesp-Vivest', 'downloads', 'Pagamento', 'Santa Casa Ourinhos');
  report('Funcesp', 'Pagamento', copyAllFiles(base, path.join(OUT, 'Funcesp', PAG)));
}

// ---------- BRADESCO (separa Saude x Operadora) ----------
{
  const base = path.join(ROOT, 'Bradesco-Recebimento', 'downloads');
  const nome = 'Bradesco (Santa Casa Ourinhos)';

  // Pagamento: o codigo da operadora ja esta no nome do arquivo (opXXXXXX)
  const pagDir = path.join(base, 'XML-Demonstrativo', nome);
  const pagSaudeN = copyFilesByPredicate(pagDir, path.join(OUT, 'Bradesco Saude', PAG), (n) => n.includes('_op005711'));
  const pagOperadoraN = copyFilesByPredicate(pagDir, path.join(OUT, 'Bradesco Operadora', PAG), (n) => n.includes('_op421715'));
  report('Bradesco Saude', 'Pagamento', pagSaudeN);
  report('Bradesco Operadora', 'Pagamento', pagOperadoraN);

  // Analise: precisa abrir o XML e ler <ans:registroANS> (nao esta no nome do arquivo)
  const anaDir = path.join(base, 'XML', nome);
  let anaSaudeN = 0, anaOperadoraN = 0, anaIndefinidoN = 0;
  if (fs.existsSync(anaDir)) {
    for (const entry of fs.readdirSync(anaDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const full = path.join(anaDir, entry.name);
      const conteudo = fs.readFileSync(full, 'utf-8');
      const m = conteudo.match(/<ans:registroANS>(\d+)<\/ans:registroANS>/);
      const destDir = m && m[1] === '005711'
        ? path.join(OUT, 'Bradesco Saude', ANA)
        : m && m[1] === '421715'
        ? path.join(OUT, 'Bradesco Operadora', ANA)
        : path.join(OUT, 'Bradesco (operadora nao identificada)', ANA);
      ensureDir(destDir);
      fs.copyFileSync(full, path.join(destDir, entry.name));
      if (m && m[1] === '005711') anaSaudeN++;
      else if (m && m[1] === '421715') anaOperadoraN++;
      else anaIndefinidoN++;
    }
  }
  report('Bradesco Saude', 'Analise', anaSaudeN);
  report('Bradesco Operadora', 'Analise', anaOperadoraN);
  if (anaIndefinidoN > 0) report('Bradesco (operadora nao identificada)', 'Analise', anaIndefinidoN);
}

console.log('Convenio\t\t\tTipo\t\tArquivos');
for (const r of results) console.log(`${r.convenio}\t\t\t${r.tipo}\t\t${r.n}`);
console.log('\nTOTAL:', results.reduce((a, r) => a + r.n, 0));
