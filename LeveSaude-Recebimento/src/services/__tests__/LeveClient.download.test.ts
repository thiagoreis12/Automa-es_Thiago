import { describe, it, expect } from 'vitest';
import { existsSync, rmSync, readFileSync, readdirSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import AdmZip from 'adm-zip';
import { LeveClient } from '../LeveClient.js';
import type { HttpClient } from '../HttpClient.js';

const XML = '<?xml version="1.0"?><ans:mensagemTISS>x</ans:mensagemTISS>';

/** ZIP com 1 entrada (guia.xml). */
function zipComXml(): Buffer {
  return zipComXmls(['guia.xml']);
}

/** ZIP com N entradas .xml (a analise vem com varias). */
function zipComXmls(nomes: string[]): Buffer {
  const zip = new AdmZip();
  for (const n of nomes) zip.addFile(n, Buffer.from(XML, 'latin1'));
  return zip.toBuffer();
}

/** HttpClient fake programavel por respostas de postForm/get/getBuffer. */
function fakeHttp(handlers: {
  postForm?: (url: string, fields: Record<string, string>) => { status: number; url: string; html: string };
  get?: (url: string) => { status: number; url: string; html: string };
  getBuffer?: (url: string) => { status: number; buffer: Buffer };
  capture?: { posts: Array<{ url: string; fields: Record<string, string> }>; gets: string[]; buffers: string[] };
}): HttpClient {
  const cap = handlers.capture;
  return {
    setCookiesFromPairs() {},
    async postForm(url: string, fields: Record<string, string>) {
      cap?.posts.push({ url, fields });
      return handlers.postForm ? handlers.postForm(url, fields) : { status: 200, url, html: '' };
    },
    async get(url: string) {
      cap?.gets.push(url);
      return handlers.get ? handlers.get(url) : { status: 200, url, html: '' };
    },
    async getBuffer(url: string) {
      cap?.buffers.push(url);
      return handlers.getBuffer ? handlers.getBuffer(url) : { status: 200, buffer: zipComXml() };
    },
  } as unknown as HttpClient;
}

function novoClient(http: HttpClient): LeveClient {
  const c = new LeveClient({ id: 'pb', name: 'X', usuario: 'u', senha: 's' }, http);
  c.semear('58bb78da398c6dba70baaabc203b7cd7', {}, 'CSRF32CSRF32CSRF32CSRF32CSRF32AB');
  return c;
}

describe('LeveClient.extrairTodosXml', () => {
  it('extrai TODOS os .xml do zip preservando os nomes', () => {
    const xmls = LeveClient.extrairTodosXml(zipComXmls(['a_1.xml', 'a_2.xml', 'a_3.xml']));
    expect(xmls.map((x) => x.nome)).toEqual(['a_1.xml', 'a_2.xml', 'a_3.xml']);
    expect(xmls[0].data.toString('latin1')).toContain('mensagemTISS');
  });
  it('trata XML cru (nao-zip) como 1 entrada sem nome', () => {
    const xmls = LeveClient.extrairTodosXml(Buffer.from(XML, 'latin1'));
    expect(xmls).toHaveLength(1);
    expect(xmls[0].nome).toBe('');
  });
  it('retorna [] p/ buffer que nao e zip nem xml', () => {
    expect(LeveClient.extrairTodosXml(Buffer.from('<html>erro</html>'))).toEqual([]);
  });
});

describe('LeveClient.parseJson', () => {
  it('parseia JSON de controle e ignora nao-JSON', () => {
    expect(LeveClient.parseJson('{"status":"A","id":9}')?.status).toBe('A');
    expect(LeveClient.parseJson('<script>x</script>')).toBeNull();
  });
});

describe('LeveClient.baixarPagamentoXml', () => {
  it('POSTa ppre+SubForm=S, segue o window.location, baixa o zip e grava os XML (nome original)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-pg-'));
    const cap = { posts: [] as Array<{ url: string; fields: Record<string, string> }>, gets: [] as string[], buffers: [] as string[] };
    const http = fakeHttp({
      capture: cap,
      postForm: (url) => ({ status: 200, url, html: `<script>window.location='/temp/demonstrativoPgtoXml_383521165.zip?idSessao=x'</script>` }),
      getBuffer: () => ({ status: 200, buffer: zipComXmls(['demonstrativoPgtoXml_383521165.xml']) }),
    });
    const c = novoClient(http);

    const n = await c.baixarPagamentoXml('383521165', dir);
    expect(n).toBe(1);
    const salvo = join(dir, 'Demonstrativo de Pagamento', 'demonstrativoPgtoXml_383521165.xml');
    expect(existsSync(salvo)).toBe(true);
    expect(readFileSync(salvo, 'latin1')).toContain('mensagemTISS');
    expect(cap.posts[0].fields.ppre).toBe('383521165');
    expect(cap.posts[0].fields.SubForm).toBe('S');
    expect(cap.buffers[0]).toContain('/temp/demonstrativoPgtoXml_383521165.zip');
    rmSync(dir, { recursive: true, force: true });
  });

  it('retorna 0 se a resposta nao tem redirect', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-pg2-'));
    const c = novoClient(fakeHttp({ postForm: (url) => ({ status: 200, url, html: 'sem script' }) }));
    expect(await c.baixarPagamentoXml('1', dir)).toBe(0);
    expect(existsSync(join(dir, 'Demonstrativo de Pagamento'))).toBe(false);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('LeveClient.baixarAnaliseXml', () => {
  it('enfileira, faz poll ate F e grava TODOS os XML do zip (varios) com nomes originais', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-an-'));
    const cap = { posts: [] as Array<{ url: string; fields: Record<string, string> }>, gets: [] as string[], buffers: [] as string[] };
    const nomes = ['demonstrativo_1.xml', 'demonstrativo_2.xml', 'demonstrativo_3.xml', 'demonstrativo_4.xml', 'demonstrativo_5.xml', 'demonstrativo_6.xml'];
    let polls = 0;
    const http = fakeHttp({
      capture: cap,
      postForm: (url) => ({ status: 200, url, html: '{"status":"A"}' }),
      get: (url) => {
        polls++;
        return { status: 200, url, html: polls < 2 ? '{"status":"I"}' : '{"status":"F","id":"777"}' };
      },
      getBuffer: () => ({ status: 200, buffer: zipComXmls(nomes) }),
    });
    const c = novoClient(http);

    const n = await c.baixarAnaliseXml('383539648', dir, { intervaloMs: 1, maxTentativas: 10 });
    expect(n).toBe(6); // os 6 XML do zip, nao 1
    const files = readdirSync(join(dir, 'Demonstrativo de Analise')).sort(); // pasta unica, sem subpasta por ppre
    expect(files).toEqual(nomes.map((n) => `383539648_${n}`).sort()); // nome sempre prefixado com o ppre
    expect(cap.posts[0].fields.selected_ppre).toBe('383539648');
    expect(cap.gets.every((u) => u.includes('check_ppre=383539648') && !u.includes('download_id'))).toBe(true);
    expect(cap.buffers.some((u) => u.includes('download_id=777') && u.includes('ppre=383539648'))).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });

  it('retorna 0 se o processamento volta erro (E)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-an2-'));
    const http = fakeHttp({
      postForm: (url) => ({ status: 200, url, html: '{"status":"A","id":"5"}' }),
      get: (url) => ({ status: 200, url, html: '{"status":"E","erro":"falhou"}' }),
    });
    const c = novoClient(http);
    expect(await c.baixarAnaliseXml('1', dir, { intervaloMs: 1, maxTentativas: 5 })).toBe(0);
    rmSync(dir, { recursive: true, force: true });
  });

  it('retorna 0 se nao finaliza no limite de tentativas', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-an3-'));
    const http = fakeHttp({
      postForm: (url) => ({ status: 200, url, html: '{"status":"I"}' }),
      get: (url) => ({ status: 200, url, html: '{"status":"I"}' }),
    });
    const c = novoClient(http);
    expect(await c.baixarAnaliseXml('1', dir, { intervaloMs: 1, maxTentativas: 3 })).toBe(0);
    rmSync(dir, { recursive: true, force: true });
  });

  it('fail-fast: enfileiramento sem resposta JSON (sessao caiu) nao entra no poll', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-an4-'));
    const cap = { posts: [] as Array<{ url: string; fields: Record<string, string> }>, gets: [] as string[], buffers: [] as string[] };
    const http = fakeHttp({
      capture: cap,
      postForm: (url) => ({ status: 200, url, html: '<html>sessao expirada</html>' }),
    });
    const c = novoClient(http);
    expect(await c.baixarAnaliseXml('1', dir, { intervaloMs: 1, maxTentativas: 20 })).toBe(0);
    expect(cap.gets).toHaveLength(0);
    rmSync(dir, { recursive: true, force: true });
  });
});
