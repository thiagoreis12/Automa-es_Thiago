const fs = require('fs');
const path = require('path');

const ROOT = 'C:\\Users\\Hp\\Documents\\Automações_Thiago';
const OUT = path.join(ROOT, 'Pronto Baby');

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
function report(convenio, clinica, tipo, n) { results.push({ convenio, clinica, tipo, n }); }

// ---------- BRADESCO ----------
{
  const base = path.join(ROOT, 'Recebimento-Bradesco', 'downloads');
  const map = { 'Bradesco (PB)': 'PB', 'Bradesco (IEP)': 'IEP', 'Bradesco (CPL)': 'CPL', 'Bradesco (HOME)': 'HOME' };
  for (const [srcName, clinica] of Object.entries(map)) {
    report('Bradesco', clinica, 'Analise', copyAllFiles(path.join(base, 'XML', srcName), path.join(OUT, 'Bradesco', clinica, ANA)));
    report('Bradesco', clinica, 'Pagamento', copyAllFiles(path.join(base, 'XML-Demonstrativo', srcName), path.join(OUT, 'Bradesco', clinica, PAG)));
  }
}

// ---------- CASSI ----------
{
  const base = path.join(ROOT, 'Recebimento-Cassi', 'downloads');
  const map = {
    'Bco do Brasil - CASSI (PB)': 'PB',
    'Bco do Brasil - CASSI (CPL)': 'CPL',
    'Bco do Brasil - CASSI (IEP)': 'IEP',
    'Bco do Brasil - CASSI (C24H)': 'C24H',
    'Bco do Brasil - CASSI (PROSIL)': 'PROSIL',
  };
  for (const [srcName, clinica] of Object.entries(map)) {
    let anaN = copyAllFiles(path.join(base, 'Analise', srcName), path.join(OUT, 'Cassi', clinica, ANA));
    anaN += copyAllFiles(path.join(base, 'Arquivo', srcName), path.join(OUT, 'Cassi', clinica, ANA));
    report('Cassi', clinica, 'Analise', anaN);
    report('Cassi', clinica, 'Pagamento', copyAllFiles(path.join(base, 'Pagamento', srcName), path.join(OUT, 'Cassi', clinica, PAG)));
  }
}

// ---------- KLINI ----------
{
  const base = path.join(ROOT, 'Recebimento-Klini', 'downloads', '01-2025_a_07-2026');
  const map = {
    'Prontobaby Hospital Da Crianca Ltda': 'PB',
    'Iep Instituto De Especialidades Pediatricas Ltda': 'IEP',
    'Crianca 24 Horas Atendimento Integrado A Crianca E Ao Adolescente Ltda': 'C24H',
    'Ipanema Servicos De Assistencia Medico Cirurgica Infantil Ltda': 'CPL',
    'Prosil Clinica Medica Infantil Da Leopoldina Ltda': 'PROSIL',
  };
  for (const [srcName, clinica] of Object.entries(map)) {
    report('Klini', clinica, 'Analise', copyAllFiles(path.join(base, srcName, 'analise'), path.join(OUT, 'Klini', clinica, ANA)));
    report('Klini', clinica, 'Pagamento', copyAllFiles(path.join(base, srcName, 'pagamento'), path.join(OUT, 'Klini', clinica, PAG)));
  }
}

// ---------- LEVE SAUDE ----------
{
  const base = path.join(ROOT, 'Recebimento-LeveSaude', 'downloads', '01-01-2025_a_31-07-2026');
  const map = {
    'Leve Saude ( PB)': 'PB',
    'Leve Saude ( CPL)': 'CPL',
    'Leve Saude (CPL FILIAL)': 'CPL FILIAL',
    'Leve Saude ( PROSIL)': 'PROSIL',
    'Leve Saude ( IEP)': 'IEP',
    'Leve Saude ( C24H)': 'C24H',
    'Leve Saude (BARRA)': 'BARRA',
  };
  for (const [srcName, clinica] of Object.entries(map)) {
    report('Leve Saude', clinica, 'Analise', copyAllFiles(path.join(base, srcName, 'analise'), path.join(OUT, 'Leve Saude', clinica, ANA)));
    report('Leve Saude', clinica, 'Pagamento', copyAllFiles(path.join(base, srcName, 'pagamento'), path.join(OUT, 'Leve Saude', clinica, PAG)));
  }
}

