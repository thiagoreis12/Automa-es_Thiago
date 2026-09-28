/**
 * Desativa DOWNLOADS_DIR (layout legado dentro da automação) nos .env, para os robôs
 * gravarem em Arquivos_Dowloads_Clínicas/{Clínica}/{Convênio}/... A linha original fica
 * comentada. Onde o robô não sabe a clínica sozinho, define CLINICA. Idempotente.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');

/** robô -> CLINICA a garantir (null = clínica vem do companies/clinics JSON ou já está no .env) */
const ROBOS = {
  'Amil-Automação': null,
  Amil_Faturamentos: null,
  'Bradesco-Recebimento': null,
  Cabesp: null,
  'Cassi-Recebimento': null,
  Economus: 'Santa Casa de Cruzeiro',
  'Feegow-Faturamento': 'Inep',
  'gama-bot': null,
  Plano_Medico_INB: null,
  'PortoSeguro-Recebimento': 'Santa Casa de Cruzeiro',
  'Santa-Casa-SJC': null,
  'Sulamerica-Recebimento': null,
  Assefaz: null,
  Caberj: null,
  Camperj: null,
  Hapvida: null,
  Hapvida_GNDI: null,
  IntegralSaude: null,
  Policlin: null,
  RealGrandeza: null,
  SaoFranciscoVida: null,
  Unafisco: null,
  'Unimed-Demonstrativo': null,
  'Unimed-SJC': null,
  UnimedFluminense: null,
};

/** DOWNLOADS_DIR e overrides XXX_PASTA_SAIDA que apontam para downloads/ dentro da automação */
const LEGADO = /^\s*(DOWNLOADS_DIR|\w*PASTA_SAIDA)\s*=/;

for (const [robo, clinica] of Object.entries(ROBOS)) {
  const file = path.join(REPO, robo, '.env');
  if (!fs.existsSync(file)) {
    console.log('sem .env  ', robo);
    continue;
  }
  const original = fs.readFileSync(file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  let linhas = original.split(/\r?\n/);

  linhas = linhas.map((l) =>
    LEGADO.test(l)
      ? `# ${l.trim()}  (desativado: padrão Arquivos_Dowloads_Clínicas/{Clínica}/{Convênio})`
      : l
  );

  if (clinica && !linhas.some((l) => /^\s*CLINICA\s*=/.test(l))) {
    while (linhas.length && linhas[linhas.length - 1] === '') linhas.pop();
    linhas.push('', '# Pasta da clínica em Arquivos_Dowloads_Clínicas', `CLINICA=${clinica}`, '');
  }

  const novo = linhas.join(eol);
  if (novo !== original) {
    fs.writeFileSync(file, novo);
    console.log('ok        ', robo, clinica ? `(CLINICA=${clinica})` : '');
  } else {
    console.log('sem mudança', robo);
  }
}
