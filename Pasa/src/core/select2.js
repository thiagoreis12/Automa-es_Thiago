// O dropdown de Operadora é um select2 controlado por Angular: o <select> real fica
// escondido (display:none) e o que aparece na tela é um <a class="select2-choice"> +
// uma lista <ul class="select2-results">. Interagimos pela UI (como um usuário faria),
// e lemos as opções direto do <select> escondido, que continua tendo o texto/valor certos.

async function listOperadoras(page, selectors) {
  const hiddenSelect = page.locator(selectors.operadoraHiddenSelect);
  // espera o Angular preencher as options (a primeira sempre é "Escolha uma operadora")
  await hiddenSelect.locator('option').nth(1).waitFor({ state: 'attached', timeout: 15000 });

  const options = await hiddenSelect.locator('option').all();
  const result = [];

  for (const opt of options) {
    const value = await opt.getAttribute('value');
    const text = ((await opt.textContent()) || '').trim();
    if (!value || value === '0') continue;
    result.push({ value, text, shortName: text.split(' - ')[0].trim() });
  }

  return result;
}

// Comunicados das operadoras (bc-modal-evolution) cobrem a tela e bloqueiam o clique no
// select2. "Lembrar Novamente" só fecha agora, sem mudar preferência da conta.
async function fecharComunicados(page) {
  for (let i = 0; i < 5; i++) {
    const botao = page.locator('bc-modal-evolution button', { hasText: 'Lembrar Novamente' }).first();
    if (!(await botao.isVisible().catch(() => false))) return;
    await botao.click().catch(() => {});
    await page.waitForTimeout(800);
  }
}

async function selectOperadora(page, selectors, operadoraText) {
  await fecharComunicados(page);
  const chosenSpan = page.locator(`${selectors.operadoraSelect2Choice} .select2-chosen`);
  const current = (await chosenSpan.textContent().catch(() => '')) || '';
  if (current.trim() === operadoraText) return;

  await page.locator(selectors.operadoraSelect2Choice).click();
  await page.locator(selectors.select2ActiveDrop).waitFor({ state: 'visible', timeout: 8000 });
  const item = page.locator(selectors.select2ResultItem, { hasText: operadoraText }).first();
  await item.waitFor({ state: 'visible', timeout: 15000 });
  await item.click();

  await chosenSpan.waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(500);
}

module.exports = { listOperadoras, selectOperadora };
