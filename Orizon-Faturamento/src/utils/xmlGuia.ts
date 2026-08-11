import zlib from 'zlib';

/**
 * O campo `Xml_Guia` da API do Fature vem como **base64(zlib(XML))** (header zlib "eJy...").
 * Descomprime e devolve o Buffer com o XML TISS original (bytes iso-8859-1). Se ja vier XML
 * cru, devolve como esta. null se nao der pra decodificar.
 */
export function descomprimirXmlGuia(xmlGuia: string): Buffer | null {
  const t = (xmlGuia || '').trim();
  if (!t) return null;
  if (t.startsWith('<?xml') || t.startsWith('<')) return Buffer.from(t, 'latin1'); // ja e XML cru
  let buf: Buffer;
  try {
    buf = Buffer.from(t, 'base64');
  } catch {
    return null;
  }
  for (const fn of [zlib.inflateSync, zlib.gunzipSync, zlib.inflateRawSync]) {
    try {
      return fn(buf);
    } catch {
      /* tenta o proximo formato */
    }
  }
  return null;
}
