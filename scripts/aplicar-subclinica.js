/**
 * Insere o nível {Subclínica} (SUBCLINICA do .env) nos robôs JS que montam o caminho
 * manualmente: raiz / clínica / convênio / [subclínica] / demonstrativo.
 * Idempotente.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const ROBOS = [
  'SaoFranciscoVida', 'Caberj', 'Assefaz', 'Unimed-SJC', 'BNDES-FAPES', 'RealGrandeza',
  'IntegralSaude', 'UnimedFluminense', 'Unafisco', 'Camperj', 'Policlin', 'Petrobras-DC&DP',
];

for (const robo of ROBOS) {
  const file = path.join(REPO, robo, 'config.js');
  let src = fs.readFileSync(file, 'utf8');
  const antes = src;

  if (!src.includes('resolveSubclinica')) {
    // require em bloco: "  X,\n} = require(...clinicaDownloads.js'));"
    src = src.replace(
      /\n\} = require\(path\.join\(__dirname, '\.\.', 'lib', 'clinicaDownloads\.js'\)\);/,
      "\n  resolveSubclinica,\n} = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));"
    );
    // require em linha: "const { resolveDownloadsRoot } = require(...)"
    src = src.replace(
      /const \{ resolveDownloadsRoot \} = require\(path\.join\(__dirname, '\.\.', 'lib', 'clinicaDownloads\.js'\)\);/,
      "const { resolveDownloadsRoot, resolveSubclinica } = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));"
    );
  }

  // path.join(BASE, getClinica(), CONVENIO|NOME_CONVENIO|nomeOperadora, <tipo>)
  src = src.replace(
    /path\.join\((PASTA_SAIDA|PASTA_BASE), getClinica\(\), (CONVENIO|NOME_CONVENIO|nomeOperadora), (?!resolveSubclinica)/g,
    'path.join($1, getClinica(), $2, resolveSubclinica(), '
  );
  // Petrobras (override): getClinica(),\n 'Petrobras',\n PASTA_...
  src = src.replace(/(\n\s+)'Petrobras',(\n\s+)(PASTA_DEMONSTRATIVO_\w+)/g, "$1'Petrobras',$2resolveSubclinica(),$2$3");

  // joinClinica reaproveita a pasta já criada pelo operador (ex.: CLINICA=GastroImagem -> "Gastro imagem")
  src = src.replace(
    /path\.join\((PASTA_SAIDA|PASTA_BASE), getClinica\(\), (CONVENIO|NOME_CONVENIO|nomeOperadora), resolveSubclinica\(\), /g,
    'joinClinica($1, getClinica(), $2, resolveSubclinica(), '
  );
  if (src.includes('joinClinica(') && !/joinClinica[,\s]*\}?\s*=?\s*require|\bjoinClinica,/.test(src)) {
    src = src
      .replace(/\n  resolveSubclinica,\n\} = require\(/, '\n  resolveSubclinica,\n  joinClinica,\n} = require(')
      .replace('{ resolveDownloadsRoot, resolveSubclinica }', '{ resolveDownloadsRoot, resolveSubclinica, joinClinica }');
  }

  if (src !== antes) {
    fs.writeFileSync(file, src);
    console.log('ok      ', robo);
  } else {
    console.log('SEM MUDANCA', robo);
  }
}
