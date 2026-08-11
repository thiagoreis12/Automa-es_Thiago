import { writeFileSync, existsSync, mkdirSync } from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';

/** Um download (pagamento ou analise de um ppre) que nao pode ser baixado. */
export interface Falha {
  acesso: string;
  ppre: string;
  tipo: 'pagamento' | 'analise';
  motivo: string;
}

/** So o que a orquestracao precisa do LeveClient (facilita o teste com um fake). */
export interface Baixador {
  baixarPagamentoXml(ppre: string, destDir: string): Promise<number>;
  baixarAnaliseXml(ppre: string, destDir: string): Promise<number>;
}

/**
 * Baixa pagamento + analise de cada ppre com BLINDAGEM: uma falha (download vazio OU
 * excecao apos os retries do HttpClient) so pula aquele download e vira uma linha em
 * `falhas` — nao interrompe os demais ppre do acesso. Retorna os totais de XML gravados.
 */
export async function baixarPagamentos(
  client: Baixador,
  ppres: string[],
  baseDir: string,
  acessoNome: string,
  falhas: Falha[]
): Promise<{ pagamento: number; analise: number }> {
  let pagamento = 0;
  let analise = 0;
  for (const ppre of ppres) {
    logger.info(`  Pagamento ${ppre}...`);

    try {
      const n = await client.baixarPagamentoXml(ppre, baseDir);
      if (n > 0) pagamento += n;
      else falhas.push({ acesso: acessoNome, ppre, tipo: 'pagamento', motivo: 'sem XML (ver log)' });
    } catch (e) {
      falhas.push({ acesso: acessoNome, ppre, tipo: 'pagamento', motivo: e instanceof Error ? e.message : String(e) });
      logger.error(`  pagamento/${ppre}: falhou (${e instanceof Error ? e.message : e})`);
    }

    try {
      const n = await client.baixarAnaliseXml(ppre, baseDir);
      if (n > 0) analise += n;
      else falhas.push({ acesso: acessoNome, ppre, tipo: 'analise', motivo: 'sem XML / nao finalizou (ver log)' });
    } catch (e) {
      falhas.push({ acesso: acessoNome, ppre, tipo: 'analise', motivo: e instanceof Error ? e.message : String(e) });
      logger.error(`  analise/${ppre}: falhou (${e instanceof Error ? e.message : e})`);
    }
  }
  return { pagamento, analise };
}

/**
 * Escreve o relatorio CSV das falhas (uma linha por download faltando) em
 * destDir/relatorio-falhas.csv, para conferencia manual no portal pelo ppre.
 * Separador ';' e encoding latin1 (compatibilidade com Excel pt-BR). Retorna o caminho.
 */
export function escreverRelatorioFalhas(falhas: Falha[], destDir: string): string {
  if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });
  const file = path.join(destDir, 'relatorio-falhas.csv');
  const esc = (s: string) => s.replace(/[;\r\n]+/g, ' ').trim();
  const linhas = [
    'acesso;ppre;tipo;motivo',
    ...falhas.map((f) => `${esc(f.acesso)};${esc(f.ppre)};${f.tipo};${esc(f.motivo)}`),
  ];
  writeFileSync(file, linhas.join('\r\n') + '\r\n', 'latin1');
  return file;
}
