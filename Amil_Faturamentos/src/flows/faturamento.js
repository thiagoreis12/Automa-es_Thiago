const fs = require('fs');
const { isForceRedownload } = require('../../../lib/forceRedownload.js');
const path = require('path');
const config = require('../../config/config');
const logger = require('../utils/logger');
const selectors = require('../selectors/faturamento.selectors');
const { downloadViaAction, sanitizeName } = require('../core/downloadUtils');
const { dismissWalkthrough } = require('../auth/login');

// Versão "leve" usada dentro do loop de download: a tour de apresentação normalmente só
// aparece na primeira visita da sessão, então usamos um timeout curto para não desperdiçar
// tempo esperando algo que já foi fechado antes.
async function quickDismissWalkthrough(page) {
  try {
    const button = page.locator('#finalizar-walktour, button[aria-label="Finalizar"]').first();
    await button.waitFor({ state: 'visible', timeout: 1200 });
    await button.click();
    await page.waitForTimeout(300);
  } catch {
    // não apareceu, segue
  }
}

async function abrirFaturamento(page) {
  if (/\/contas-medicas\b/.test(page.url())) return;

  logger.info('Abrindo Faturamento...');
  const menuItem = page.locator('.menuitem', { hasText: 'Faturamento' }).first();
  await menuItem.waitFor({ state: 'visible', timeout: 20000 });
  await menuItem.click();
  // Espera o filtro por protocolo aparecer em vez de 'networkidle' (que nunca resolve de
  // verdade neste portal e trava ~90s até o timeout).
  await page.locator(selectors.radioProtocolo).first().waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
  await dismissWalkthrough(page);
}

async function clearAndType(locator, text) {
  await locator.click({ clickCount: 3 });
  await locator.press('Backspace').catch(() => {});
  await locator.type(text, { delay: 40 });
}

async function applyFiltro(page, status, chunk) {
  // Garante que estamos na listagem (Voltar já nos deixa lá; se não, volta pelo menu).
  if (!/\/contas-medicas$/.test(page.url())) {
    await page.goto('https://credenciado.amil.com.br/contas-medicas', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
  }

  await page.locator(selectors.radioProtocolo).first().click();
  await quickDismissWalkthrough(page);

  await page.locator(selectors.radioPersonalizado).first().click();
  await page.waitForTimeout(300);

  const dataInicial = page.locator(selectors.dataInicial).first();
  const dataFinal = page.locator(selectors.dataFinal).first();
  await clearAndType(dataInicial, chunk.dataInicial.replace(/\//g, ''));
  await clearAndType(dataFinal, chunk.dataFinal.replace(/\//g, ''));
  await page.waitForTimeout(300);

  await page.locator(selectors.statusRadioLabel(status.id)).first().click();
  await page.waitForTimeout(300);

  const pesquisar = page.locator(selectors.pesquisarButton).first();
  await pesquisar.click({ force: true });
  // Espera o resumo da consulta aparecer (aparece com 0 ou N resultados) em vez de
  // 'networkidle' — mesmo motivo de performance do abrirFaturamento/login.
  await page.locator('.contador-consulta').first().waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(500);
  await quickDismissWalkthrough(page);
}

async function lerLinhasResultado(page) {
  const rows = page.locator(selectors.resultRows);
  const count = await rows.count();
  const lista = [];
  for (let i = 0; i < count; i += 1) {
    const protocolo = (await rows.nth(i).locator(selectors.protocoloCell).innerText()).trim();
    const referencia = (await rows.nth(i).locator(selectors.referenciaCell).innerText()).trim();
    lista.push({ protocolo, referencia });
  }
  return lista;
}

async function clicarVisualizarPorProtocolo(page, protocolo) {
  const rows = page.locator(selectors.resultRows);
  const count = await rows.count();
  for (let i = 0; i < count; i += 1) {
    const p = (await rows.nth(i).locator(selectors.protocoloCell).innerText()).trim();
    if (p === protocolo) {
      await rows.nth(i).locator(selectors.visualizarButton).click();
      return true;
    }
  }
  return false;
}

// A tela de detalhes tem dois botões "download" idênticos (topo-download): PDF e CSV,
// nessa ordem. O texto do rótulo fica como nó de texto irmão logo após o botão.
async function localizarBotaoCsv(page) {
  const buttons = page.locator(selectors.downloadButtons);
  const count = await buttons.count();
  for (let i = 0; i < count; i += 1) {
    const label = await buttons
      .nth(i)
      .evaluate((el) => (el.nextSibling ? el.nextSibling.textContent : '').trim());
    if (/csv/i.test(label)) {
      return buttons.nth(i);
    }
  }
  return buttons.last();
}

function jaBaixado(destDir, protocolo) {
  if (isForceRedownload()) return false;
  if (!fs.existsSync(destDir)) return false;
  return fs.readdirSync(destDir).some((f) => f.startsWith(`${protocolo}_`));
}

async function baixarProximoPendente(page, context, status, chunk) {
  const destDir = config.pastaStatus(status.pasta);

  await applyFiltro(page, status, chunk);
  const linhas = await lerLinhasResultado(page);
  const pendente = linhas.find((l) => !jaBaixado(destDir, l.protocolo));

  if (!pendente) {
    return { restam: false, total: linhas.length };
  }

  logger.info(`[${status.label} ${chunk.label}] Protocolo ${pendente.protocolo} (ref. ${pendente.referencia})...`);

  const achou = await clicarVisualizarPorProtocolo(page, pendente.protocolo);
  if (!achou) {
    logger.warn(`Não encontrei mais o protocolo ${pendente.protocolo} na listagem — pulando.`);
    return { restam: linhas.length > 1, total: linhas.length };
  }

  await page.waitForURL(/detalhe-protocolo/, { timeout: config.timeouts.navigation }).catch(() => {});
  // Espera os botões de download aparecerem em vez de 'networkidle' (mesmo motivo acima).
  await page.locator(selectors.downloadButtons).first().waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
  await quickDismissWalkthrough(page);

  const botaoCsv = await localizarBotaoCsv(page);
  const nomeArquivo = `${pendente.protocolo}_${sanitizeName(pendente.referencia.replace(/\//g, '-'))}.csv`;

  await downloadViaAction({
    page,
    context,
    triggerAction: () => botaoCsv.click({ force: true }),
    destDir,
    filename: nomeArquivo,
  });

  const voltar = page.locator(selectors.voltarButton).first();
  await voltar.click({ force: true });
  await page.waitForURL(/\/contas-medicas$/, { timeout: config.timeouts.navigation }).catch(() => {});
  await page.waitForTimeout(800);

  return { restam: true, total: linhas.length };
}

async function processarStatusEChunk(page, context, status, chunk) {
  let restam = true;
  let baixados = 0;
  let semResultado = false;

  while (restam) {
    const resultado = await baixarProximoPendente(page, context, status, chunk);
    restam = resultado.restam;
    if (resultado.total === 0) {
      semResultado = true;
      break;
    }
    if (restam) baixados += 1;
  }

  if (semResultado) {
    logger.info(`[${status.label} ${chunk.label}] Nenhum protocolo encontrado.`);
  } else {
    logger.success(`[${status.label} ${chunk.label}] Concluído (${baixados} arquivo(s) baixado(s) nesta execução).`);
  }
}

module.exports = { abrirFaturamento, processarStatusEChunk };
