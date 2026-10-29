/**
 * Aplica credenciais exportadas da Aleevia (office 27) nos arquivos gitignored locais.
 * Uso: node scripts/apply-gastro-creds-sync.mjs scripts/.gastro-creds-sync.json
 */
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const creds = JSON.parse(readFileSync(process.argv[2] || join(ROOT, 'scripts/.gastro-creds-sync.json'), 'utf8'));

const byName = new Map(creds.map((c) => [c.opName.toUpperCase(), c]));

function get(...names) {
  for (const n of names) {
    const hit = [...byName.entries()].find(([k]) => k.includes(n.toUpperCase()));
    if (hit) return hit[1];
  }
  return null;
}

const changes = [];

function patchJson(rel, mutator) {
  const full = join(ROOT, rel);
  const data = JSON.parse(readFileSync(full, 'utf8'));
  const before = JSON.stringify(data);
  mutator(data);
  const after = JSON.stringify(data);
  if (before !== after) {
    writeFileSync(full, JSON.stringify(data, null, 2) + '\n', 'utf8');
    changes.push(rel);
  }
}

function patchEnv(rel, updates) {
  const full = join(ROOT, rel);
  let text = readFileSync(full, 'utf8');
  let touched = false;
  for (const [key, val] of Object.entries(updates)) {
    const re = new RegExp(`^(${key}=).*`, 'm');
    if (re.test(text)) {
      const next = text.replace(re, (_match, prefix) => `${prefix}${val}`);
      if (next !== text) {
        text = next;
        touched = true;
      }
    } else {
      text += `\n${key}=${val}`;
      touched = true;
    }
  }
  if (touched) {
    writeFileSync(full, text.endsWith('\n') ? text : text + '\n', 'utf8');
    changes.push(rel);
  }
}

const amil = get('AMIL');
if (amil) {
  patchJson('Amil-Automação/config/clinics.gastroimagem.local.json', (arr) => {
    for (const c of arr) {
      c.password = amil.password;
      c.dateRange = { mode: 'range', startMonthYear: '09/2026', endMonthYear: '10/2026' };
    }
  });
  patchEnv('Amil-Automação/.env', { AMIL_PASSWORD: amil.password });
}

const brad = get('BRADESCO SAUDE - OPERADORA');
if (brad) {
  patchJson('Bradesco-Recebimento/companies.gastroimagem.local.json', (arr) => {
    for (const c of arr) {
      c.password = brad.password;
    }
  });
}

const medi = get('MEDISERVICE');
if (medi) {
  patchJson('Mediservice-Recebimento/companies.gastroimagem.local.json', (arr) => {
    for (const c of arr) {
      c.password = medi.password;
    }
  });
}

const sul = get('SUL AMERICA');
if (sul) {
  patchJson('Sulamerica-Recebimento/companies.gastroimagem.local.json', (arr) => {
    for (const c of arr) {
      c.password = sul.password;
    }
  });
}

const porto = get('PORTO SEGURO');
if (porto) {
  patchJson('PortoSeguro-Recebimento/companies.gastroimagem.local.json', (arr) => {
    for (const c of arr) {
      c.password = porto.password;
    }
  });
}

const cap = get('CAPESESP');
if (cap) {
  patchJson('CAPESESP/companies.gastro-imagem.local.json', (arr) => {
    for (const c of arr) {
      c.password = cap.password;
      c.login = cap.login;
    }
  });
}

const petro = get('PETROBRAS');
if (petro) {
  patchEnv('Petrobras-DC&DP/.env', {
    PETROBRAS_USUARIO: petro.login,
    PETROBRAS_SENHA: petro.password,
    PETROBRAS_DATA_INICIAL: '01/09/2026',
  });
}

const life = get('LIFE EMPRESARIAL');
if (life) {
  patchEnv('Life_Empresarial/.env', {
    LIFE_USUARIO: life.login,
    LIFE_SENHA: life.password,
    LIFE_MES_INICIAL: '09/2026',
    LIFE_MES_FINAL: '10/2026',
  });
}

const camarj = get('CAMARJ');
if (camarj) {
  patchEnv('Camarj_DP/.env', {
    CAMARJ_USUARIO: camarj.login,
    CAMARJ_SENHA: camarj.password,
    CAMARJ_URL: camarj.url.endsWith('/') ? camarj.url : camarj.url + '/',
    COMPETENCIA_INICIAL: '09/2026',
    COMPETENCIA_FINAL: '10/2026',
  });
}

const asse = get('ASSEFAZ');
if (asse) {
  patchEnv('Assefaz/.env', {
    ASSEFAZ_USUARIO: asse.login,
    ASSEFAZ_SENHA: asse.password,
    COMPETENCIA_INICIAL: '09/2026',
    COMPETENCIA_FINAL: '10/2026',
  });
}

const sind = get('SINDIFISCO');
if (sind) {
  patchEnv('Unafisco/.env', {
    UNAFISCO_USUARIO: sind.login,
    UNAFISCO_SENHA: sind.password,
    UNAFISCO_URL: sind.url.endsWith('/') ? sind.url : sind.url + '/',
    COMPETENCIA_INICIAL: '09/2026',
    COMPETENCIA_FINAL: '10/2026',
  });
}

const rg = get('REAL GRANDEZA');
if (rg) {
  patchEnv('RealGrandeza/.env', {
    REALGRANDEZA_USUARIO: rg.login,
    REALGRANDEZA_SENHA: rg.password,
    COMPETENCIA_INICIAL: '09/2026',
    COMPETENCIA_FINAL: '10/2026',
  });
}

const unimed = get('UNIMED LESTE');
if (unimed) {
  patchEnv('UnimedFluminense/.env', {
    UNIMEDFLU_USUARIO: unimed.login,
    UNIMEDFLU_SENHA: unimed.password,
    COMPETENCIA_INICIAL: '09/2026',
    COMPETENCIA_FINAL: '10/2026',
  });
}

const caberj = get('CABERJ INTEGRAL');
if (caberj) {
  patchEnv('Caberj/.env', {
    CABERJ_LOGIN: caberj.login,
    CABERJ_SENHA: caberj.password,
    CABERJ_MES_INICIAL: '09/2026',
    CABERJ_MES_FINAL: '10/2026',
  });
  patchEnv('IntegralSaude/.env', {
    INTEGRALSAUDE_LOGIN: caberj.login,
    INTEGRALSAUDE_SENHA: caberj.password,
    INTEGRALSAUDE_MES_INICIAL: '09/2026',
    INTEGRALSAUDE_MES_FINAL: '10/2026',
  });
}

const camperj = get('Camperj');
if (camperj) {
  patchEnv('Camperj/.env', {
    CAMPERJ_USUARIO: camperj.login,
    CAMPERJ_SENHA: camperj.password,
    CAMPERJ_MES_INICIAL: '09/2026',
    CAMPERJ_MES_FINAL: '10/2026',
  });
}

console.log('Arquivos atualizados:', changes.length ? changes.join(', ') : '(nenhuma mudança)');
