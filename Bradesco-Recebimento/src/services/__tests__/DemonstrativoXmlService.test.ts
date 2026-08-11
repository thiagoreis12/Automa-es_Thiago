import { describe, it, expect, vi } from 'vitest';

vi.mock('@utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logSection: vi.fn(),
  logSuccess: vi.fn(),
}));

import { parseFormsObterDPXML } from '../DemonstrativoXmlService';

// HTML real (reduzido) retornado por obterDP.do
const HTML_UM_FORM = `
<div>...</div>
<form id="obterDPXML" name="obterDPXML" action="/PCBS-GerenciadorPortal/postHandler.do?endpoint=/PCBS-DemonstrativosTiss/obterDPXML.do" method="post">
  <input type="hidden" name="tipoDemo" value="DP" />
  <input type="hidden" name="cdReferencia" value="0000892998" />
  <input type="hidden" name="codProtocolo" value="0" />
  <input type="hidden" name="seqProtocolo" value="0" />
  <input type="hidden" name="numDemonstrativo" value="512239720" />
  <input type="hidden" name="cdQuinzena" value="1" />
</form>
`;

describe('parseFormsObterDPXML', () => {
  it('extrai os campos do form obterDPXML', () => {
    const forms = parseFormsObterDPXML(HTML_UM_FORM);
    expect(forms).toHaveLength(1);
    expect(forms[0]).toMatchObject({
      tipoDemo: 'DP',
      cdReferencia: '0000892998',
      codProtocolo: '0',
      seqProtocolo: '0',
      numDemonstrativo: '512239720',
      cdQuinzena: '1',
    });
  });

  it('extrai multiplos forms', () => {
    const html =
      HTML_UM_FORM +
      HTML_UM_FORM.replace('512239720', '512239721').replace('value="1"', 'value="2"');
    const forms = parseFormsObterDPXML(html);
    expect(forms).toHaveLength(2);
    expect(forms.map((f) => f.numDemonstrativo)).toEqual(['512239720', '512239721']);
  });

  it('ignora form sem numDemonstrativo', () => {
    const html = `<form action="/x/obterDPXML.do"><input name="cdReferencia" value="1" /></form>`;
    expect(parseFormsObterDPXML(html)).toHaveLength(0);
  });

  it('ignora forms de outros endpoints', () => {
    const html = `<form action="/x/obterCMXML.do"><input name="numDemonstrativo" value="9" /></form>`;
    expect(parseFormsObterDPXML(html)).toHaveLength(0);
  });

  it('retorna vazio para HTML sem forms', () => {
    expect(parseFormsObterDPXML('<html><body>nada</body></html>')).toHaveLength(0);
  });
});
