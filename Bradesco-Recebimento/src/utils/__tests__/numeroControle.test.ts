import { describe, it, expect } from 'vitest';
import { extractNumeroControle } from '../numeroControle';

describe('extractNumeroControle', () => {
  it('extrai do corpo da home pos-login (nroControle)', () => {
    const body = 'portal=S&nroControle=10811826306652281081182630665228&area=home';
    expect(extractNumeroControle(body)).toBe('10811826306652281081182630665228');
  });

  it('extrai da URL do download (numeroControle)', () => {
    const url =
      'https://wwws.bradescosaude.com.br/PCBS-DemonstrativosTiss/obterCMXML.do?cdReferencia=919202&numeroControle=10811826306652281081182630665228&site=Referenciado';
    expect(extractNumeroControle(url)).toBe('10811826306652281081182630665228');
  });

  it('extrai mesmo quando o valor vem URL-encoded (%3D)', () => {
    const encoded = 'endpoint=filtro.do%3FnroControle%3D10811826306652281081182630665228%26portal%3DS';
    expect(extractNumeroControle(encoded)).toBe('10811826306652281081182630665228');
  });

  it('aceita a variante NroControle (N maiusculo)', () => {
    expect(extractNumeroControle('NroControle=ABC1234567890DEF1234')).toBe('ABC1234567890DEF1234');
  });

  it('retorna null quando nao ha token', () => {
    expect(extractNumeroControle('portal=S&area=home')).toBeNull();
    expect(extractNumeroControle('')).toBeNull();
  });

  it('nao quebra com % soltos invalidos (beacons de telemetria)', () => {
    expect(() => extractNumeroControle('$a=1%7C1%invalid%%&nroControle=DEADBEEF12345678')).not.toThrow();
    expect(extractNumeroControle('$a=1%7C1%invalid%%&nroControle=DEADBEEF12345678')).toBe('DEADBEEF12345678');
  });
});
