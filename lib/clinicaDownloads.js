/**
 * Pasta externa de downloads por clínica (fora de cada automação).
 *
 * Estrutura obrigatória (**não** criar subpasta por mês):
 *   {CLINICAS_ROOT}/{Clínica ou Rede}/{Convênio}/[{Subclínica}/]{tipo}/arquivos.pdf|.xml
 *
 * Ex.: Arquivos_Dowloads_Clínicas/Inep/Mediservice/Demonstrativo de Conta/
 *      Arquivos_Dowloads_Clínicas/Pronto Baby/Amil/Amil PB/Demonstrativo de Pagamento/
 *      Arquivos_Dowloads_Clínicas/Pronto Baby/Amil/24h/Demonstrativo de Conta/
 *
 * Configure no .env de cada robô:
 *   CLINICAS_ROOT=Arquivos_Dowloads_Clínicas   (relativo à raiz do repo) ou caminho absoluto
 *   CLINICA=Inep                                 (nome da pasta da clínica — deve bater com a árvore manual)
 *   CLINICA_PASTA=Gastro imagem                  (opcional: sobrescreve CLINICA só para o path)
 *
 * Se DOWNLOADS_DIR estiver definido no robô, ele continua valendo (legado dentro da automação).
 */
const path = require('path');
const fs = require('fs');
const { sanitizeClinicaName } = require('./clinicaPortal.js');

const DEFAULT_CLINICAS_ROOT = 'Arquivos_Dowloads_Clínicas';

const PASTA_DEMONSTRATIVO_CONTA = 'Demonstrativo de Conta';
const PASTA_DEMONSTRATIVO_PAGAMENTO = 'Demonstrativo de Pagamento';
const PASTA_FATURAMENTO = 'Faturamento';
const PASTA_LOTES_FATURAMENTO = 'Lotes de Faturamento (XML)';

/** Resolve env de override (ex.: HAPVIDA_PASTA_SAIDA) ou raiz externa padrão. */
function resolvePastaSaida(automationDir, envKey) {
  const override = envKey ? (process.env[envKey] || '').trim() : '';
  if (override) {
    return path.isAbsolute(override) ? override : path.join(automationDir, override);
  }
  return resolveDownloadsRoot(automationDir);
}

function getRepoRoot() {
  return path.join(__dirname, '..');
}

function getClinicasRoot() {
  const env = (process.env.CLINICAS_ROOT || '').trim();
  if (env) {
    return path.isAbsolute(env) ? env : path.join(getRepoRoot(), env);
  }
  return path.join(getRepoRoot(), DEFAULT_CLINICAS_ROOT);
}

/** true = salvar em Arquivos_Dowloads_Clínicas (padrão). false = DOWNLOADS_DIR legado na automação. */
function useExternalClinicaLayout() {
  return !(process.env.DOWNLOADS_DIR || '').trim();
}

/**
 * Raiz de downloads do robô: externa (clínicas) ou DOWNLOADS_DIR legado.
 * @param {string} automationRoot — __dirname/.. da automação (para path relativo de DOWNLOADS_DIR)
 */
function resolveDownloadsRoot(automationRoot) {
  const legacy = (process.env.DOWNLOADS_DIR || '').trim();
  if (legacy) {
    return path.isAbsolute(legacy) ? legacy : path.join(automationRoot, legacy);
  }
  return getClinicasRoot();
}

/**
 * Nome da pasta da clínica no disco (prioridade: CLINICA_PASTA > CLINICA > fallback).
 */
function resolveClinicaFolderName(fallback = '') {
  const pasta = (process.env.CLINICA_PASTA || '').trim();
  if (pasta) return sanitizeClinicaName(pasta);
  const c = (process.env.CLINICA || '').trim();
  return sanitizeClinicaName(c || fallback);
}

function resolveClinicaFromEnv(fallback = '') {
  return resolveClinicaFolderName(fallback);
}

