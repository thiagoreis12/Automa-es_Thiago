/**
 * Audita credenciais de todas as automações do repositório.
 * Não imprime senhas — apenas OK / FALTANDO / ARQUIVO AUSENTE.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const SKIP_DIRS = new Set([
  'node_modules', '.git', 'teste-downloads', 'logs-pronto-baby', 'logs-teste-convenios',
  'logs-cruzeiro', 'logs-inep', 'lib', 'scripts', 'Rules', '.claude',
]);

const CRED_FIELD_PATTERNS = [
  /password/i, /senha/i, /^pass$/i, /secret/i, /token/i,
  /usuario/i, /^user$/i, /login/i, /cpf/i, /cnpj/i, /email/i,
];

const ENV_CRED_KEYS = [
  /_SENHA$/i, /_PASSWORD$/i, /^PASSWORD$/i, /^SENHA$/i,
  /_USUARIO$/i, /^USUARIO$/i, /^USER$/i, /_LOGIN$/i, /^LOGIN$/i,
  /_CPF$/i, /^CPF$/i, /_CNPJ$/i, /^CNPJ$/i, /_EMAIL$/i,
];

function isFilled(v) {
  if (v == null) return false;
  if (typeof v === 'string') {
    const t = v.trim();
    return t.length > 0 && !/^(changeme|xxx+|your_|placeholder|preencha|todo)/i.test(t);
  }
  if (typeof v === 'number') return true;
  if (Array.isArray(v)) return v.length > 0;
  return false;
}

function credFields(obj, prefix = '') {
  const found = [];
  if (!obj || typeof obj !== 'object') return found;
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (CRED_FIELD_PATTERNS.some((p) => p.test(k))) {
      found.push({ key, filled: isFilled(v), value: typeof v === 'string' ? v : undefined });
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      found.push(...credFields(v, key));
    }
  }
  return found;
}

function auditJsonFile(relPath) {
  const full = join(ROOT, relPath);
  if (!existsSync(full)) return { exists: false, entries: 0, missing: [], partial: [], ok: [] };
  let data;
  try {
    data = JSON.parse(readFileSync(full, 'utf8'));
  } catch (e) {
    return { exists: true, parseError: e.message, entries: 0, missing: ['(JSON inválido)'], partial: [], ok: [] };
  }

  const items = Array.isArray(data) ? data : [data];
  const missing = [];
  const partial = [];
  const ok = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const label = item?.name || item?.id || item?.clinic || item?.empresa || `#${i + 1}`;
    const fields = credFields(item);
    const credFieldsOnly = fields.filter((f) => /password|senha|pass|usuario|user|login|cpf|cnpj|email/i.test(f.key.split('.').pop()));
    const empty = credFieldsOnly.filter((f) => !f.filled);
    const filled = credFieldsOnly.filter((f) => f.filled);

    if (credFieldsOnly.length === 0) {
      partial.push(`${label}: sem campos de credencial reconhecidos`);
    } else if (empty.length === credFieldsOnly.length) {
      missing.push(`${label}: todos vazios (${credFieldsOnly.map((f) => f.key).join(', ')})`);
    } else if (empty.length > 0) {
      partial.push(`${label}: parcial (${empty.map((f) => f.key).join(', ')} vazios)`);
    } else {
      ok.push(label);
    }
  }

  return { exists: true, entries: items.length, missing, partial, ok };
}

function auditEnvFile(relPath) {
  const full = join(ROOT, relPath);
  if (!existsSync(full)) return { exists: false, missing: [], ok: [] };
  const lines = readFileSync(full, 'utf8').split(/\r?\n/);
  const missing = [];
  const ok = [];
  for (const line of lines) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) continue;
    const [, key, rawVal] = m;
    if (!ENV_CRED_KEYS.some((p) => p.test(key))) continue;
    const val = rawVal.replace(/^["']|["']$/g, '').trim();
    if (!isFilled(val)) missing.push(key);
    else ok.push(key);
  }
  return { exists: true, missing, ok };
}

function listProjects() {
  return readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !SKIP_DIRS.has(d.name))
    .map((d) => d.name)
    .sort();
}

function findCredentialFiles(project) {
  const base = join(ROOT, project);
  const files = [];
  const candidates = [
    join(base, 'companies.local.json'),
    join(base, 'clinics.local.json'),
    join(base, 'config.local.json'),
    join(base, '.env'),
    join(base, 'config', 'clinics.local.json'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) files.push(c.replace(ROOT + '\\', '').replace(ROOT + '/', ''));
  }
  // variant files companies.*.local.json
  try {
    for (const f of readdirSync(base)) {
      if (/^companies\.[^.]+\.local\.json$/.test(f)) {
        files.push(`${project}/${f}`);
      }
    }
  } catch { /* ignore */ }
  return files;
}

function detectCredentialSource(project) {
  const base = join(ROOT, project);
  const hasExample = existsSync(join(base, 'companies.local.example.json'))
    || existsSync(join(base, 'config.local.example.json'))
    || existsSync(join(base, 'config', 'clinics.pronto-baby.example.json'));
  const hasEnvExample = existsSync(join(base, '.env.example'));
  const pbCred = join(ROOT, 'Pronto Baby', 'credenciais', project);
  const hasPbCred = existsSync(pbCred);
  return { hasExample, hasEnvExample, hasPbCred, pbCredPath: hasPbCred ? `Pronto Baby/credenciais/${project}` : null };
}

