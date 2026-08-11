import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { logger } from '../utils/logger.js';

/**
 * Acesso ao portal Orizon Fature (Keycloak). O arquivo local (gitignored) pode ter
 * UM objeto ou um ARRAY de acessos — cada acesso e um login (com seu proprio
 * loginUrl/user_key). Mesmo padrao multi-empresa dos bots de Recebimento.
 */
export interface Conta {
  id: string;
  usuario: string;
  senha: string;
  /** URL de login SSO (com o user_key do acesso). */
  loginUrl?: string;
  /** Prestador_Id (opcional; normalmente capturado da sessao). */
  prestadorId?: number;
}

export const CREDENCIAIS_FILE = join(process.cwd(), 'companies.local.json');

function derivarId(usuario: string, i: number): string {
  const base = (usuario || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return base || `conta${i + 1}`;
}

export function loadContas(filePath: string = CREDENCIAIS_FILE): Conta[] {
  if (!existsSync(filePath)) {
    throw new Error(
      `Arquivo de credenciais nao encontrado: ${filePath}\n` +
        `Crie-o a partir de companies.local.example.json e preencha usuario + senha (+ loginUrl).`
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch (e) {
    throw new Error(`Falha ao ler ${filePath}: ${e instanceof Error ? e.message : e}`);
  }

  const arr = (Array.isArray(raw) ? raw : [raw]) as Array<Partial<Conta>>;
  const contas: Conta[] = [];
  const idsUsados = new Set<string>();

  arr.forEach((c, i) => {
    if (!c || !c.usuario || !c.senha) {
      logger.warn(`Acesso #${i + 1} sem usuario/senha — ignorado.`);
      return;
    }
    let id = c.id ? String(c.id).toLowerCase() : derivarId(String(c.usuario), i);
    while (idsUsados.has(id)) id = `${id}-${i + 1}`;
    idsUsados.add(id);

    let loginUrl = c.loginUrl ? String(c.loginUrl) : undefined;
    // loginUrl com placeholder do .example nao serve — avisa e trata como ausente
    if (loginUrl && /SEU_USER_KEY|SEU_USUARIO|OUTRO_USUARIO|SEU_USER_KEY_DO_ACESSO/i.test(loginUrl)) {
      logger.warn(
        `Acesso "${id}": loginUrl esta com PLACEHOLDER (SEU_USER_KEY). Coloque a URL de login SSO real (com o user_key deste acesso), senao o login/re-login nao funciona.`
      );
      loginUrl = undefined;
    }

    contas.push({
      id,
      usuario: String(c.usuario),
      senha: String(c.senha),
      loginUrl,
      prestadorId: typeof c.prestadorId === 'number' ? c.prestadorId : undefined,
    });
  });

  if (contas.length === 0) {
    throw new Error(`${filePath} nao tem nenhum acesso valido (precisa de usuario + senha).`);
  }
  logger.info(`Acessos Orizon carregados: ${contas.length} (${contas.map((c) => c.id).join(', ')})`);
  return contas;
}
