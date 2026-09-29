import { describe, it, expect } from 'vitest';
import { KliniSession } from '../KliniSession.js';

describe('KliniSession.protocoloDoToken', () => {
  const url = (plain: string) =>
    `/pls_imprimirDemonstrativoAnalise.action?relat=${Buffer.from(plain, 'latin1').toString('base64')}`;

  it('decodifica nrSeqProtocolo do token relat (base64)', () => {
    expect(KliniSession.protocoloDoToken(url('HASH#@#nrSeqProtocolo=207239&ieItensManuais=T#@#-99'))).toBe('207239');
  });
  it('null quando nao ha relat', () => {
    expect(KliniSession.protocoloDoToken('/x.action?foo=1')).toBeNull();
  });
  it('null quando o token nao tem nrSeqProtocolo', () => {
    expect(KliniSession.protocoloDoToken(url('HASH#@#nrSeqLote=24427#@#-1'))).toBeNull();
  });
});
