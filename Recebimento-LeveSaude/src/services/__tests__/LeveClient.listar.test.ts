import { describe, it, expect } from 'vitest';
import { LeveClient } from '../LeveClient.js';
import type { HttpResponse } from '../HttpClient.js';

const LISTA_HTML = `
<form id="form1" action="demonstrativos.php">
  <input type="hidden" name="csrf_token" value="tok32tok32tok32tok32tok32tok32to">
  <input type="hidden" name="SubForm" value="1">
  <input type="hidden" name="executante_id" value="27376402">
</form>
<table><tr>
  <td><input type="checkbox"></td><td>22/06/2026</td><td>11701</td><td>REF</td>
  <td>1.000,00</td><td>0,00</td><td>0,00</td><td>1.000,00</td><td>19/06/2026</td>
  <td><a onclick="demonstrativoPgtoXML('383521165');"></a></td>
</tr></table>`;

function fakeHttp(captura: { body?: string; url?: string }) {
  return {
    setCookiesFromPairs(): void {},
    async get(): Promise<HttpResponse> { return { status: 200, url: 'x', html: LISTA_HTML }; },
    async postForm(url: string, fields: Record<string, string>): Promise<HttpResponse> {
      captura.url = url;
      captura.body = new URLSearchParams(fields).toString();
      return { status: 200, url: 'x', html: LISTA_HTML };
    },
  } as unknown as import('../HttpClient.js').HttpClient;
}

describe('LeveClient.listarPagamentos', () => {
  it('POSTa com tipoPesquisa=V, periodo e congenere; retorna Pagamento[]', async () => {
    const cap: { body?: string; url?: string } = {};
    const c = new LeveClient({ id: 'pb', name: 'X', usuario: 'u', senha: 's' }, fakeHttp(cap));
    c.semear('58bb78da398c6dba70baaabc203b7cd7', {});
    const pags = await c.listarPagamentos('1', '01/06/2026', '30/06/2026');
    expect(pags.map((p) => p.idPagamento)).toEqual(['383521165']);
    expect(cap.body).toContain('tipoPesquisa=V');
    expect(cap.body).toContain('enviar=Listar'); // valor do botao submit; 'enviar=1' retorna vazio
    expect(cap.body).toContain('congenere=1');
    expect(decodeURIComponent(cap.body!)).toContain('data_ini=01/06/2026');
    expect(decodeURIComponent(cap.body!)).toContain('data_fim=30/06/2026');
    expect(cap.url).toContain('demonstrativos.php');
    expect(cap.url).toContain('idSessao=58bb78da398c6dba70baaabc203b7cd7');
  });
});
