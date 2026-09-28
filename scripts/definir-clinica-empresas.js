/**
 * Adiciona "clinica" (e "subclinica" quando a rede tem unidades) em cada empresa dos
 * companies.local.json dos robôs multi-empresa, para seguir a estrutura
 * Arquivos_Dowloads_Clínicas/{Clínica}/{Convênio}/[{Subclínica}/]Demonstrativo...
 * Não altera credenciais. Idempotente.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');

/** nome da empresa no JSON -> [clinica, subclinica?] */
const MAPA = {
  'Santa Casa de Cruzeiro': ['Santa Casa de Cruzeiro'],
  'INEP Instituto': ['Inep'],
  'Bradesco (PB)': ['Pronto Baby'],
  'Mediservice (Santa Casa de Cruzeiro)': ['Santa Casa de Cruzeiro'],
  'Bco do Brasil / CASSI (PB)': ['Pronto Baby', 'PB'],
  'Bco do Brasil / CASSI (CPL)': ['Pronto Baby', 'CPL'],
  'Bco do Brasil / CASSI (IEP)': ['Pronto Baby', 'IEP'],
  'Bco do Brasil / CASSI (C24H)': ['Pronto Baby', '24h'],
  'Bco do Brasil / CASSI (PROSIL)': ['Pronto Baby', 'PROSIL'],
};

/** robô -> { id da empresa -> [clinica, subclinica?] } (quando o nome não é único entre robôs) */
const POR_ID = {
  'Klini-Recebimento': { prontobaby: ['Pronto Baby'] },
  'Recebimento-Klini_V2': {
    prontobaby: ['Pronto Baby'],
    c24hs: ['Pronto Baby', '24h'],
    cpl: ['Pronto Baby', 'CPL'],
    prosil: ['Pronto Baby', 'PROSIL'],
  },
  'Assim-Recebimento': { prontobaby: ['Pronto Baby'] },
  'LeveSaude-Recebimento': {
    pb: ['Pronto Baby', 'PB'],
    cpl: ['Pronto Baby', 'CPL'],
    'cpl-filial': ['Pronto Baby', 'CPL Filial'],
    prosil: ['Pronto Baby', 'PROSIL'],
    iep: ['Pronto Baby', 'IEP'],
    c24h: ['Pronto Baby', '24h'],
    barra: ['Pronto Baby', 'Barra'],
  },
  'Orizon-Faturamento': {
    PB: ['Pronto Baby', 'PB'],
    BARRA: ['Pronto Baby', 'Barra'],
    CPL: ['Pronto Baby', 'CPL'],
    PROSIL: ['Pronto Baby', 'PROSIL'],
    C24H: ['Pronto Baby', '24h'],
    HOMEBABY: ['Pronto Baby', 'Home'],
    IEP: ['Pronto Baby', 'IEP'],
  },
  'Funcesp-Vivest': { 'santa-casa': ['Santa Casa de Ourinhos'] },
  'Sagrada-Familia': {
    'sagrada-familia-osasco': ['DIMEG', 'Osasco'],
    'sagrada-familia-itapevi': ['DIMEG', 'Itapevi'],
  },
};

const ROBOS = [
  'Bradesco-Recebimento', 'Cassi-Recebimento', 'Sulamerica-Recebimento', 'Santa-Casa-SJC', 'gama-bot',
  ...Object.keys(POR_ID),
];

for (const robo of ROBOS) {
  const file = path.join(REPO, robo, 'companies.local.json');
  if (!fs.existsSync(file)) {
    console.log('sem arquivo', robo);
    continue;
  }
  const texto = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const raw = JSON.parse(texto);
  const lista = Array.isArray(raw) ? raw : raw.companies || [raw];
  const feitos = [];
  for (const emp of lista) {
    const alvo = (POR_ID[robo] && POR_ID[robo][emp.id]) || MAPA[emp.name];
    if (!alvo) continue;
    const [clinica, subclinica] = alvo;
    emp.clinica = clinica;
    if (subclinica) emp.subclinica = subclinica;
    else delete emp.subclinica;
    feitos.push(`${emp.name || emp.id} -> ${clinica}${subclinica ? ' / ' + subclinica : ''}`);
  }
  fs.writeFileSync(file, JSON.stringify(raw, null, 2) + '\n');
  console.log(`${robo}:\n   ${feitos.join('\n   ') || '(nada mapeado)'}`);
}
