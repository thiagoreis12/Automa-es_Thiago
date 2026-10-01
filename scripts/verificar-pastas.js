/**
 * Mostra, sem baixar nada, onde cada automação vai gravar os arquivos
 * (usa o .env e o companies.local.json de cada robô).
 *   node scripts/verificar-pastas.js
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const LIB = path.join(REPO, 'lib', 'clinicaDownloads.js');

/** Robôs JS cujo config.js exporta pastaDemonstrativo(tipo) */
const JS_CONFIG = {
  SaoFranciscoVida: ['Pagamento', 'AnaliseContas'],
  Caberj: ['Pagamento', 'AnaliseConta'],
  Assefaz: ['Pagamento', 'AnaliseContas'],
  'Unimed-SJC': [undefined],
  'BNDES-FAPES': [['BNDES', 'Pagamento'], ['BNDES', 'Contas']],
  RealGrandeza: ['Pagamento', 'AnaliseContas'],
  IntegralSaude: ['Pagamento', 'AnaliseConta'],
  UnimedFluminense: ['Pagamento', 'AnaliseContas'],
  Unafisco: ['Pagamento', 'AnaliseContas'],
  Camperj: ['Pagamento', 'ContaMedica'],
  Policlin: ['Pagamento', 'AnaliseContas'],
  'Petrobras-DC&DP': [undefined],
  'Unimed-Demonstrativo': ['pagamento', 'analise'],
  Hapvida: ['pagamento', 'conta'],
  Hapvida_GNDI: ['pagamento', 'conta'],
  Camarj_DP: [undefined],
  Life_Empresarial: ['Analise', 'Pagamento'],
  'TOTVS-Faturamento': [undefined],
  'Silvestre-Faturamento': [undefined],
};

/** Robôs TS/multi-empresa: [convênio, tipos, usa unidade?] — simulados via lib com o .env/JSON do robô */
const TS_ROBOS = {
  'Bradesco-Recebimento': ['Bradesco', ['conta', 'pagamento']],
  'Cassi-Recebimento': ['Cassi', ['conta', 'pagamento']],
  'Sulamerica-Recebimento': ['SulAmérica', ['conta', 'pagamento']],
  'Santa-Casa-SJC': ['Santa Casa SJC', ['pagamento']],
  'gama-bot': ['Gama', ['conta', 'pagamento']],
  'Klini_Recebimento': ['Klini', ['conta', 'pagamento']],
  'Assim-Recebimento': ['Assim', ['conta']],
  'LeveSaude-Recebimento': ['Leve Saúde', ['pagamento']],
  'Funcesp-Vivest': ['Funcesp Vivest', ['pagamento']],
  'PortoSeguro-Recebimento': ['Porto Seguro', ['conta', 'pagamento']],
  'Mediservice-Recebimento': ['Mediservice', ['conta', 'pagamento']],
  Cabesp: ['Cabesp', ['conta', 'pagamento']],
  Plano_Medico_INB: ['Plano Médico INB', ['conta', 'pagamento']],
  'Portal-Cas': ['Portal Cas', ['conta', 'pagamento']],
  Economus: ['{operadora do portal}', ['conta', 'pagamento']],
  'Postal_Saúde': ['{operadora do portal}', ['conta', 'pagamento']],
  'Sagrada-Familia': ['Sagrada Família', ['pagamento']],
  'Orizon-Faturamento': ['{operadora do lote}', ['faturamento']],
};

function rel(p) {
  return path.relative(REPO, p).replace(/\\/g, '/');
}

function rodar(dir, code) {
  const r = spawnSync(process.execPath, ['-e', code], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, DOWNLOADS_DIR: '', CLINICAS_ROOT: '', SUBCLINICA: '', CLINICA: '', CLINICA_PASTA: '' },
    timeout: 20000,
  });
  return (r.stdout || '').trim() || `ERRO: ${(r.stderr || '').trim().split('\n').slice(-3).join(' | ')}`;
}

const envLoader = `
  const fs=require('fs');
  if (fs.existsSync('.env')) for (const l of fs.readFileSync('.env','utf8').split(/\\r?\\n/)) {
    const m=l.match(/^\\s*([A-Z_][A-Z0-9_]*)\\s*=\\s*(.*)$/); if(!m) continue;
    let v=m[2].trim().replace(/^['"]|['"]$/g,''); if(!process.env[m[1]]) process.env[m[1]]=v;
  }`;

console.log('=== Robôs JS (config.js real) ===');
for (const [robo, tipos] of Object.entries(JS_CONFIG)) {
  const dir = path.join(REPO, robo);
  if (!fs.existsSync(path.join(dir, 'config.js'))) continue;
  const code = `${envLoader}
    const c=require('./config.js'); const f=c.pastaDemonstrativo||c.getPastaSaida;
    const out=${JSON.stringify(tipos)}.map(t=>Array.isArray(t)?f(...t):f(t===null?undefined:t));
    const path=require('path'); console.log([...new Set(out)].map(p=>path.relative(${JSON.stringify(REPO)},p).replace(/\\\\/g,'/')).join('\\n      '));`;
  console.log(`${robo}:\n      ${rodar(dir, code)}`);
}

console.log('\n=== Robôs TS / multi-empresa (simulação com .env + companies.local.json) ===');
for (const [robo, [convenio, tipos]] of Object.entries(TS_ROBOS)) {
  const dir = path.join(REPO, robo);
  if (!fs.existsSync(dir)) continue;
  const code = `${envLoader}
    const lib=require(${JSON.stringify(LIB)}); const path=require('path');
    let nomes=[];
    for (const n of ['companies.local.json','empresas.local.json']) { if (fs.existsSync(n)) { try { const j=JSON.parse(fs.readFileSync(n,'utf8').replace(/^\\uFEFF/,'')); const a=Array.isArray(j)?j:(j.companies||[j]); nomes=a.map(e=>e.name||e.id).filter(Boolean); } catch{} break; } }
    if (!nomes.length) nomes=[process.env.CLINICA||process.env.CLINIC_NAME||'(sem empresa)'];
    const linhas=new Set();
    for (const nome of nomes) {
      const {clinica, subclinica}=lib.resolveEmpresa(nome);
      for (const t of ${JSON.stringify(tipos)}) {
        const p = t==='faturamento' ? lib.pathFaturamento(clinica, ${JSON.stringify(convenio)}, subclinica)
          : t==='pagamento' ? lib.pathDemonstrativoPagamento(clinica, ${JSON.stringify(convenio)}, subclinica)
          : lib.pathDemonstrativoConta(clinica, ${JSON.stringify(convenio)}, subclinica);
        linhas.add(path.relative(${JSON.stringify(REPO)}, p).replace(/\\\\/g,'/'));
      }
    }
    console.log([...linhas].join('\\n      '));`;
  console.log(`${robo}:\n      ${rodar(dir, code)}`);
}
