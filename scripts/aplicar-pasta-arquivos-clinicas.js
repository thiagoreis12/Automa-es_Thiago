/**
 * Ajusta configs para usar resolveDownloadsRoot (Arquivos_Dowloads_Clínicas) em vez de ./downloads
 * node scripts/aplicar-pasta-arquivos-clinicas.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

const libRequireFromBot = "require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js')).resolveDownloadsRoot(__dirname)";

function patchJsConfig(filePath) {
  let src = fs.readFileSync(filePath, 'utf8');
  const before = src;

  if (!src.includes('resolveDownloadsRoot') && src.includes("path.join(__dirname, 'downloads')")) {
    if (!src.includes("clinicaDownloads.js")) {
      const insertAfter = src.match(/require\('dotenv'\)[^\n]*\n(?:const path = require\('path'\);\n)?/);
      if (insertAfter) {
        src = src.replace(
          insertAfter[0],
          `${insertAfter[0]}const { resolveDownloadsRoot } = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));\n`
        );
      } else if (src.includes("const path = require('path');")) {
        src = src.replace(
          "const path = require('path');",
          "const path = require('path');\nconst { resolveDownloadsRoot } = require(path.join(__dirname, '..', 'lib', 'clinicaDownloads.js'));"
        );
      }
    }
    src = src.replace(/\|\|\s*path\.join\(__dirname,\s*'downloads'\)/g, '|| resolveDownloadsRoot(__dirname)');
  }

  // Economus / nested config
  if (filePath.includes(`${path.sep}config${path.sep}config.js`) && src.includes("path.join(ROOT, 'downloads')")) {
    if (!src.includes('resolveDownloadsRoot')) {
      src = src.replace(
        "const ROOT = path.join(__dirname, '..');",
        "const ROOT = path.join(__dirname, '..');\nconst { resolveDownloadsRoot } = require(path.join(ROOT, '..', 'lib', 'clinicaDownloads.js'));"
      );
    }
    src = src.replace(
      /if \(!env\) return path\.join\(ROOT, 'downloads'\);/g,
      'if (!env) return resolveDownloadsRoot(ROOT);'
    );
  }

  if (src !== before) {
    fs.writeFileSync(filePath, src);
    return true;
  }
  return false;
}

function patchTsConfig(filePath) {
  let src = fs.readFileSync(filePath, 'utf8');
  if (!src.includes('function resolveDownloadsDir')) return false;
  if (src.includes('resolveDownloadsDir.js')) return false;

  const relToLib = filePath.includes(`${path.sep}src${path.sep}config`)
    ? "path.join(process.cwd(), '..', 'lib', 'resolveDownloadsDir.js')"
    : "path.join(process.cwd(), '..', 'lib', 'resolveDownloadsDir.js')";

  const block = `import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { resolveDownloadsDir: resolveDownloadsDirShared } = require(${relToLib});

function resolveDownloadsDir(): string {
  return resolveDownloadsDirShared(process.cwd());
}
`;

  src = src.replace(
    /function resolveDownloadsDir\(\): string \{[\s\S]*?\n\}\n\n(?=export const config)/,
    `${block}\n`
  );

  fs.writeFileSync(filePath, src);
  return true;
}

const jsConfigs = [
  'Assefaz/config.js',
  'RealGrandeza/config.js',
  'Unafisco/config.js',
  'BNDES-FAPES/config.js',
  'Caberj/config.js',
  'Camperj/config.js',
  'IntegralSaude/config.js',
  'TOTVS-Faturamento/config.js',
  'Silvestre-Faturamento/config.js',
  'UnimedFluminense/config.js',
  'Unimed-SJC/config.js',
  'SaoFranciscoVida/config.js',
  'Policlin/config.js',
  'Hapvida/config.js',
  'Hapvida_GNDI/config.js',
  'IAMSPE-Recebimento/config.js',
  'Unimed-Demonstrativo/config.js',
  'Economus/config/config.js',
];

for (const rel of jsConfigs) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) continue;
  console.log(patchJsConfig(full) ? `OK JS ${rel}` : `skip JS ${rel}`);
}

const tsConfigs = [
  'Sulamerica-Recebimento/src/config/index.ts',
  'Cassi-Recebimento/src/config/index.ts',
  'Assim-Recebimento/src/config/index.ts',
  'Klini-Recebimento/src/config/index.ts',
  'LeveSaude-Recebimento/src/config/index.ts',
  'Cabesp/src/config/index.ts',
  'Plano_Medico_INB/src/config/index.ts',
  'gama-bot/src/config/index.ts',
  'Santa-Casa-SJC/src/config/index.ts',
  'Sagrada-Familia/src/config/index.ts',
  'Portal-Cas/src/config/index.ts',
  'Funcesp-Vivest/src/config/index.ts',
  'Recebimento-Klini_V2/src/config/index.ts',
  'Recebimento-Assim/src/config/index.ts',
  'Orizon-Faturamento/src/config/index.ts',
];

for (const rel of tsConfigs) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) continue;
  console.log(patchTsConfig(full) ? `OK TS ${rel}` : `skip TS ${rel}`);
}

console.log('done');
