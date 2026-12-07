// Camarj — baixa o XML do Demonstrativo de Pagamento Médico de cada data de pagamento
// Portal do Credenciado TopSaúde: https://camarj.topsaude.com.br/PortalCredenciado/
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');
const AdmZip = require('adm-zip');
const cfg = require('./config');
const { isForceRedownload } = require(path.join(__dirname, '..', 'lib', 'forceRedownload.js'));

const LOG_FILE = path.join(__dirname, 'log_camarj.txt');
const PASTA_CONCLUIDOS = path.join(__dirname, '.concluidos');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(msg) {
  const linha = `[${new Date().toLocaleString('pt-BR')}] ${msg}`;
  console.log(linha);
  fs.appendFileSync(LOG_FILE, linha + '\n');
}

async function salvarDebug(page, nome) {
  try {
    fs.mkdirSync(cfg.PASTA_DEBUG, { recursive: true });
    const base = path.join(cfg.PASTA_DEBUG, `${nome}_${Date.now()}`);
    await page.screenshot({ path: `${base}.png`, fullPage: true });
    fs.writeFileSync(`${base}.html`, await page.content());
  } catch { /* debug é opcional */ }
}

async function fecharComunicados(page) {
  // Fecha só pelo "×" do bootbox; o botão "Li e aceito" registra aceite e não deve ser clicado.
  for (let i = 0; i < 5; i++) {
    const fechou = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('.bootbox-close-button')].filter((b) => b.offsetParent !== null);
      btns.forEach((b) => b.click());
      return btns.length;
    });
    if (!fechou) return;
    await sleep(800);
  }
}

async function login(page) {
  log(`Abrindo ${cfg.URL_LOGIN}`);
  await page.goto(cfg.URL_LOGIN, { waitUntil: 'networkidle2', timeout: 90000 });
  await page.waitForSelector('#usuario', { visible: true, timeout: 60000 });
  await page.type('#usuario', cfg.USUARIO, { delay: 30 });
  await page.type('#senha', cfg.SENHA, { delay: 30 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 90000 }).catch(() => {}),
    page.click('#login-submit'),
  ]);
  await page.waitForSelector('a[data-href*="DemonstrativoPagamentoMedico"]', { timeout: 60000 });
  await sleep(2000);
  await fecharComunicados(page);
  log('Login OK');
}

async function abrirDemonstrativoPagamento(page) {
  await fecharComunicados(page);
  await page.evaluate(() => {
    const a = document.querySelector('a[data-href*="DemonstrativoPagamentoMedico"]');
    if (window.jQuery) window.jQuery(a).trigger('click');
    else a.click();
  });
  await page.waitForSelector('#mesAnoRef', { timeout: 60000 });
  await sleep(1500);
  await fecharComunicados(page);
}

async function selecionarCompetencia(page, valor) {
  const resp = page
    .waitForResponse((r) => r.url().includes('Demonstrativo/ExtratoPagamento'), { timeout: 60000 })
    .catch(() => null);
  await page.evaluate((v) => {
    const sel = document.querySelector('#mesAnoRef');
    sel.value = v;
    if (window.jQuery) window.jQuery(sel).trigger('change');
    else sel.dispatchEvent(new Event('change', { bubbles: true }));
  }, valor);
  await resp;
  await sleep(1500);
  // Mostra todas as linhas da tabela (sem paginação) para enxergar todas as datas.
  await page.evaluate(() => {
    try {
      const $ = window.jQuery;
      if ($ && $.fn.dataTable && $.fn.dataTable.isDataTable('#tableResultado')) {
        $('#tableResultado').DataTable().page.len(-1).draw();
      }
    } catch { /* tabela sem DataTables */ }
  });
  await sleep(500);
  return page.evaluate(() =>
    [...document.querySelectorAll('#tableResultado a.dt-pagamento')].map((a) => ({
      data: a.textContent.trim(),
      titulo: (a.closest('tr')?.querySelector('.titulo')?.textContent || '').trim(),
    }))
  );
}

async function abrirDetalhe(page, indice) {
  const resp = page
    .waitForResponse((r) => r.url().includes('Demonstrativo/demonstrativoPagamento'), { timeout: 60000 })
    .catch(() => null);
  await page.evaluate((i) => {
    const a = document.querySelectorAll('#tableResultado a.dt-pagamento')[i];
    if (window.jQuery) window.jQuery(a).trigger('click');
    else a.click();
  }, indice);
  await resp;
  await page.waitForSelector('#gerarXml', { visible: true, timeout: 60000 });
  await sleep(800);
}

