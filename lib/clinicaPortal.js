/**
 * Resolve o nome da pasta da clínica/prestador:
 * 1) lê do portal (quando possível)
 * 2) cai para CLINICA no .env
 * 3) cai para fallback (Fibroendoscopia ou company.name)
 */
const path = require('path');

const SELECTORS = {
  mvsaude: [
    '.navbar-nocollapse span.text.fw-sb',
    '.navbar-nocollapse span.ng-binding',
  ],
  sulamerica: ['#lh_nomePrestador'],
  klini: ['.navbar-brand', 'td:first-child'],
  cassi: ['.navbar .username', '.nav-user-info', '.user-name'],
  porto: ['.selecionar-prestador .nome', '.prestador-selecionado', '.navbar .user-name'],
  facil: ['#lblUsuario', '#lblNomeFantasia', '.usuario-logado', 'span[id*="Nome"]'],
  totvs: ['[class*="user-name"]', '[class*="UserName"]', '.profile-name'],
  conectasaude: ['.navbar .ng-binding', '.header-user'],
  generic: [
    '.navbar-nocollapse span.text.fw-sb',
    '#lh_nomePrestador',
    '[ng-bind="nomePrestador"]',
    '.prestador-nome',
    '.nome-prestador',
    '.usuario-logado',
    '.user-name',
  ],
};

function sanitizeClinicaName(name) {
  return (
    String(name || '')
      .replace(/^\d+\s*-\s*/, '')
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || 'sem-nome'
  );
}

function cleanRawText(text) {
  const t = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t || t.length < 3) return '';
  if (/^(sair|login|entrar|menu|home)$/i.test(t)) return '';
  if (/^[\d./-]+$/.test(t)) return '';
  return t;
}

function extractFromDocument(portalKey) {
  const keys = portalKey && portalKey !== 'auto'
    ? [portalKey, 'generic']
    : ['mvsaude', 'sulamerica', 'facil', 'totvs', 'conectasaude', 'generic'];

  for (const key of keys) {
    const selectors = SELECTORS[key] || [];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const raw = 'value' in el ? el.value : el.textContent;
      const cleaned = cleanRawText(raw);
      if (cleaned) return cleaned;
    }
  }
  return '';
}

async function extractClinicaFromPage(page, portalKey = 'auto') {
  if (!page) return '';
  try {
    if (typeof page.evaluate === 'function') {
      const text = await page.evaluate(extractFromDocument, portalKey);
      return sanitizeClinicaName(text);
    }
  } catch (_) {}
  return '';
}

function createClinicaManager(fallback = 'Fibroendoscopia') {
  let clinica = process.env.CLINICA || fallback;

  return {
    get: () => clinica,
    set: (name) => {
      const n = sanitizeClinicaName(name);
      if (n) clinica = n;
    },
    fallback: () => fallback,
  };
}

/**
 * Aplica nome do portal na pasta. Portal tem prioridade sobre CLINICA env.
 * Retorna o nome final usado.
 */
async function applyClinicaFromPortal(page, manager, portalKey = 'auto') {
  const detected = await extractClinicaFromPage(page, portalKey);
  if (detected) {
    manager.set(detected);
    return { name: manager.get(), source: 'portal' };
  }
  if (process.env.CLINICA) {
    manager.set(process.env.CLINICA);
    return { name: manager.get(), source: 'env' };
  }
  return { name: manager.get(), source: 'fallback' };
}

/**
 * Para bots multi-empresa: portal > company.folderName > company.name > env CLINICA
 */
async function resolveFolderName({ page, portalKey = 'auto', configName, folderName }) {
  const detected = await extractClinicaFromPage(page, portalKey);
  if (detected) return detected;
  if (folderName) return sanitizeClinicaName(folderName);
  if (configName) return sanitizeClinicaName(configName);
  if (process.env.CLINICA) return sanitizeClinicaName(process.env.CLINICA);
  return 'Fibroendoscopia';
}

module.exports = {
  sanitizeClinicaName,
  extractClinicaFromPage,
  createClinicaManager,
  applyClinicaFromPortal,
  resolveFolderName,
  libPath: __filename,
};
