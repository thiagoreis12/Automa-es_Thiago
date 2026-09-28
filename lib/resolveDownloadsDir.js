/**
 * Raiz de downloads do robô: Arquivos_Dowloads_Clínicas (padrão) ou DOWNLOADS_DIR legado.
 * @param {string} automationRoot — pasta raiz da automação (geralmente __dirname do config)
 */
const path = require('path');
const { resolveDownloadsRoot } = require('./clinicaDownloads.js');

function resolveDownloadsDir(automationRoot = process.cwd()) {
  return resolveDownloadsRoot(automationRoot);
}

module.exports = { resolveDownloadsDir };