function auditPbCredenciais() {
  const pbDir = join(ROOT, 'Pronto Baby', 'credenciais');
  const result = { source: null, bots: [] };
  const source = join(pbDir, 'source.local.json');
  result.source = existsSync(source)
    ? auditJsonFile('Pronto Baby/credenciais/source.local.json')
    : { exists: false };
  if (existsSync(pbDir)) {
    for (const bot of readdirSync(pbDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      for (const f of ['companies.local.json', 'clinics.local.json']) {
        const rel = `Pronto Baby/credenciais/${bot.name}/${f}`;
        if (existsSync(join(ROOT, rel))) {
          result.bots.push({ bot: bot.name, file: f, ...auditJsonFile(rel) });
        }
      }
    }
  }
  return result;
}

// --- run ---
const projects = listProjects();
const report = [];

for (const project of projects) {
  if (project === 'Pronto Baby') continue;
  const pkg = join(ROOT, project, 'package.json');
  const isAutomation = existsSync(pkg) || existsSync(join(ROOT, project, 'src', 'index.ts'))
    || existsSync(join(ROOT, project, 'src', 'index.js'))
    || existsSync(join(ROOT, project, 'src', 'runProntoBaby.js'));
  if (!isAutomation) continue;

  const credFiles = findCredentialFiles(project);
  const src = detectCredentialSource(project);
  const fileAudits = credFiles.map((f) => ({ file: f, ...(f.endsWith('.env') ? auditEnvFile(f) : auditJsonFile(f)) }));
  const pbBotFiles = [];
  const pbBotDir = join(ROOT, 'Pronto Baby', 'credenciais', project);
  if (existsSync(pbBotDir)) {
    for (const f of ['companies.local.json', 'clinics.local.json']) {
      const rel = `Pronto Baby/credenciais/${project}/${f}`;
      if (existsSync(rel.replace(/\//g, '\\')) || existsSync(join(ROOT, rel))) {
        pbBotFiles.push({ file: rel, ...auditJsonFile(rel) });
      }
    }
  }

  const allAudits = [...fileAudits, ...pbBotFiles];
  const hasAnyCred = allAudits.some((a) => a.exists);
  const totalOk = allAudits.reduce((n, a) => n + (a.ok?.length || 0), 0);
  const totalMissing = allAudits.reduce((n, a) => n + (a.missing?.length || 0), 0);
  const totalPartial = allAudits.reduce((n, a) => n + (a.partial?.length || 0), 0);

  let status = 'SEM CREDENCIAIS';
  if (hasAnyCred) {
    if (totalMissing > 0) status = 'FALTANDO';
    else if (totalPartial > 0) status = 'PARCIAL';
    else if (totalOk > 0) status = 'OK';
    else status = 'ARQUIVO VAZIO/INVÁLIDO';
  } else if (src.hasExample || src.hasEnvExample) {
    status = 'SEM ARQUIVO LOCAL';
  } else {
    status = 'SEM PADRÃO DE CREDENCIAL';
  }

  report.push({ project, status, credFiles, pbBotFiles: pbBotFiles.map((b) => b.file), src, audits: allAudits });
}

const pb = auditPbCredenciais();

console.log('=== AUDITORIA DE CREDENCIAIS ===\n');
console.log(`Projetos analisados: ${report.length}\n`);

const byStatus = {};
for (const r of report) {
  byStatus[r.status] = (byStatus[r.status] || 0) + 1;
}
console.log('Resumo:', JSON.stringify(byStatus, null, 2), '\n');

for (const r of report) {
  console.log(`--- ${r.project} [${r.status}] ---`);
  if (r.audits.length === 0) {
    if (r.src.hasExample) console.log('  Esperado: companies.local.json (copiar do .example)');
    if (r.src.hasEnvExample) console.log('  Esperado: .env (copiar do .env.example)');
    if (r.src.pbCredPath) console.log(`  Alternativa PB: ${r.src.pbCredPath}/`);
  }
  for (const a of r.audits) {
    console.log(`  ${a.file}: ${a.exists ? 'existe' : 'ausente'}`);
    if (a.entries != null) console.log(`    entradas: ${a.entries}, ok: ${a.ok?.length || 0}, parcial: ${a.partial?.length || 0}, faltando: ${a.missing?.length || 0}`);
    if (a.ok?.length) console.log(`    OK: ${a.ok.join(', ')}`);
    if (a.partial?.length) console.log(`    PARCIAL: ${a.partial.join('; ')}`);
    if (a.missing?.length) console.log(`    FALTANDO: ${a.missing.join('; ')}`);
    if (a.parseError) console.log(`    ERRO: ${a.parseError}`);
  }
  console.log('');
}

console.log('--- Pronto Baby/credenciais (central) ---');
console.log(`  source.local.json: ${pb.source.exists ? 'existe' : 'AUSENTE'}`);
if (pb.source.exists) {
  console.log(`    entradas: ${pb.source.entries}, ok: ${pb.source.ok?.length || 0}, faltando: ${pb.source.missing?.length || 0}`);
}
for (const b of pb.bots) {
  console.log(`  ${b.bot}/${b.file}: ok=${b.ok?.length || 0} parcial=${b.partial?.length || 0} faltando=${b.missing?.length || 0}`);
}
