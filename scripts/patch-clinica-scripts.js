const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

function addImport(src) {
  if (src.includes('detectarClinica,')) return src;
  return src.replace(
    /(\n)(  [a-zA-Z_][\w,\s]*\n\} = require\('\.\/config\.js'\);)/,
    (m, nl, block) => {
      if (block.includes('detectarClinica')) return m;
      return `${nl}  detectarClinica,${block.includes('PORTAL') ? '' : '\n  PORTAL_CLINICA_KEY,'}${block}`;
    }
  );
}

function hookAfterLogin(src) {
  const hook = `    const clinicaInfo = await detectarClinica(page);
    log(\`Pasta clínica: \${clinicaInfo.name} (fonte: \${clinicaInfo.source})\`);`;

  if (src.includes('clinicaInfo = await detectarClinica')) return src;

  const patterns = [
    /await fazerLogin\(page\);\n(\s+)return \{ browser, page, logado: true \};/g,
    /await fazerLogin\(page\);\n(\s+)return \{ browser, page, logado: true, /g,
  ];

  for (const re of patterns) {
    if (re.test(src)) {
      return src.replace(
        /await fazerLogin\(page\);\n(\s+)return \{ browser, page, logado: true \};/,
        `await fazerLogin(page);\n$1${hook.split('\n').join('\n$1')}\n$1return { browser, page, logado: true };`
      );
    }
  }
  return src;
}

const tentarScripts = [
  'Assefaz/baixarDemonstrativo.js',
  'RealGrandeza/baixarDemonstrativo.js',
  'Unafisco/baixarDemonstrativo.js',
  'Caberj/baixarDemonstrativosCaberj.js',
  'Camperj/baixarDemonstrativosCamperj.js',
  'IntegralSaude/baixarDemonstrativosIntegralSaude.js',
  'Petrobras-Pagamento/baixarDemonstrativoPetrobras.js',
  'TOTVS-Faturamento/baixarFaturamentoTotvs.js',
  'UnimedFluminense/baixarDemonstrativo.js',
];

for (const rel of tentarScripts) {
  const file = path.join(root, rel);
  let src = fs.readFileSync(file, 'utf8');
  const next = hookAfterLogin(addImport(src));
  if (next === src) {
    console.log('unchanged', rel);
    continue;
  }
  fs.writeFileSync(file, next);
  console.log('ok', rel);
}

// BNDES
{
  const file = path.join(root, 'BNDES-FAPES/baixarDemonstrativosConectaSaude.js');
  let src = fs.readFileSync(file, 'utf8');
  if (!src.includes('detectarClinica')) {
    src = addImport(src);
    src = src.replace(
      /if \(!await verificarLogado\(page\)\) \{/,
      `const clinicaInfo = await detectarClinica(page);
  log(\`Pasta clínica: \${clinicaInfo.name} (fonte: \${clinicaInfo.source})\`);
  if (!await verificarLogado(page)) {`
    );
    fs.writeFileSync(file, src);
    console.log('ok BNDES');
  }
}

// Silvestre (Playwright)
{
  const file = path.join(root, 'Silvestre-Faturamento/baixarFaturamentoSilvestre.js');
  let src = fs.readFileSync(file, 'utf8');
  if (!src.includes('detectarClinica')) {
    src = src.replace(
      /  pastaDemonstrativo,\n\} = require\('\.\/config\.js'\);/,
      `  pastaDemonstrativo,
  detectarClinica,
  PORTAL_CLINICA_KEY,
} = require('./config.js');`
    );
    src = src.replace(
      /async function executar\(headless\) \{\n  garantirPasta\(pastaDemonstrativo\(\)\);/,
      `async function executar(headless) {`
    );
    src = src.replace(
      /log\('Login OK\.'\);/,
      `log('Login OK.');
    const clinicaInfo = await detectarClinica(page, PORTAL_CLINICA_KEY);
    log(\`Pasta clínica: \${clinicaInfo.name} (fonte: \${clinicaInfo.source})\`);
    garantirPasta(pastaDemonstrativo());`
    );
    fs.writeFileSync(file, src);
    console.log('ok Silvestre');
  }
}
