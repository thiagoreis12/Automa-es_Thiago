const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

const configs = [
  ['Assefaz/config.js', 'facil'],
  ['RealGrandeza/config.js', 'facil'],
  ['Unafisco/config.js', 'facil'],
  ['BNDES-FAPES/config.js', 'conectasaude'],
  ['Caberj/config.js', 'auto'],
  ['Camperj/config.js', 'auto'],
  ['IntegralSaude/config.js', 'auto'],
  ['TOTVS-Faturamento/config.js', 'totvs'],
  ['Silvestre-Faturamento/config.js', 'mvsaude'],
  ['UnimedFluminense/config.js', 'auto'],
];

function block(key) {
  return `const { createClinicaManager, applyClinicaFromPortal } = require(path.join(__dirname, '..', 'lib', 'clinicaPortal.js'));
const clinicaManager = createClinicaManager();
const PORTAL_CLINICA_KEY = '${key}';
function getClinica() { return clinicaManager.get(); }
async function detectarClinica(page, portalKey = PORTAL_CLINICA_KEY) {
  return applyClinicaFromPortal(page, clinicaManager, portalKey);
}
`;
}

for (const [rel, key] of configs) {
  const file = path.join(root, rel);
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes('createClinicaManager')) {
    console.log('skip', rel);
    continue;
  }
  src = src.replace(
    /const CLINICA = (?:process\.env\.CLINICA \|\| )?'Fibroendoscopia';/,
    block(key)
  );
  src = src.replace(/path\.join\(([^)]*),\s*CLINICA,/g, 'path.join($1, getClinica(),');
  if (!src.includes('detectarClinica')) throw new Error(`failed ${rel}`);
  if (!src.includes('detectarClinica,')) {
    src = src.replace(
      /module\.exports = \{/,
      'module.exports = {\n  getClinica,\n  detectarClinica,\n  PORTAL_CLINICA_KEY,'
    );
  }
  fs.writeFileSync(file, src);
  console.log('ok', rel);
}

const pet = path.join(root, 'Petrobras-Pagamento/config.js');
let ps = fs.readFileSync(pet, 'utf8');
if (!ps.includes('createClinicaManager')) {
  ps = ps.replace(
    /const CLINICA = process\.env\.CLINICA \|\| 'Fibroendoscopia';\r?\nconst PASTA_SAIDA = path\.join\(PASTA_BASE, CLINICA, 'Petrobras', 'Demonstrativo de Pagamento'\);/,
    `${block('auto')}function pastaDemonstrativo() {
  return path.join(PASTA_BASE, getClinica(), 'Petrobras', 'Demonstrativo de Pagamento');
}
function getPastaSaida() {
  return pastaDemonstrativo();
}
`
  );
  ps = ps.replace(/\bPASTA_SAIDA\b/g, (m, off, s) => {
    const ctx = s.slice(off - 20, off + 30);
    if (ctx.includes('PETROBRAS_PASTA') || ctx.includes('getPastaSaida') || ctx.includes('function getPastaSaida')) return m;
    if (ctx.includes('module.exports')) return 'getPastaSaida';
    return 'getPastaSaida()';
  });
  if (!ps.includes('detectarClinica,')) {
    ps = ps.replace(
      /module\.exports = \{/,
      'module.exports = {\n  getClinica,\n  detectarClinica,\n  PORTAL_CLINICA_KEY,\n  pastaDemonstrativo,\n  getPastaSaida,'
    );
  }
  fs.writeFileSync(pet, ps);
  console.log('ok Petrobras');
}
