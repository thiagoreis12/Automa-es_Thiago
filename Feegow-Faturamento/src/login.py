"""Login e persistência de sessão Feegow."""

from __future__ import annotations

import logging
from pathlib import Path

from playwright.async_api import BrowserContext, Page

from .config import Settings

logger = logging.getLogger("feegow")

LOGIN_SELECTORS = {
    "email": "#User, input.usuario[name='User'], input[type='email'].usuario",
    "password": "#password, input.senha[name='password'], input[type='password'].senha",
    "submit": "#Entrar, button.botao[type='submit']",
}


def _mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    shown = local[:2] + "***" if len(local) > 2 else "***"
    return f"{shown}@{domain}"


async def _fill_field(page: Page, selector: str, value: str) -> None:
    field = page.locator(selector).first
    await field.wait_for(state="visible", timeout=15000)
    await field.click()
    await field.fill("")
    await field.press_sequentially(value, delay=25)


async def dismiss_notifications(page: Page) -> None:
    """Fecha popup de notificacao Beamer apos login ('Nao, obrigada.')."""
    refuse = page.locator("#pushActionRefuse, a:has-text('Não, obrigada'), a:has-text('Nao, obrigada')").first
    try:
        if await refuse.count() and await refuse.is_visible():
            await refuse.click()
            await page.wait_for_timeout(500)
            logger.info("Notificacao Feegow fechada.")
    except Exception:
        pass


async def get_current_unidade(page: Page) -> str:
    try:
        return await page.evaluate(
            """() => {
              if (typeof userData !== 'undefined' && userData.nomeUnidade) return userData.nomeUnidade;
              const footer = Array.from(document.querySelectorAll('b'))
                .map(el => el.textContent.trim())
                .find(t => /DIMEG|CLINICA|OSASCO|ITAPEVI|ENDOSCOPIA/i.test(t));
              return footer || '';
            }"""
        )
    except Exception:
        return ""


async def switch_unidade(page: Page, unit_name: str) -> None:
    """Seleciona unidade no modal Alterar Unidade."""
    alvo = unit_name.strip().lower()
    if not alvo:
        return

    atual = (await get_current_unidade(page)).lower()
    if alvo in atual:
        logger.info("Ja na unidade: %s", unit_name)
        return

    await page.goto("https://app.feegow.com/main/?P=tisslotes&Pers=1", wait_until="commit")
    await dismiss_notifications(page)
    await page.wait_for_function(
        "() => typeof abreModalUnidade === 'function'", timeout=30000
    )
    await page.evaluate("abreModalUnidade(false)")
    await page.wait_for_selector("#modalCaixa", timeout=15000)
    await page.wait_for_timeout(600)

    link = page.locator("#modalCaixa a").filter(has_text=unit_name).first
    if await link.count() == 0:
        # Fallback: link cujo texto contenha o termo (parcial)
        links = page.locator("#modalCaixa a")
        count = await links.count()
        alvo_norm = unit_name.strip().lower()
        for i in range(count):
            txt = (await links.nth(i).text_content() or "").strip()
            if alvo_norm in txt.lower() or txt.lower() in alvo_norm:
                await links.nth(i).click()
                await page.wait_for_load_state("domcontentloaded")
                await page.wait_for_timeout(2000)
                await dismiss_notifications(page)
                logger.info("Unidade alterada para: %s", txt)
                return
        raise RuntimeError(f"Unidade '{unit_name}' nao encontrada no modal.")

    await link.click()
    await page.wait_for_load_state("domcontentloaded")
    await page.wait_for_timeout(2000)
    await dismiss_notifications(page)
    logger.info("Unidade alterada para: %s", unit_name)


async def _has_recaptcha(page: Page) -> bool:
    if await page.locator("iframe[title*='reCAPTCHA'], iframe[src*='recaptcha']").count():
        return True
    body = (await page.locator("body").inner_text()).lower()
    return "não sou um robô" in body or "too_many_attempts" in body


async def _wait_manual_captcha(page: Page, timeout_ms: int = 180_000) -> None:
    logger.warning(
        "reCAPTCHA ou limite de tentativas detectado — conclua o desafio manualmente na janela (ate 3 min)..."
    )
    elapsed = 0
    step = 2000
    while elapsed < timeout_ms:
        if not await page.locator(LOGIN_SELECTORS["email"]).is_visible():
            return
        body = (await page.locator("body").inner_text()).lower()
        if "too_many_attempts" not in body and not await page.locator(
            "iframe[title*='reCAPTCHA'], iframe[src*='recaptcha']"
        ).count():
            # Captcha sumiu — tenta entrar de novo se ainda na tela de login
            if await page.locator(LOGIN_SELECTORS["submit"]).is_visible():
                return
        await page.wait_for_timeout(step)
        elapsed += step

    raise RuntimeError("Tempo esgotado aguardando conclusao do reCAPTCHA.")


