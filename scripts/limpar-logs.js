#!/usr/bin/env node
/**
 * Apaga os logs das rodadas anteriores (nao sao usados para pular downloads).
 *
 *   node scripts/limpar-logs.js          -> todas as automacoes + pastas logs-* da raiz
 *   node ../scripts/limpar-logs.js --aqui -> so a automacao da pasta atual (hook prestart/predev)
 *
 * Nunca derruba a automacao: arquivo em uso e ignorado e o processo sai sempre com codigo 0.
 * Perfis de navegador (perfil-navegador, chrome-*-profile) nao sao tocados: guardam o login.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IGNORAR = new Set(['node_modules', '.git', '.cursor', 'lib', 'scripts', 'Arquivos_Dowloads_Clínicas']);
const EH_LOG = (nome) => /\.log$/i.test(nome) || /^log_.*\.txt$/i.test(nome);

let apagados = 0;
let bytes = 0;
let emUso = 0;

function apagarArquivo(file) {
  try {
    const { size } = fs.statSync(file);
    fs.unlinkSync(file);
    apagados++;
    bytes += size;
  } catch {
    emUso++;
  }
}

function esvaziar(dir, { removerSubpastas }) {
  let itens;
  try {
    itens = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const item of itens) {
    const alvo = path.join(dir, item.name);
    if (item.isDirectory()) {
      esvaziar(alvo, { removerSubpastas });
      if (removerSubpastas) {
        try {
          fs.rmdirSync(alvo);
        } catch {
          /* ainda tem arquivo em uso ou OneDrive segurando */
        }
      }
    } else {
      apagarArquivo(alvo);
    }
  }
}

/** logs/ da automacao + *.log / log_*.txt soltos na raiz dela. */
function limparAutomacao(dir) {
  const logsDir = path.join(dir, 'logs');
  if (fs.existsSync(logsDir)) esvaziar(logsDir, { removerSubpastas: false });
  let itens = [];
  try {
    itens = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const item of itens) {
    if (item.isFile() && EH_LOG(item.name)) apagarArquivo(path.join(dir, item.name));
  }
}

function limparTudo() {
  for (const item of fs.readdirSync(ROOT, { withFileTypes: true })) {
    const alvo = path.join(ROOT, item.name);
    if (item.isFile()) {
      if (EH_LOG(item.name)) apagarArquivo(alvo);
    } else if (item.isDirectory() && /^logs-/i.test(item.name)) {
      esvaziar(alvo, { removerSubpastas: true });
    } else if (item.isDirectory() && !IGNORAR.has(item.name) && !item.name.startsWith('.')) {
      limparAutomacao(alvo);
    }
  }
}

try {
  const soAqui = process.argv.includes('--aqui');
  if (soAqui) limparAutomacao(process.cwd());
  else limparTudo();
  if (apagados || emUso || !soAqui) {
    const onde = soAqui ? path.basename(process.cwd()) : 'todas as automacoes';
    const extra = emUso ? ` (${emUso} em uso, mantidos)` : '';
    console.log(`[limpar-logs] ${onde}: ${apagados} log(s) apagados, ${(bytes / 1048576).toFixed(1)} MB${extra}`);
  }
} catch (e) {
  console.log(`[limpar-logs] ignorado: ${e.message}`);
}
process.exitCode = 0;
