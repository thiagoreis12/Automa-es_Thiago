import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

export interface Credenciais {
  id: string;
  name: string;
  usuario: string;
  senha: string;
}

export const COMPANIES_FILE = join(process.cwd(), 'companies.local.json');

export function loadCredenciais(filePath: string = COMPANIES_FILE): Credenciais {
  if (!existsSync(filePath)) {
    throw new Error(
      `Arquivo nao encontrado: ${filePath}\nCopie companies.local.example.json e preencha usuario/senha.`
    );
  }
  const raw = JSON.parse(readFileSync(filePath, 'utf-8')) as Credenciais[];
  if (!Array.isArray(raw) || !raw.length) throw new Error('companies.local.json deve ser um array com 1 item');
  return raw[0];
}
