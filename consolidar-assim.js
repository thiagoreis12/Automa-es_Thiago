const fs = require('fs');
const path = require('path');

const ROOT = 'C:\\Users\\Hp\\Documents\\Automações_Thiago';
const OUT = path.join(ROOT, 'Pronto Baby');
const ANA = 'Demonstrativo de Analise de Conta';

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }

function copyAllFiles(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isFile()) {
      ensureDir(destDir);
      let finalDest = path.join(destDir, entry.name);
      let i = 1;
      while (fs.existsSync(finalDest)) {
        const ext = path.extname(entry.name);
        const base = path.basename(entry.name, ext);
        finalDest = path.join(destDir, `${base}_dup${i}${ext}`);
        i++;
      }
      fs.copyFileSync(path.join(srcDir, entry.name), finalDest);
      count++;
    }
  }
  return count;
}

const base = path.join(ROOT, 'Assim-Recebimento', 'downloads');
const map = {
  'PRONTOBABY HOSPITAL DA CRIANCA LTDA': 'PB',
  'PRONTOBABY - REMOCAO': 'REM',
  'IPANEMA-SERVICOS DE ASSIST.MEDICO': 'CPL',
  'IEP - INSTITUTO DE ESPECIALIDADES PEDIATRICAS': 'IEP',
  'CLINICA PEDIATRICA DA BARRA': 'BARRA',
  'ASSIM (PROSIL)': 'PROSIL',
  'ASSIM (CPL FILIAL)': 'CPL FILIAL',
  'ASSIM (HC-PB)': 'HC-PB',
  'ASSIM (HC/PB)': 'HC-PB',
  // PB2 (credenciado 5664) fica de fora — identidade nao confirmada pelo usuario
};

const results = [];
for (const [srcName, clinica] of Object.entries(map)) {
  const n = copyAllFiles(path.join(base, srcName), path.join(OUT, 'Assim', clinica, ANA));
  if (n > 0 || fs.existsSync(path.join(base, srcName))) {
    results.push({ clinica, n });
  }
}

console.log('Clinica\t\tArquivos (Analise de Conta)');
for (const r of results) console.log(`${r.clinica}\t\t${r.n}`);
console.log('\nTOTAL:', results.reduce((a, r) => a + r.n, 0));
