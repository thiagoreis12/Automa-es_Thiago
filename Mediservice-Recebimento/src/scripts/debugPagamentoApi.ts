/**
 * Diagnóstico detalhado da API de pagamento Mediservice.
 */
import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

const PERIODO = process.argv[2] || '12/2025';
const SESSION = path.join(process.cwd(), '.session.gastroimagem.json');

function periodoToDates(periodo: string) {
  const [mes, ano] = periodo.split('/');
  const month = mes.padStart(2, '0');
  const lastDay = new Date(Number(ano), Number(month), 0).getDate();
  return {
    dtInicial: `01/${month}/${ano}`,
    dtFinal: `${String(lastDay).padStart(2, '0')}/${month}/${ano}`,
  };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ storageState: SESSION, viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();

  await page.goto(
    'https://www.mediservice.com.br/wps/portal/mediservice/mediservice/arealogada/credenciado/extratos/demonstrativo_pagamento_medico',
    { waitUntil: 'domcontentloaded' }
  );
  await page.waitForTimeout(8000);

  const storageInfo = await page.evaluate(() => {
    const raw = localStorage.getItem('privateStorage');
    if (!raw) return { hasStorage: false };
    const s = JSON.parse(raw);
    return {
      hasStorage: true,
      url: s.url,
      hasAccessToken: !!s.accessToken,
      hasRefreshToken: !!s.refreshToken,
      expiresIn: s.expiresIn,
      tokenExpired: new Date().getTime() > new Date(new Date(s.expiresIn)).getTime() - 60000,
    };
  });
  console.log('STORAGE:', JSON.stringify(storageInfo, null, 2));

  const { dtInicial, dtFinal } = periodoToDates(PERIODO);
  console.log('DATES:', dtInicial, dtFinal);

  const apiResult = await page.evaluate(
    async ({ dtInicial: ini, dtFinal: fim }) => {
      const results: Record<string, unknown> = {};
      const raw = localStorage.getItem('privateStorage');
      if (!raw) return { error: 'no privateStorage' };
      const storage = JSON.parse(raw);
      const base = storage.url + '/MediServiceWSCredenciado/api/v1';
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Bearer ' + storage.accessToken,
      };

      for (const [name, url, body] of [
        ['pdf', base + '/extrato/demonstrativo_pagamento/pdf', { dt_inicial: ini, dt_final: fim, versao_xml: '4.03.00' }],
        ['xml', base + '/extrato/demonstrativo_pagamento/xml', { Versao_Xml: '4.03.00', Dt_Inicial: ini, Dt_Final: fim }],
      ] as const) {
        try {
          const resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
          const json = await resp.json();
          results[name] = {
            httpStatus: resp.status,
            StatusCode: json.StatusCode,
            hasZip: !!json.Data?.Zipbase64,
            zipLen: json.Data?.Zipbase64?.length ?? 0,
            hasData: !!json.Data,
            dataKeys: json.Data ? Object.keys(json.Data) : [],
            Message: json.Message || json.message || json.Erro || null,
            rawPreview: JSON.stringify(json).slice(0, 500),
          };
        } catch (e) {
          results[name] = { error: String(e) };
        }
      }
      return results;
    },
    { dtInicial, dtFinal }
  );

  console.log('API RESULTS:', JSON.stringify(apiResult, null, 2));
  await browser.close();
}

main().catch(console.error);
