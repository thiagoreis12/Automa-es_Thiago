import { describe, it, expect } from 'vitest';
import { LeveClient } from '../LeveClient.js';

describe('LeveClient.extrairIdSessao', () => {
  it('pega o idSessao da URL pos-login', () => {
    expect(LeveClient.extrairIdSessao('https://web.solus.levesaude.com.br/prestador/principal.php?idSessao=58bb78da398c6dba70baaabc203b7cd7')).toBe('58bb78da398c6dba70baaabc203b7cd7');
  });
  it('retorna null se ausente', () => {
    expect(LeveClient.extrairIdSessao('https://x/prestador/index.php?erro=-1')).toBeNull();
  });
});
