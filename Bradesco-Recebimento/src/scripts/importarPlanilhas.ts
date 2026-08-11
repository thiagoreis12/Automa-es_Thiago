import 'dotenv/config';
import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';
import { AppDataSource } from '@database/config';
import { BradescoRepository } from '@database/repositories';
import { EXCEL_HEADERS, GuiaData } from '../types';

// Inverter EXCEL_HEADERS para mapear header -> campo
const headerToField: Record<string, string> = {};
for (const [field, header] of Object.entries(EXCEL_HEADERS)) {
  headerToField[header] = field;
}

async function importar() {
  const dir = './downloads/Protocolos';
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.xlsx'));

  console.log('Conectando ao banco...');
  await AppDataSource.initialize();

  const repo = new BradescoRepository();
  let totalInseridos = 0;
  let totalErros = 0;
  let totalRegistros = 0;

  for (const file of files) {
    console.log('\nProcessando:', file);
    const wb = XLSX.readFile(path.join(dir, file));
    const ws = wb.Sheets[wb.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json(ws);

    totalRegistros += data.length;

    // Converter para GuiaData
    const guias: GuiaData[] = data.map(row => {
      const guia: Record<string, string> = {};
      for (const [header, value] of Object.entries(row as Record<string, unknown>)) {
        const field = headerToField[header];
        if (field) {
          guia[field] = value !== undefined && value !== null ? String(value) : '';
        }
      }
      return guia as unknown as GuiaData;
    });

    const resultado = await repo.inserirEmLote(guias);
    console.log(`  Registros: ${data.length} | Inseridos: ${resultado.inseridos} | Erros: ${resultado.erros}`);

    totalInseridos += resultado.inseridos;
    totalErros += resultado.erros;
  }

  console.log('\n========================================');
  console.log('TOTAL DE REGISTROS NAS PLANILHAS:', totalRegistros);
  console.log('INSERIDOS NO BANCO:', totalInseridos);
  console.log('ERROS:', totalErros);
  console.log('========================================');

  await AppDataSource.destroy();
}

importar().catch(e => {
  console.error('Erro:', e);
  process.exit(1);
});
