import { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import { logger } from '../utils/logger.js';

export class HomePage extends BasePage {
  private selectors = {
    // LGPD Cookie Banner
    lgpdBanner: '#sas-box-lgpd-info',
    lgpdAcceptButton: '.sas-box-lgpd-info-accept-btn',

    // Lightbox de manutenção
    lightboxManutencao: '#lightboxManutencao',
    bannerManutencao: '#sasBannerManutencao',
    closeManutencaoBtn: '#aviso-manutencao .close-btn',

    // Banner de atualização cadastral
    lightboxAtualizacao: '#lightboxAtualizacaoCadastral',
    bannerAtualizacao: '#sasBannerAtualizacaoCadastral',
    closeAtualizacaoBtn: '#sasBannerAtualizacaoCadastral .close-btn',

    // Popup de qualiss/vencimento
    popupQualiss: '#qualissPopup',
    closeQualissBtn: '#qualissPopup .dialog-close-panel',

    // Popup de contratualização
    recontratPopup: '#recontratPopup',

    // Dados do prestador (para confirmar que está logado)
    dadosPrestador: '.sas-box1',
    nomePrestador: '#lh_nomePrestador',
    codigoPrestador: '#lh_codigoPrestador',
  };

  constructor(page: Page) {
    super(page);
  }

  public async fecharAvisos(): Promise<void> {
    logger.info('Fechando avisos e popups...');

    // Aguarda a página carregar
    await this.delay(2000);

    // Fecha LGPD Banner
    await this.fecharLgpdBanner();

    // Fecha Lightbox de manutenção
    await this.fecharLightboxManutencao();

    // Fecha Banner de atualização cadastral
    await this.fecharBannerAtualizacao();

    // Fecha outros popups
    await this.fecharOutrosPopups();

    logger.info('Avisos fechados');
  }

  private async fecharLgpdBanner(): Promise<void> {
    try {
      const isVisible = await this.isVisible(this.selectors.lgpdAcceptButton, {
        timeout: 2000,
      });
      if (isVisible) {
        logger.debug('Fechando banner LGPD...');
        await this.waitAndClick(this.selectors.lgpdAcceptButton);
        await this.delay(500);
      }
    } catch {
      // Banner não está visível, continua
    }
  }

  private async fecharLightboxManutencao(): Promise<void> {
    try {
      // Verifica se o lightbox está visível
      const isVisible = await this.page.evaluate(() => {
        const lightbox = document.getElementById('lightboxManutencao');
        const banner = document.getElementById('sasBannerManutencao');
        return (
          (lightbox && lightbox.style.display !== 'none') ||
          (banner && banner.style.display !== 'none')
        );
      });

      if (isVisible) {
        logger.debug('Fechando lightbox de manutenção...');
        // Clica no botão de fechar ou no próprio lightbox
        await this.page.evaluate(() => {
          const closeBtn = document.querySelector(
            '#aviso-manutencao .close-btn'
          ) as HTMLElement;
          if (closeBtn) {
            closeBtn.click();
          } else {
            // Tenta chamar a função hideLightbox se existir
            if (typeof (window as any).hideLightbox === 'function') {
              (window as any).hideLightbox();
            }
          }
        });
        await this.delay(500);
      }
    } catch {
      // Lightbox não existe, continua
    }
  }

  private async fecharBannerAtualizacao(): Promise<void> {
    try {
      const isVisible = await this.page.evaluate(() => {
        const lightbox = document.getElementById('lightboxAtualizacaoCadastral');
        const banner = document.getElementById('sasBannerAtualizacaoCadastral');
        return (
          (lightbox && lightbox.style.display !== 'none') ||
          (banner && banner.style.display !== 'none')
        );
      });

      if (isVisible) {
        logger.debug('Fechando banner de atualização cadastral...');
        await this.page.evaluate(() => {
          // Tenta chamar a função fecharPopup se existir
          if (typeof (window as any).fecharPopup === 'function') {
            (window as any).fecharPopup();
          } else {
            // Fecha manualmente
            const lightbox = document.getElementById(
              'lightboxAtualizacaoCadastral'
            );
            const banner = document.getElementById('sasBannerAtualizacaoCadastral');
            if (lightbox) lightbox.style.display = 'none';
            if (banner) banner.style.display = 'none';
          }
        });
        await this.delay(500);
      }
    } catch {
      // Banner não existe, continua
    }
  }

  private async fecharOutrosPopups(): Promise<void> {
    try {
      // Fecha qualquer popup com classe dialog-close-panel
      await this.page.evaluate(() => {
        const closeButtons = document.querySelectorAll(
          '.dialog-close-panel, .sas-pop-closebt a'
        );
        closeButtons.forEach((btn) => {
          if (btn instanceof HTMLElement) {
            const parent = btn.closest('.sas-pop1');
            if (parent && (parent as HTMLElement).style.display !== 'none') {
              btn.click();
            }
          }
        });
      });
    } catch {
      // Não há popups para fechar
    }
  }

  public async verificarLogado(): Promise<boolean> {
    // Aguarda até 10s para os dados do prestador serem populados pelo JS da página
    const maxAttempts = 10;
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const nomePrestador = await this.page.evaluate(() => {
          const el = document.getElementById('lh_nomePrestador') as HTMLInputElement;
          return el ? el.value : null;
        });

        if (nomePrestador && nomePrestador.trim().length > 0) {
          logger.info(`Logado como: ${nomePrestador.trim()}`);
          return true;
        }
      } catch {
        // Ignora erro e tenta novamente
      }

      await this.delay(1000);
    }

    logger.warn('Dados do prestador não foram carregados após aguardar');
    return false;
  }

  public async getDadosPrestador(): Promise<{
    nome: string;
    codigo: string;
    cnes: string;
  } | null> {
    try {
      const dados = await this.page.evaluate(() => {
        const nome =
          (document.getElementById('lh_nomePrestador') as HTMLInputElement)
            ?.value || '';
        const codigo =
          (document.getElementById('lh_codigoPrestador') as HTMLInputElement)
            ?.value || '';
        const cnes =
          (document.getElementById('cnesHidden') as HTMLInputElement)?.value || '';

        return {
          nome: nome.trim(),
          codigo: codigo.trim(),
          cnes: cnes.trim(),
        };
      });

      return dados;
    } catch {
      return null;
    }
  }
}
