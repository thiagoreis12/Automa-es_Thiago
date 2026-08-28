import { existsSync, readFileSync } from 'fs';
import { isAbsolute, join } from 'path';
import { logger } from '../utils/logger.js';

/** Acesso ao portal Leve Saude (Solus). Login = usuario + senha do prestador. */
export interface Acesso {
  id: string;
  name: string;
  usuario: string;
  senha: string;
}

export const COMPANIES_FILE = process.env.COMPANIES_FILE
  ? isAbsolute(process.env.COMPANIES_FILE)
    ? process.env.COMPANIES_FILE
    : join(process.cwd(), process.env.COMPANIES_FILE)
  : join(process.cwd(), 'companies.local.json');

function derivarId(usuario: string, name: string): string {
  const base = (usuario || name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return base || 'acesso';
}

export function loadAcessos(filePath: string = COMPANIES_FILE): Acesso[] {
  if (!existsSync(filePath)) {
    throw new Error(
      `Arquivo de credenciais nao encontrado: ${filePath}\n` +
        `Crie-o a partir de companies.local.example.json e preencha usuario + senha.`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch (e) {
    throw new Error(`Falha ao ler ${filePath}: ${e instanceof Error ? e.message : e}`);
  }
  const arr = (Array.isArray(parsed) ? parsed : [parsed]) as Array<Partial<Acesso>>;
  const out: Acesso[] = [];
  const ids = new Set<string>();
  arr.forEach((raw, i) => {
    if (!raw || !raw.usuario || !raw.senha) {
      logger.warn(`Acesso #${i + 1} sem usuario/senha — ignorado.`);
      return;
    }
    let id = raw.id ? String(raw.id).toLowerCase() : derivarId(String(raw.usuario), String(raw.name || ''));
    if (ids.has(id)) id = `${id}-${i + 1}`;
    ids.add(id);
    out.push({ id, name: String(raw.name || raw.usuario), usuario: String(raw.usuario), senha: String(raw.senha) });
  });
  if (out.length === 0) throw new Error(`${filePath} nao tem nenhum acesso valido (usuario + senha).`);
  logger.info(`Acessos Leve Saude carregados: ${out.length} (${out.map((a) => a.id).join(', ')})`);
  return out;
}

export function getAcessoById(acessos: Acesso[], id: string): Acesso | null {
  return acessos.find((a) => a.id === id.toLowerCase()) || null;
}
