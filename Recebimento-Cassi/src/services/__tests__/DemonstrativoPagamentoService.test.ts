import { describe, it, expect, vi } from 'vitest';

vi.mock('@utils/logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@config/index.js', () => ({
  config: { paths: { downloads: '/tmp/downloads' } },
}));

vi.mock('../ApiClient.js', () => ({
  apiClient: { captureCookies: vi.fn(), postForm: vi.fn() },
}));

import { parseDatasPagamento } from '../DemonstrativoPagamentoService.js';

// HTML real (reduzido) da lista DemonstrativoPagamento/Consultar
const HTML = `
<table>
  <tr><th>Data do Pagamento</th><th>Exibir</th></tr>
  <tr><td>02/01/2025</td><td>
    <form action="/x/DemonstrativoPagamento/Exibir">
      <input type="hidden" name="dataPagamento" value="02/01/2025 00:00:00" />
    </form></td></tr>
  <tr><td>02/01/2025</td><td>
    <form action="/x/DemonstrativoPagamento/Exibir">
      <input type="hidden" name="dataPagamento" value="02/01/2025 00:00:00" />
    </form></td></tr>
  <tr><td>19/02/2025</td><td>
    <form action="/x/DemonstrativoPagamento/Exibir">
      <input type="hidden" name="dataPagamento" value="19/02/2025 00:00:00" />
    </form></td></tr>
</table>`;

describe('parseDatasPagamento', () => {
  it('extrai as datas de pagamento deduplicadas', () => {
    const datas = parseDatasPagamento(HTML);
    expect(datas).toEqual(['02/01/2025 00:00:00', '19/02/2025 00:00:00']);
  });

  it('retorna vazio quando nao ha forms', () => {
    expect(parseDatasPagamento('<html>nada</html>')).toEqual([]);
  });

  it('ignora forms sem dataPagamento', () => {
    const html = '<form action="/x/Exibir"><input name="outro" value="1" /></form>';
    expect(parseDatasPagamento(html)).toEqual([]);
  });
});
