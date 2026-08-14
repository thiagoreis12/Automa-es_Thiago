/** Testa descriptografia da resposta de pagamento Mediservice. */
import { chromium } from 'playwright';
import CryptoJS from 'crypto-js';
import * as path from 'path';

const SESSION = path.join(process.cwd(), '.session.gastroimagem.json');
const SALT = CryptoJS.enc.Base64.parse('bTNkMVMmcnZpY2VfUzRMdA==');

function decryptAES(encrypted: string, keyStr: string): string {
  const t = CryptoJS.enc.Utf8.parse(atob(keyStr));
  const n = CryptoJS.PBKDF2(t, SALT, { keySize: 12, iterations: 1000, hasher: CryptoJS.algo.SHA1 });
  const hex = CryptoJS.enc.Hex.stringify(n);
  const key = CryptoJS.enc.Hex.parse(hex.substring(0, 64));
  const iv = CryptoJS.enc.Hex.parse(hex.substring(64));
  const dec = CryptoJS.AES.decrypt(encrypted, key, { iv });
  return CryptoJS.enc.Utf16LE.stringify(dec);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({ storageState: SESSION })).newPage();
  await page.goto(
    'https://www.mediservice.com.br/wps/portal/mediservice/mediservice/arealogada/credenciado/extratos/demonstrativo_pagamento_medico',
    { waitUntil: 'domcontentloaded' }
  );
  await page.waitForTimeout(6000);

  const result = await page.evaluate(async () => {
    const raw = localStorage.getItem('privateStorage')!;
    const storage = JSON.parse(raw);
    const base = storage.url + '/MediServiceWSCredenciado/api/v1';
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: 'Bearer ' + storage.accessToken,
    };
    const keyResp = await fetch(storage.url + '/institucional/WSInstitucional/api/v1/img/svg', { headers });
    const keyText = await keyResp.text();
    const xmlResp = await fetch(base + '/extrato/demonstrativo_pagamento/xml', {
      method: 'POST',
      headers,
      body: JSON.stringify({ Versao_Xml: '4.03.00', Dt_Inicial: '01/12/2025', Dt_Final: '31/12/2025' }),
    });
    const xmlJson = await xmlResp.json();
    return { keyText: keyText.slice(0, 200), xmlJson: { StatusCode: xmlJson.StatusCode, EncryptedData: xmlJson.EncryptedData, hasData: !!xmlJson.Data, hasMessage: !!xmlJson.Message, msgLen: xmlJson.Message?.length } };
  });

  console.log('RAW:', JSON.stringify(result, null, 2));

  // key might be JSON string
  let keyStr = result.keyText;
  try {
    const parsed = JSON.parse(keyStr);
    keyStr = typeof parsed === 'string' ? parsed : parsed.key || parsed.data || keyStr;
  } catch { /* raw */ }

  const full = await page.evaluate(async () => {
    const raw = localStorage.getItem('privateStorage')!;
    const storage = JSON.parse(raw);
    const base = storage.url + '/MediServiceWSCredenciado/api/v1';
    const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + storage.accessToken };
    const xmlResp = await fetch(base + '/extrato/demonstrativo_pagamento/xml', {
      method: 'POST',
      headers,
      body: JSON.stringify({ Versao_Xml: '4.03.00', Dt_Inicial: '01/12/2025', Dt_Final: '31/12/2025' }),
    });
    return xmlResp.json();
  });

  if (full.Message) {
    try {
      const dec = decryptAES(full.Message, keyStr.replace(/^"|"$/g, ''));
      console.log('DECRYPTED Message preview:', dec.slice(0, 300));
    } catch (e) {
      console.log('Decrypt Message failed:', e);
    }
  }
  if (full.Data && typeof full.Data === 'string') {
    try {
      const dec = decryptAES(full.Data, keyStr.replace(/^"|"$/g, ''));
      const parsed = JSON.parse(dec);
      console.log('DECRYPTED Data keys:', Object.keys(parsed));
      console.log('Has Zipbase64:', !!parsed.Zipbase64, 'len:', parsed.Zipbase64?.length);
    } catch (e) {
      console.log('Decrypt Data failed:', e);
    }
  }

  await browser.close();
}

main().catch(console.error);