/**
 * Subclínica (unidade dentro da rede) vinda do .env: SUBCLINICA=Amil PB | 24h | Home…
 * Vazio quando a clínica não tem unidades — path.join ignora o segmento.
 */
function resolveSubclinica() {
  const s = (process.env.SUBCLINICA || '').trim();
  return s ? sanitizeClinicaName(s) : '';
}

/**
 * Subclínica a partir do nome do prestador no portal (robôs com vários prestadores no mesmo login).
 * Prioridade: SUBCLINICA do .env > nome do portal (só se SUBCLINICA_POR_PRESTADOR=true) > nenhuma.
 */
function resolveSubclinicaPortal(nomePortal = '') {
  const env = resolveSubclinica();
  if (env) return env;
  const ativo = /^(1|true|sim|yes|on)$/i.test((process.env.SUBCLINICA_POR_PRESTADOR || '').trim());
  return ativo && String(nomePortal).trim() ? sanitizeClinicaName(nomePortal) : '';
}

const empresasCache = new Map();

function lerEmpresas(dir) {
  const cacheKey = `${dir}\0${(process.env.COMPANIES_FILE || '').trim()}`;
  if (empresasCache.has(cacheKey)) return empresasCache.get(cacheKey);
  let lista = [];
  const files = [];
  const fromEnv = (process.env.COMPANIES_FILE || '').trim();
  if (fromEnv) {
    files.push(path.isAbsolute(fromEnv) ? fromEnv : path.join(dir, fromEnv));
  }
  for (const nome of ['companies.local.json', 'empresas.local.json']) {
    files.push(path.join(dir, nome));
  }
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      lista = Array.isArray(raw) ? raw : raw.companies || raw.empresas || [raw];
      break;
    } catch (err) {
      const fromEnvFile = fromEnv && file === (path.isAbsolute(fromEnv) ? fromEnv : path.join(dir, fromEnv));
      if (fromEnvFile) {
        throw new Error(
          `JSON inválido em COMPANIES_FILE (${file}): ${err instanceof Error ? err.message : err}`
        );
      }
    }
  }
  empresasCache.set(cacheKey, lista);
  return lista;
}

/**
 * Clínica + subclínica de uma empresa de robô multi-empresa.
 * Procura no companies.local.json da automação (cwd) a entrada com esse name/id e usa
 * os campos "clinica" e "subclinica". Sem esses campos: CLINICA do .env ou o próprio nome.
 */
function resolveEmpresa(nomeEmpresa, automationDir = process.cwd()) {
  const alvo = chaveNome(nomeEmpresa);
  const empresas = lerEmpresas(automationDir);
  const entrada = empresas.find(
    (e) => e && [e.name, e.id].some((v) => v != null && chaveNome(v) === alvo)
  );
  if (entrada && String(entrada.clinica || '').trim()) {
    return {
      clinica: sanitizeClinicaName(entrada.clinica),
      subclinica: String(entrada.subclinica || '').trim()
        ? sanitizeClinicaName(entrada.subclinica)
        : resolveSubclinica(),
    };
  }
  // Nome do prestador lido do portal (não está no JSON): se todas as empresas do robô são
  // da mesma rede, o prestador vira subclínica dela em vez de uma clínica solta na raiz.
  const redes = new Set(empresas.map((e) => String((e && e.clinica) || '').trim()).filter(Boolean));
  if (!entrada && redes.size === 1 && !(process.env.CLINICA_PASTA || process.env.CLINICA || '').trim()) {
    return {
      clinica: sanitizeClinicaName([...redes][0]),
      subclinica: resolveSubclinica() || sanitizeClinicaName(nomeEmpresa),
    };
  }
  return {
    clinica: resolveClinicaFolderName(nomeEmpresa),
    subclinica: resolveSubclinicaPortal(nomeEmpresa),
  };
}

