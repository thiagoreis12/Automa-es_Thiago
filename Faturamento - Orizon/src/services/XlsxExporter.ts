import * as XLSX from 'xlsx';
import path from 'path';
import { existsSync, mkdirSync } from 'fs';
import { logger } from '../utils/logger.js';
import type { LoteExportado, Guia } from './OrizonApi.js';

export interface LinhaGuia {
  lote: LoteExportado;
  guia: Guia;
}

function dataBR(s: string | undefined): string {
  if (!s) return '';
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s);
}

/** Gera um Excel consolidado com todas as guias dos lotes exportados do periodo. */
export function exportarGuiasXlsx(linhas: LinhaGuia[], filePath: string): string {
  const dir = path.dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const rows = linhas.map(({ lote, guia }) => ({
    'Nº Lote': lote.Numero_Lote,
    Protocolo: lote.Numero_Transacao,
    'Data Transação': dataBR(lote.Data_Transacao),
    Operadora: lote.Nm_Operadora,
    'Reg ANS': lote.Reg_Ans,
    'Valor Lote': lote.Valor_Lote,
    'Qtd Guias (lote)': lote.Quantidade_Guia,
    'Guia Prestador': guia.Numero_Guia_Prestador,
    'Guia Operadora': guia.Numero_Guia_Operadora,
    Senha: guia.Senha,
    'Cód. Beneficiário': guia.Codigo_Beneficiario,
    'Nome Beneficiário': guia.Nome_Beneficiario,
    'Data Emissão': dataBR(guia.Data_Emissao),
    'Tipo Guia': guia.Descricao_TipoGuia,
    'Qtd Itens': guia.Quantidade_Itens,
    'Valor Guia': guia.Valor_Guia,
    'Versão TISS': guia.Descricao_Versao_Tiss,
    Críticas: typeof guia.Criticas === 'string' ? guia.Criticas : '',
    Guia_Id: guia.Guia_Id,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 28 }, { wch: 9 }, { wch: 12 }, { wch: 14 },
    { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 20 }, { wch: 30 }, { wch: 12 }, { wch: 16 },
    { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 40 }, { wch: 12 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Guias Exportadas');
  XLSX.writeFile(wb, filePath);

  logger.info(`Excel gerado: ${filePath} (${rows.length} guias)`);
  return filePath;
}
