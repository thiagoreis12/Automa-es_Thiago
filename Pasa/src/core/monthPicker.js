const MESES_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

// Campo "Mês" da aba "Por Competência": abre um bootstrap-datetimepicker já na visão de
// meses (o cliente pediu explicitamente pra escolher pelo calendário, não digitando o campo).
// Navega os anos com as setas < / > e clica no mês abreviado (Jan..Dez).
async function pickCompetencia(page, selectors, month, year) {
  await page.locator(selectors.mesCalendarIcon).click();
  await page.locator(selectors.datepickerMonthsView).waitFor({ state: 'visible', timeout: 8000 });

  let reachedYear = false;
  for (let guard = 0; guard < 50; guard += 1) {
    const label = ((await page.locator(selectors.datepickerYearLabel).textContent()) || '').trim();
    const currentYear = parseInt(label, 10);
    if (!Number.isFinite(currentYear)) {
      throw new Error(`Não foi possível ler o ano no calendário (rótulo: "${label}")`);
    }
    if (currentYear === year) {
      reachedYear = true;
      break;
    }

    const button = currentYear < year ? selectors.datepickerNextYear : selectors.datepickerPrevYear;
    await page.locator(button).click();
    await page.waitForTimeout(200);
  }
  if (!reachedYear) {
    throw new Error(`Calendário não alcançou o ano ${year} após 50 tentativas`);
  }

  const abbrev = MESES_PT[month - 1];
  await page.locator(selectors.datepickerMonthSpan, { hasText: abbrev }).first().click();
  await page.waitForTimeout(400);

  const stillOpen = await page.locator(selectors.datepickerWidget).isVisible().catch(() => false);
  if (stillOpen) {
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(300);
  }
}

module.exports = { pickCompetencia, MESES_PT };
