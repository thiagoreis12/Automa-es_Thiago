import { describe, it, expect } from 'vitest';
import { existsSync, rmSync, readFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { baixarPagamentos, escreverRelatorioFalhas, type Baixador, type Falha } from '../downloads.js';

describe('baixarPagamentos (blindagem por pagamento)', () => {
  it('uma falha (excecao ou vazio) so pula aquele download e NAO derruba os demais ppre', async () => {
    const vistos: string[] = [];
    const client: Baixador = {
      async baixarPagamentoXml(ppre) {
        vistos.push('pg:' + ppre);
        if (ppre === 'B') throw new Error('fetch failed'); // conexao esgotou os retries
        return ppre === 'A' ? 2 : 1;
      },
      async baixarAnaliseXml(ppre) {
        vistos.push('an:' + ppre);
        return ppre === 'C' ? 0 : ppre === 'A' ? 3 : 1; // C: analise vazia
      },
    };

    const falhas: Falha[] = [];
    const totais = await baixarPagamentos(client, ['A', 'B', 'C'], '/tmp/x', 'Leve Saude ( PB)', falhas);

    // TODOS os 3 ppre foram tentados (o throw do B nao interrompeu o loop)
    expect(vistos).toEqual(['pg:A', 'an:A', 'pg:B', 'an:B', 'pg:C', 'an:C']);
    // totais: pagamento A=2 + C=1 = 3 (B lançou); analise A=3 + B=1 = 4 (C=0)
    expect(totais).toEqual({ pagamento: 3, analise: 4 });
    // falhas: B/pagamento (excecao) e C/analise (vazio)
    expect(falhas).toHaveLength(2);
    const b = falhas.find((f) => f.ppre === 'B')!;
    expect(b.tipo).toBe('pagamento');
    expect(b.motivo).toContain('fetch failed');
    const c = falhas.find((f) => f.ppre === 'C')!;
    expect(c.tipo).toBe('analise');
  });
});

describe('escreverRelatorioFalhas', () => {
  it('grava CSV com cabecalho + 1 linha por falha (ppre para conferencia manual)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-rel-'));
    const falhas: Falha[] = [
      { acesso: 'Leve Saude ( PB)', ppre: '330091026', tipo: 'analise', motivo: 'nao finalizou' },
      { acesso: 'Leve Saude (BARRA)', ppre: '383539648', tipo: 'pagamento', motivo: 'fetch failed' },
    ];
    const file = escreverRelatorioFalhas(falhas, dir);
    expect(file).toBe(join(dir, 'relatorio-falhas.csv'));

    const linhas = readFileSync(file, 'latin1').trim().split(/\r?\n/);
    expect(linhas[0]).toBe('acesso;ppre;tipo;motivo');
    expect(linhas).toHaveLength(3); // cabecalho + 2
    expect(linhas[1]).toBe('Leve Saude ( PB);330091026;analise;nao finalizou');
    expect(linhas[2]).toContain('383539648;pagamento;fetch failed');
    rmSync(dir, { recursive: true, force: true });
  });

  it('escapa ; e quebras de linha no motivo (nao quebra o CSV)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'leve-rel2-'));
    const file = escreverRelatorioFalhas([{ acesso: 'X', ppre: '1', tipo: 'analise', motivo: 'erro; com\nquebra' }], dir);
    const linha = readFileSync(file, 'latin1').trim().split(/\r?\n/)[1];
    expect(linha.split(';')).toHaveLength(4); // continua com 4 colunas
    expect(existsSync(file)).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});
