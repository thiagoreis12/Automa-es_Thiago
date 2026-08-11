import { describe, it, expect } from 'vitest';
import { XmlDownloadService, sanitizeSegment } from '../XmlDownloadService';
import type { ProtocoloApiItem } from '../ProtocoloApiService';
import type { ApiClient } from '../ApiClient';

const protocoloExemplo: ProtocoloApiItem = {
  operadora: 'BRADESCO SAUDE',
  protocolo: '340228343111',
  dataEnvio: '09/06/2026',
  versao: '4.02.00',
  cdReferencia: '919202',
  seqProtocolo: '50911059',
  codProtocolo: '340228343111',
  dataProtocolo: '09/06/2026', // guardado com barras na listagem
  cdOperadora: '5711',
};

function makeService(numeroControle = '10811826306652281081182630665228'): XmlDownloadService {
  return new XmlDownloadService({} as ApiClient, numeroControle);
}

describe('XmlDownloadService.buildXmlUrl', () => {
  it('monta a URL do obterCMXML.do com todos os parametros esperados', () => {
    const url = makeService().buildXmlUrl(protocoloExemplo);
    const qs = new URLSearchParams(url.split('?')[1]);

    expect(url.startsWith('/PCBS-DemonstrativosTiss/obterCMXML.do?')).toBe(true);
    expect(qs.get('cdReferencia')).toBe('919202');
    expect(qs.get('codProtocolo')).toBe('340228343111');
    expect(qs.get('seqProtocolo')).toBe('50911059');
    expect(qs.get('versao')).toBe('4.02.00');
    expect(qs.get('cdOperadora')).toBe('5711');
    expect(qs.get('numeroControle')).toBe('10811826306652281081182630665228');
    expect(qs.get('site')).toBe('Referenciado');
    expect(qs.get('tipoXML')).toBe('4.02.00');
  });

  it('converte a data do protocolo de barras para pontos (formato do portal)', () => {
    const url = makeService().buildXmlUrl(protocoloExemplo);
    const qs = new URLSearchParams(url.split('?')[1]);
    expect(qs.get('dataProtocolo')).toBe('09.06.2026');
  });

  it('remove zeros a esquerda do cdReferencia', () => {
    const url = makeService().buildXmlUrl({ ...protocoloExemplo, cdReferencia: '00919202' });
    const qs = new URLSearchParams(url.split('?')[1]);
    expect(qs.get('cdReferencia')).toBe('919202');
  });
});

describe('sanitizeSegment', () => {
  it('remove caracteres invalidos para nome de arquivo/pasta', () => {
    expect(sanitizeSegment('clinica/indicare')).toBe('clinica_indicare');
    expect(sanitizeSegment('a:b*c?')).toBe('a_b_c_');
  });

  it('mantem nomes validos', () => {
    expect(sanitizeSegment('inepinstituto')).toBe('inepinstituto');
    expect(sanitizeSegment('340228343111')).toBe('340228343111');
  });

  it('usa fallback para string vazia', () => {
    expect(sanitizeSegment('   ')).toBe('sem_nome');
  });
});