function chaveNome(nome) {
  return String(nome)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

/** Reaproveita pasta já criada pelo operador (ex.: "GastroImagem" -> "Gastro imagem"). */
function nomeExistente(parentDir, nome, sanitizar = true) {
  const limpo = sanitizar ? sanitizeClinicaName(nome) : String(nome).trim();
  try {
    const alvo = chaveNome(limpo);
    const achada = fs
      .readdirSync(parentDir, { withFileTypes: true })
      .find((d) => d.isDirectory() && chaveNome(d.name) === alvo);
    if (achada) return achada.name;
  } catch {
    /* pasta pai ainda não existe */
  }
  return limpo;
}

/**
 * base / clínica / convênio / [subclínica] / segmentos, reaproveitando pastas já existentes.
 * Para robôs com raiz própria (ex.: XXX_PASTA_SAIDA); os demais usam buildPath.
 */
function joinClinica(base, clinica, operadora, subclinica, ...segments) {
  const vazio = (s) => s == null || String(s).trim() === '';
  let dir = base;
  for (const parte of [clinica, operadora, subclinica].filter((s) => !vazio(s))) {
    dir = path.join(dir, nomeExistente(dir, parte));
  }
  for (const seg of segments.filter((s) => !vazio(s))) {
    dir = path.join(dir, nomeExistente(dir, seg, false));
  }
  return dir;
}

function buildPath(clinica, operadora, subclinica, segments) {
  return joinClinica(getClinicasRoot(), clinica, operadora, subclinica, ...segments);
}

/**
 * Caminho padrão: raiz / clínica / convênio / [subclínica do .env] / segmentos (tipo de demonstrativo…)
 */
function pathClinicaConvenio(clinica, operadora, ...segments) {
  return buildPath(clinica, operadora, resolveSubclinica(), segments);
}

/** subclinica: unidade dentro da rede (ex.: "Amil PB", "24h"); se omitida, usa SUBCLINICA do .env. */
function subOuEnv(subclinica) {
  return subclinica ? sanitizeClinicaName(subclinica) : resolveSubclinica();
}

function pathDemonstrativoConta(clinica, operadora, subclinica) {
  return buildPath(clinica, operadora, subOuEnv(subclinica), [PASTA_DEMONSTRATIVO_CONTA]);
}

function pathDemonstrativoPagamento(clinica, operadora, subclinica) {
  return buildPath(clinica, operadora, subOuEnv(subclinica), [PASTA_DEMONSTRATIVO_PAGAMENTO]);
}

function pathFaturamento(clinica, operadora, subclinica) {
  return buildPath(clinica, operadora, subOuEnv(subclinica), [PASTA_FATURAMENTO]);
}

function pathLotesFaturamento(clinica, operadora, subclinica) {
  return buildPath(clinica, operadora, subOuEnv(subclinica), [PASTA_LOTES_FATURAMENTO]);
}

/** tipo: conta|pagamento|analise|pagamento (aliases) */
function pathDemonstrativoPorTipo(clinica, operadora, tipo, subclinica) {
  const t = String(tipo || '').toLowerCase();
  if (t.includes('pagamento') || t === 'dp') return pathDemonstrativoPagamento(clinica, operadora, subclinica);
  return pathDemonstrativoConta(clinica, operadora, subclinica);
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = {
  DEFAULT_CLINICAS_ROOT,
  PASTA_DEMONSTRATIVO_CONTA,
  PASTA_DEMONSTRATIVO_PAGAMENTO,
  PASTA_FATURAMENTO,
  PASTA_LOTES_FATURAMENTO,
  resolvePastaSaida,
  getRepoRoot,
  getClinicasRoot,
  useExternalClinicaLayout,
  resolveDownloadsRoot,
  pathClinicaConvenio,
  pathDemonstrativoConta,
  pathDemonstrativoPagamento,
  pathFaturamento,
  pathLotesFaturamento,
  pathDemonstrativoPorTipo,
  ensureDir,
  resolveClinicaFromEnv,
  resolveClinicaFolderName,
  resolveSubclinica,
  resolveSubclinicaPortal,
  nomeExistente,
  joinClinica,
  resolveEmpresa,
};
