import { describe, it, expect } from 'vitest';
import { writeFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadAcessos, getAcessoById } from '../companies.js';

function tmpFile(content: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), 'leve-'));
  const f = join(dir, 'companies.local.json');
  writeFileSync(f, JSON.stringify(content));
  return f;
}

describe('loadAcessos', () => {
  it('lê um array de acessos e deriva id do usuario quando ausente', () => {
    const f = tmpFile([{ name: 'PRONTOBABY', usuario: 'prontobaby', senha: 'x' }]);
    const acessos = loadAcessos(f);
    expect(acessos).toHaveLength(1);
    expect(acessos[0].id).toBe('prontobaby');
  });

  it('ignora acesso sem usuario/senha e desambigua ids repetidos', () => {
    const f = tmpFile([
      { id: 'a', name: 'X', usuario: 'u', senha: 's' },
      { id: 'a', name: 'Y', usuario: 'u2', senha: 's2' },
      { name: 'sem', usuario: '', senha: '' },
    ]);
    const acessos = loadAcessos(f);
    expect(acessos.map((a) => a.id)).toEqual(['a', 'a-2']);
  });

  it('getAcessoById é case-insensitive', () => {
    const f = tmpFile([{ id: 'PB', name: 'X', usuario: 'u', senha: 's' }]);
    const acessos = loadAcessos(f);
    expect(getAcessoById(acessos, 'pb')?.id).toBe('pb');
  });
});
