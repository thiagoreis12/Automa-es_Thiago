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
  let clinica = process.env.CLINICA_PASTA || process.env.CLINICA || fallback;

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
 * Define a pasta da clínica. CLINICA_PASTA/CLINICA do .env têm prioridade: a pasta
 * precisa bater com a árvore criada pelo operador em Arquivos_Dowloads_Clínicas.
 * O nome lido do portal só é usado quando o .env não define a clínica.
 */
async function applyClinicaFromPortal(page, manager, portalKey = 'auto') {
  const fromEnv = (process.env.CLINICA_PASTA || process.env.CLINICA || '').trim();
  if (fromEnv) {
    manager.set(fromEnv);
    return { name: manager.get(), source: 'env' };
  }
  const detected = await extractClinicaFromPage(page, portalKey);
  if (detected) {
    manager.set(detected);
    return { name: manager.get(), source: 'portal' };
  }
  return { name: manager.get(), source: 'fallback' };
}

/**
 * Para bots multi-empresa: company.folderName > CLINICA_PASTA > portal > company.name > CLINICA
 */
async function resolveFolderName({ page, portalKey = 'auto', configName, folderName }) {
  if (folderName) return sanitizeClinicaName(folderName);
  if ((process.env.CLINICA_PASTA || '').trim()) return sanitizeClinicaName(process.env.CLINICA_PASTA);
  const detected = await extractClinicaFromPage(page, portalKey);
  if (detected) return detected;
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
