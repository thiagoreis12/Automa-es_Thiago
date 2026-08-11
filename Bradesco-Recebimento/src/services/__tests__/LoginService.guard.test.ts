import { describe, it, expect, vi } from 'vitest';

// Evita efeitos colaterais dos modulos importados por LoginService
vi.mock('@utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { isPermanentLoginError } from '../LoginService';

describe('isPermanentLoginError', () => {
  it('trata credenciais invalidas como PERMANENTE (nao repetir)', () => {
    expect(isPermanentLoginError('Dados invalidos! - 0001')).toBe(true);
  });

  it('trata conta bloqueada / tentativas excedidas como PERMANENTE', () => {
    expect(isPermanentLoginError('Usuário Bloqueado. N de tentativas excedido.')).toBe(true);
    expect(isPermanentLoginError('Usuario bloqueado')).toBe(true);
  });

  it('trata senha incorreta como PERMANENTE', () => {
    expect(isPermanentLoginError('Senha incorreta')).toBe(true);
  });

  it('trata "Servico indisponivel" como TRANSITORIO (pode repetir)', () => {
    expect(isPermanentLoginError('Serviço indisponível.')).toBe(false);
  });

  it('trata "Aguarde..." como NAO permanente', () => {
    expect(isPermanentLoginError('Aguarde...')).toBe(false);
  });

  it('mensagem vazia nao e permanente', () => {
    expect(isPermanentLoginError('')).toBe(false);
  });
});
