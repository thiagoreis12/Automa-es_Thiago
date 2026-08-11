import { describe, it, expect } from 'vitest';
import zlib from 'zlib';
import { descomprimirXmlGuia } from '../xmlGuia.js';

const XML = '<?xml version="1.0" encoding="iso-8859-1"?><ctm_consultaGuia><numeroGuiaPrestador>123</numeroGuiaPrestador></ctm_consultaGuia>';

describe('descomprimirXmlGuia', () => {
  it('decodifica base64(zlib(XML)) -> XML original (formato real da API)', () => {
    const b64 = zlib.deflateSync(Buffer.from(XML, 'latin1')).toString('base64');
    expect(b64.startsWith('eJy')).toBe(true); // header zlib, como o portal manda
    const out = descomprimirXmlGuia(b64);
    expect(out).not.toBeNull();
    expect(out!.toString('latin1')).toBe(XML);
  });

  it('tambem aceita gzip', () => {
    const b64 = zlib.gzipSync(Buffer.from(XML, 'latin1')).toString('base64');
    expect(descomprimirXmlGuia(b64)!.toString('latin1')).toBe(XML);
  });

  it('XML cru passa direto', () => {
    expect(descomprimirXmlGuia(XML)!.toString('latin1')).toBe(XML);
  });

  it('vazio -> null', () => {
    expect(descomprimirXmlGuia('')).toBeNull();
  });
});
