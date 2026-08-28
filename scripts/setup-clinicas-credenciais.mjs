/**
 * Gera arquivos de credenciais separados por clinica (gitignored).
 * Valores lidos de Pronto Baby/credenciais/source.local.json (nao versionado).
 *
 * Uso:
 *   1. Copie Pronto Baby/credenciais/source.local.example.json -> source.local.json
 *   2. Preencha as credenciais reais em source.local.json
 *   3. node scripts/setup-clinicas-credenciais.mjs
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PB_DIR = join(ROOT, 'Pronto Baby', 'credenciais');
const SOURCE_FILE = join(PB_DIR, 'source.local.json');
const SOURCE_EXAMPLE = join(PB_DIR, 'source.local.example.json');

function loadSource() {
  if (!existsSync(SOURCE_FILE)) {
    console.error(`Arquivo de credenciais nao encontrado: ${SOURCE_FILE}`);
    console.error(`Copie ${SOURCE_EXAMPLE} para source.local.json e preencha os valores.`);
    process.exit(1);
  }
  try {
    return JSON.parse(readFileSync(SOURCE_FILE, 'utf8'));
  } catch (error) {
    console.error(`Falha ao ler ${SOURCE_FILE}: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

function writeJson(relPath, data) {
  const full = join(ROOT, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log('OK', relPath, `(${Array.isArray(data) ? data.length : 1} entradas)`);
}

function writePbCred(botDir, filename, data) {
  const full = join(PB_DIR, botDir, filename);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log('OK', `Pronto Baby/credenciais/${botDir}/${filename}`, `(${Array.isArray(data) ? data.length : 1} entradas)`);
}

const PB = 'Pronto Baby';
const source = loadSource();

function requireSection(name) {
  if (!source[name]) {
    console.warn(`Secao ausente em source.local.json: "${name}" — pulando`);
    return null;
  }
  return source[name];
}

if (requireSection('bradesco')) {
  writePbCred('Bradesco-Recebimento', 'companies.local.json', source.bradesco.prontoBaby || []);
  if (source.bradesco.santaCasaCruzeiro) {
    writeJson('Bradesco-Recebimento/companies.santa-casa-cruzeiro.local.json', source.bradesco.santaCasaCruzeiro);
  }
  if (source.bradesco.gastroimagem) {
    writeJson('Bradesco-Recebimento/companies.gastroimagem.local.json', source.bradesco.gastroimagem);
  }
}

if (requireSection('cassi')) {
  writePbCred('Cassi-Recebimento', 'companies.local.json', source.cassi.prontoBaby || []);
  if (source.cassi.santaCasaCruzeiro) {
    writeJson('Cassi-Recebimento/companies.santa-casa-cruzeiro.local.json', source.cassi.santaCasaCruzeiro);
  }
}

if (requireSection('mediservice')) {
  writePbCred('Mediservice-Recebimento', 'companies.local.json', source.mediservice.prontoBaby || []);
  if (source.mediservice.santaCasaCruzeiro) {
    writeJson('Mediservice-Recebimento/companies.santa-casa-cruzeiro.local.json', source.mediservice.santaCasaCruzeiro);
  }
}

if (requireSection('portoSeguro')) {
  writePbCred('PortoSeguro-Recebimento', 'companies.local.json', source.portoSeguro.prontoBaby || []);
  if (source.portoSeguro.santaCasaCruzeiro) {
    writeJson('PortoSeguro-Recebimento/companies.santa-casa-cruzeiro.local.json', source.portoSeguro.santaCasaCruzeiro);
  }
}

if (requireSection('sulamerica')) {
  writePbCred('Sulamerica-Recebimento', 'companies.local.json', source.sulamerica.prontoBaby || []);
  if (source.sulamerica.santaCasaCruzeiro) {
    writeJson('Sulamerica-Recebimento/companies.santa-casa-cruzeiro.local.json', source.sulamerica.santaCasaCruzeiro);
  }
}

if (requireSection('assim')) {
  writePbCred('Assim-Recebimento', 'companies.local.json', source.assim.prontoBaby || []);
}

if (requireSection('leveSaude')) {
  writePbCred('LeveSaude-Recebimento', 'companies.local.json', source.leveSaude);
}

if (requireSection('klini')) {
  writePbCred('Klini-Recebimento', 'companies.local.json', source.klini);
}

if (requireSection('amil')) {
  writePbCred('Amil-Automação', 'clinics.local.json', source.amil);
}

if (requireSection('recebimentoPortoSeguro')) {
  writeJson('Recebimento-PortoSeguro/companies.local.json', source.recebimentoPortoSeguro);
}

console.log('\nPronto Baby/credenciais/ atualizado a partir de source.local.json.');
console.log('Rotacione credenciais que estiveram expostas em versoes antigas deste script.');