// Mesma URL que o botão #gerarXml monta no portal.
async function baixarXml(page) {
  return page.evaluate(async () => {
    const url = new URL(
      `../Demonstrativos/DownloadXML?tipo=P&ansOperadora=${operadora.num_operadora_ans}&paramPesquisa=${remessa_unica}`,
      location.href
    ).href;
    const r = await fetch(url, { credentials: 'include' });
    const bytes = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return {
      url,
      status: r.status,
      disposition: r.headers.get('content-disposition') || '',
      base64: btoa(bin),
    };
  });
}

function nomeBase(data, titulo) {
  const d = data.replace(/\//g, '-');
  return titulo ? `DP_Camarj_${d}_${titulo}` : `DP_Camarj_${d}`;
}

function escaparRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Marcador de "zip com vários XML gravado por inteiro" (fica na pasta da automação, não na do operador).
function marcadorConcluido(pasta, base) {
  const chave = crypto.createHash('sha1').update(path.join(pasta, base)).digest('hex');
  return path.join(PASTA_CONCLUIDOS, `${chave}.ok`);
}

// `{base}.ext` é arquivo único; `{base}_N.ext` (zip com vários) só conta com o marcador de conclusão.
function jaBaixado(pasta, base) {
  const arquivos = fs.readdirSync(pasta);
  const unico = new RegExp(`^${escaparRegex(base)}\\.[^.]+$`);
  if (arquivos.some((f) => unico.test(f))) return true;
  const parte = new RegExp(`^${escaparRegex(base)}_\\d+\\.[^.]+$`);
  return arquivos.some((f) => parte.test(f)) && fs.existsSync(marcadorConcluido(pasta, base));
}

function pareceXml(dados) {
  const inicio = dados.slice(0, 600).toString('utf8').replace(/^\uFEFF/, '').trim();
  return inicio.startsWith('<') && !/<RetornoErro>|<!DOCTYPE html|<html/i.test(inicio);
}

// Valida tudo antes de gravar; grava em .parcial e só renomeia no fim, para um download
// inválido ou interrompido não contar como baixado.
function gravarXml(buf, pasta, base) {
  const arquivos = [];
  if (buf.slice(0, 2).toString() === 'PK') {
    const zip = new AdmZip(buf);
    const entradas = zip.getEntries().filter((e) => !e.isDirectory);
    entradas.forEach((e, i) => {
      const sufixo = entradas.length > 1 ? `_${i + 1}` : '';
      arquivos.push({ destino: path.join(pasta, `${base}${sufixo}${path.extname(e.entryName) || '.xml'}`), dados: e.getData() });
    });
  } else {
    arquivos.push({ destino: path.join(pasta, `${base}.xml`), dados: buf });
  }
  if (!arquivos.length) throw new Error('portal devolveu um zip vazio');
  const invalido = arquivos.find((a) => !pareceXml(a.dados));
  if (invalido) throw new Error(`conteúdo não é um XML válido (${path.basename(invalido.destino)})`);

  const marcador = marcadorConcluido(pasta, base);
  fs.rmSync(marcador, { force: true });
  const renomeados = [];
  try {
    for (const a of arquivos) fs.writeFileSync(`${a.destino}.parcial`, a.dados);
    for (const a of arquivos) {
      fs.renameSync(`${a.destino}.parcial`, a.destino);
      renomeados.push(a.destino);
    }
    if (arquivos.length > 1) {
      fs.mkdirSync(PASTA_CONCLUIDOS, { recursive: true });
      fs.writeFileSync(marcador, renomeados.map((d) => path.basename(d)).join('\n'));
    }
  } catch (err) {
    for (const d of renomeados) fs.rmSync(d, { force: true });
    for (const a of arquivos) fs.rmSync(`${a.destino}.parcial`, { force: true });
    throw err;
  }
  return arquivos.map((a) => a.destino);
}

// ---------- Demonstrativo de Conta Médica (Análise de Conta) — XML via API ----------
//
// Mesmas chamadas que a tela "Demonstrativo de Conta Médica" faz:
//   api/Demonstrativo/ExtratoPagamentoCm      → meses de referência (mes_ano_ref "MM/AAAA")
//   api/Demonstrativo/DemonstrativoPagamentoCm1 → HTML com os lotes (num_grd) do mês
//   Demonstrativos/DownloadXML?tipo=C&paramPesquisa=<lote> → zip com o XML DEMONSTRATIVO_ANALISE_CONTA
// Somente leitura: nenhuma dessas rotas grava nada no portal.

async function abrirDemonstrativoConta(page) {
  await fecharComunicados(page);
  await page.evaluate(() => {
    const a = document.querySelector('a[data-href*="DemonstrativoContaMedica"]');
    if (window.jQuery) window.jQuery(a).trigger('click');
    else a.click();
  });
  await page.waitForSelector('#codPrestador', { timeout: 60000 });
  await sleep(2000);
  await fecharComunicados(page);
}

async function listarMesesConta(page) {
  return page.evaluate(async () => {
    const dados = { codPrestador: jQuery('#codPrestador').val(), codOperadora: jQuery('#codOperadora').val() };
    const meses = await jQuery.ajax({
      url: 'https://camarj.topsaude.com.br:443/api/APICredenciado/api/Demonstrativo/ExtratoPagamentoCm',
      type: 'POST',
      dataType: 'json',
      data: JSON.stringify(dados),
    });
    return (meses || []).map((m) => m.mes_ano_ref);
  });
}

async function listarLotesConta(page, mesAnoRef) {
  return page.evaluate(async (mesAnoRef) => {
    const dados = {
      codPrestador: jQuery('#codPrestador').val(),
      codOperadora: jQuery('#codOperadora').val(),
      mesAnoRef: '01/' + mesAnoRef,
    };
    const html = await jQuery.ajax({
      url: 'https://camarj.topsaude.com.br:443/api/APICredenciado/api/Demonstrativo/DemonstrativoPagamentoCm1',
      type: 'POST',
      dataType: 'html',
      data: JSON.stringify(dados),
    });
    const div = document.createElement('div');
    div.innerHTML = html || '';
    return [...new Set([...div.querySelectorAll('a')].map((a) => a.textContent.trim()).filter(Boolean))];
  }, mesAnoRef);
}

async function baixarXmlConta(page, lote) {
  return page.evaluate(async (lote) => {
    const url = new URL(
      `../Demonstrativos/DownloadXML?tipo=C&ansOperadora=${operadora.num_operadora_ans}&paramPesquisa=${lote}`,
      location.href
    ).href;
    const r = await fetch(url, { credentials: 'include' });
    const bytes = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { status: r.status, base64: btoa(bin) };
  }, lote);
}

// true se o XML (ou algum XML do zip) traz guias — XML só com erro/cabeçalho não serve para a plataforma.
function temGuias(buf) {
  const textos =
    buf.slice(0, 2).toString() === 'PK'
      ? new AdmZip(buf).getEntries().filter((e) => !e.isDirectory).map((e) => e.getData().toString('utf8'))
      : [buf.toString('utf8')];
  return textos.some((t) => /<(ans:)?relacaoGuias>/i.test(t));
}

async function processarAnaliseConta(page, pasta, resumo) {
  log('');
  log('— Demonstrativo de Conta Médica (Análise de Conta) —');
  log(`Pasta de saída: ${pasta}`);
  fs.mkdirSync(pasta, { recursive: true });
  await abrirDemonstrativoConta(page);

  const meses = await listarMesesConta(page);
  const alvo = meses
    .filter((m) => cfg.competenciaNoPeriodo(`01/${m}`))
    .sort((a, b) => a.slice(3) + a.slice(0, 2) < b.slice(3) + b.slice(0, 2) ? -1 : 1);
  log(`Meses de Conta Médica no portal dentro do período: ${alvo.join(', ') || 'nenhum'}`);

  for (const mes of alvo) {
    let lotes = [];
    try {
      lotes = await listarLotesConta(page, mes);
    } catch (e) {
      log(`  ${mes}: erro ao listar lotes — ${e.message || e.statusText || e}`);
      resumo.erros.push(`Conta ${mes}: listar lotes`);
      continue;
    }
    log(`${mes}: ${lotes.length} lote(s) — ${lotes.join(', ')}`);

    for (const lote of lotes) {
      const base = `DC_Camarj_${mes.replace('/', '-')}_lote${lote}`;
      if (jaBaixado(pasta, base) && !isForceRedownload()) {
        log(`  Lote ${lote}: já baixado, pulando`);
        resumo.pulados++;
        continue;
      }
      try {
        const r = await baixarXmlConta(page, lote);
        const buf = Buffer.from(r.base64, 'base64');
        const texto = buf.slice(0, 600).toString('utf8');
        if (r.status !== 200 || /<RetornoErro>|<!DOCTYPE html/i.test(texto)) {
          const motivo = (/SoapException:\s*([^\n<]+)/.exec(texto) || [])[1] || `HTTP ${r.status}`;
          log(`  Lote ${lote}: portal não gerou o XML — ${motivo.trim()}`);
          resumo.erros.push(`Conta ${mes} lote ${lote}: ${motivo.trim()}`);
          continue;
        }
        if (!temGuias(buf)) {
          log(`  Lote ${lote}: XML sem guias, não salvo`);
          continue;
        }
        for (const f of gravarXml(buf, pasta, base)) {
          log(`  Arquivo salvo: ${f}`);
          resumo.salvos++;
        }
      } catch (e) {
        log(`  Lote ${lote}: erro — ${e.message}`);
        resumo.erros.push(`Conta ${mes} lote ${lote}: ${e.message}`);
      }
    }
  }
}

async function main() {
  const inicio = `${String(cfg.COMPETENCIA_INICIAL.mm).padStart(2, '0')}/${cfg.COMPETENCIA_INICIAL.yyyy}`;
  const fim = `${String(cfg.COMPETENCIA_FINAL.mm).padStart(2, '0')}/${cfg.COMPETENCIA_FINAL.yyyy}`;
  const pasta = cfg.pastaDemonstrativo();
  const pastaConta = cfg.pastaDemonstrativo('AnaliseConta');
  log(`Camarj — Demonstrativo de Pagamento + Análise de Conta (XML) ${inicio} a ${fim}`);
  log(`Pasta de saída: ${pasta}`);
  fs.mkdirSync(pasta, { recursive: true });

  const browser = await puppeteer.launch({
    headless: cfg.HEADLESS,
    executablePath: fs.existsSync(cfg.CHROME_PATH) ? cfg.CHROME_PATH : undefined,
    defaultViewport: { width: 1366, height: 900 },
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  page.on('dialog', (d) => d.dismiss().catch(() => {}));

  const resumo = { salvos: 0, pulados: 0, erros: [] };
  try {
    await login(page);
  } catch (e) {
    log(`ERRO no login: ${e.message}`);
    await salvarDebug(page, 'erro_login');
    await browser.close();
    process.exitCode = 1;
    return;
  }

  try {
    log('— Demonstrativo de Pagamento —');
    await abrirDemonstrativoPagamento(page);

    const competencias = await page.evaluate(() =>
      [...document.querySelectorAll('#mesAnoRef option')].map((o) => o.value).filter(Boolean)
    );
    const alvo = competencias.filter(cfg.competenciaNoPeriodo);
    log(`Competências no portal dentro do período: ${alvo.join(', ') || 'nenhuma'}`);

    for (const comp of alvo) {
      const datas = await selecionarCompetencia(page, comp);
      log(`${comp.slice(3)}: ${datas.length} data(s) de pagamento — ${datas.map((d) => d.data).join(', ')}`);

      for (let i = 0; i < datas.length; i++) {
        const { data, titulo } = datas[i];
        const base = nomeBase(data, titulo);
        const jaExiste = jaBaixado(pasta, base);
        if (jaExiste && !isForceRedownload()) {
          log(`  ${data} (${titulo}): já baixado, pulando`);
          resumo.pulados++;
          continue;
        }
        try {
          if (i > 0) await selecionarCompetencia(page, comp);
          await abrirDetalhe(page, i);
          const r = await baixarXml(page);
          const buf = Buffer.from(r.base64, 'base64');
          const texto = buf.slice(0, 600).toString('utf8');
          if (r.status !== 200 || /<RetornoErro>|<!DOCTYPE html/i.test(texto)) {
            const motivo = (/SoapException:\s*([^\n<]+)/.exec(texto) || [])[1] || `HTTP ${r.status}`;
            log(`  ${data} (${titulo}): portal não gerou o XML — ${motivo.trim()}`);
            resumo.erros.push(`${data} (${titulo}): ${motivo.trim()}`);
          } else {
            for (const f of gravarXml(buf, pasta, base)) {
              log(`  Arquivo salvo: ${f}`);
              resumo.salvos++;
            }
          }
        } catch (e) {
          log(`  ${data} (${titulo}): erro — ${e.message}`);
          resumo.erros.push(`${data} (${titulo}): ${e.message}`);
          await salvarDebug(page, `erro_${data.replace(/\//g, '-')}`);
          await abrirDemonstrativoPagamento(page).catch(() => {});
        }
      }
    }
  } catch (e) {
    log(`ERRO no Demonstrativo de Pagamento: ${e.message}`);
    resumo.erros.push(`Pagamento: ${e.message}`);
    await salvarDebug(page, 'erro_pagamento');
  }

  try {
    await processarAnaliseConta(page, pastaConta, resumo);
  } catch (e) {
    log(`ERRO no Demonstrativo de Conta Médica: ${e.message}`);
    resumo.erros.push(`Análise de Conta: ${e.message}`);
    await salvarDebug(page, 'erro_analise_conta');
  } finally {
    await browser.close();
  }

  if (resumo.erros.length) process.exitCode = 1;
  log(`Resumo: ${resumo.salvos} XML salvo(s), ${resumo.pulados} pulado(s), ${resumo.erros.length} falha(s)`);
  resumo.erros.forEach((e) => log(`  falha: ${e}`));
}

main();