async def login(page: Page, settings: Settings) -> None:
    if not settings.email or not settings.password:
        raise RuntimeError("FEEGOW_EMAIL e FEEGOW_PASSWORD sao obrigatorios no .env")

    logger.info("Fazendo login no Feegow (%s)...", _mask_email(settings.email))
    await page.goto(settings.login_url, wait_until="domcontentloaded")

    if await _has_recaptcha(page):
        await _wait_manual_captcha(page)

    await _fill_field(page, LOGIN_SELECTORS["email"], settings.email)
    await _fill_field(page, LOGIN_SELECTORS["password"], settings.password)

    # Confere se o e-mail foi preenchido corretamente
    email_field = page.locator(LOGIN_SELECTORS["email"]).first
    valor_email = await email_field.input_value()
    if valor_email.strip().lower() != settings.email.strip().lower():
        logger.warning("Campo e-mail divergente apos preenchimento — tentando novamente...")
        await _fill_field(page, LOGIN_SELECTORS["email"], settings.email)

    await page.locator(LOGIN_SELECTORS["submit"]).first.click()

    if await _has_recaptcha(page):
        await _wait_manual_captcha(page)
        await page.locator(LOGIN_SELECTORS["submit"]).first.click()

    try:
        await page.wait_for_function(
            "() => { const u = document.querySelector('#User'); return !u || u.offsetParent === null; }",
            timeout=30000,
        )
    except Exception:
        if await page.locator(LOGIN_SELECTORS["email"]).first.is_visible():
            body = await page.locator("body").inner_text()
            if "nao conferem" in body.lower() or "não conferem" in body.lower():
                await page.screenshot(path=str(settings.log_dir / "login-falhou.png"), full_page=True)
                raise RuntimeError(
                    "Login falhou — e-mail ou senha nao conferem. Confira o .env (sem aspas extras)."
                )
            if "too_many_attempts" in body.lower() or await _has_recaptcha(page):
                await _wait_manual_captcha(page)
                await _fill_field(page, LOGIN_SELECTORS["email"], settings.email)
                await _fill_field(page, LOGIN_SELECTORS["password"], settings.password)
                await page.locator(LOGIN_SELECTORS["submit"]).first.click()
                await page.wait_for_function(
                    "() => { const u = document.querySelector('#User'); return !u || u.offsetParent === null; }",
                    timeout=30000,
                )
            else:
                await page.screenshot(path=str(settings.log_dir / "login-falhou.png"), full_page=True)
                raise RuntimeError("Login falhou — veja logs/login-falhou.png")

    await page.wait_for_timeout(1000)
    await dismiss_notifications(page)
    logger.info("Login concluido.")


def session_path(settings: Settings) -> Path:
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    return settings.storage_dir / f"session_{settings.clinica_id}.json"


async def create_context(playwright, settings: Settings) -> tuple:
    browser = await playwright.chromium.launch(
        headless=settings.headless,
        channel="chrome",
        args=[
            "--disable-blink-features=AutomationControlled",
            "--lang=pt-BR",
            "--disable-features=Translate",
        ],
    )

    context_kwargs = {
        "locale": "pt-BR",
        "accept_downloads": True,
        "viewport": {"width": 1920, "height": 1080},
        "ignore_https_errors": True,
    }

    session_file = session_path(settings)
    if session_file.exists():
        logger.info("Reutilizando sessao salva: %s", session_file.name)
        context = await browser.new_context(storage_state=str(session_file), **context_kwargs)
    else:
        context = await browser.new_context(**context_kwargs)

    page = await context.new_page()
    page.set_default_timeout(60000)
    return browser, context, page


async def ensure_logged_in(page: Page, context: BrowserContext, settings: Settings) -> None:
    settings.log_dir.mkdir(parents=True, exist_ok=True)
    await page.goto(settings.lotes_url, wait_until="domcontentloaded")
    await page.wait_for_timeout(1000)

    if await page.locator(LOGIN_SELECTORS["email"]).first.is_visible():
        await login(page, settings)
        await page.goto(settings.lotes_url, wait_until="domcontentloaded")

    await dismiss_notifications(page)
    await page.wait_for_selector("select#T", timeout=30000)
    await context.storage_state(path=str(session_path(settings)))
    logger.info("Sessao salva em storage/")