// ---------- SULAMERICA ----------
{
  const base = path.join(ROOT, 'Recebimento-Sulamerica', 'downloads');
  const dateDirs = fs.existsSync(base) ? fs.readdirSync(base, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name) : [];
  const map = {
    'SUL AMÉRICA (PB)': 'PB',
    'SUL AMÉRICA (CPL)': 'CPL',
    'SUL AMÉRICA (IEP)': 'IEP',
    'SUL AMÉRICA (BARRA)': 'BARRA',
  };
  for (const [srcName, clinica] of Object.entries(map)) {
    let anaN = 0, pagN = 0;
    for (const dd of dateDirs) {
      const dir = path.join(base, dd, srcName);
      anaN += copyFilesByPredicate(dir, path.join(OUT, 'Sulamerica', clinica, ANA), (n) => n.startsWith('DC_'));
      pagN += copyFilesByPredicate(dir, path.join(OUT, 'Sulamerica', clinica, PAG), (n) => n.startsWith('DP_'));
      // Excel consolidado (cobre os dois tipos) -> copia nos dois
      anaN += copyFilesByPredicate(dir, path.join(OUT, 'Sulamerica', clinica, ANA), (n) => n.toLowerCase().endsWith('.xlsx'));
      copyFilesByPredicate(dir, path.join(OUT, 'Sulamerica', clinica, PAG), (n) => n.toLowerCase().endsWith('.xlsx'));
    }
    report('Sulamerica', clinica, 'Analise', anaN);
    report('Sulamerica', clinica, 'Pagamento', pagN);
  }
}

// ---------- PORTO SEGURO ----------
{
  const base = path.join(ROOT, 'Recebimento-PortoSeguro', 'downloads');
  const map = {
    'PRONTOBABY LTDA': 'PB',
    'IEP INSTITUTO DE ESPECIALIDADES PEDIATRICAS LTDA': 'IEP',
    'IPANEMA-SERVICO DE ASSIST. M. C. INFANTI': 'CPL',
    'PROSIL CLINICA MEDICA INFANTIL DA LEOPOLDINA LTDA': 'PROSIL',
    'CRIANCA 24 HS ATEND INT A CRIANCA E AO ADOLECENTE': 'C24H',
  };
  for (const [srcName, clinica] of Object.entries(map)) {
    const dir = path.join(base, srcName);
    report('Porto Seguro', clinica, 'Analise', copyFilesByPredicate(dir, path.join(OUT, 'Porto Seguro', clinica, ANA), (n) => n.startsWith('analise_conta_')));
    report('Porto Seguro', clinica, 'Pagamento', copyAllFiles(path.join(dir, 'Pagamento'), path.join(OUT, 'Porto Seguro', clinica, PAG)));
  }
}

// ---------- MEDISERVICE ----------
{
  const base = path.join(ROOT, 'Recebimento-Mediservice', 'downloads');
  const map = {
    'Mediservice (PB)': 'PB',
    'Mediservice (CPL)': 'CPL',
    'Mediservice (IEP)': 'IEP',
    'Mediservice (BARRA)': 'BARRA',
  };
  for (const [srcName, clinica] of Object.entries(map)) {
    report('Mediservice', clinica, 'Analise', copyAllFiles(path.join(base, srcName, 'Analise'), path.join(OUT, 'Mediservice', clinica, ANA)));
    report('Mediservice', clinica, 'Pagamento', copyAllFiles(path.join(base, srcName, 'Pagamento'), path.join(OUT, 'Mediservice', clinica, PAG)));
  }
}

console.log('Convenio\t\tClinica\t\tTipo\t\tArquivos');
for (const r of results) {
  console.log(`${r.convenio}\t\t${r.clinica}\t\t${r.tipo}\t\t${r.n}`);
}
const total = results.reduce((a, r) => a + r.n, 0);
console.log('\nTOTAL DE ARQUIVOS COPIADOS:', total);
