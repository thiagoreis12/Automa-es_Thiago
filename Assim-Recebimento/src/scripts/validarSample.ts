/**
 * Valida o pipeline de parsing/export contra o XML de Analise REAL baixado do
 * portal (samples/analise_extraido/). Nao usa rede — so exercita XmlExtractor +
 * XlsxExporter com dado de verdade.
 *
 * Rodar: node node_modules/tsx/dist/cli.mjs src/scripts/validarSample.ts
 */
import path from 'path';
import { fileURLToPath } from 'url';
import { XmlExtractor } from '../services/XmlExtractor.js';
import { XlsxExporter } from '../services/XlsxExporter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const sampleDir = path.resolve(__dirname, '../../samples/analise_extraido');
  const outDir = path.resolve(__dirname, '../../samples/out');

  const extractor = new XmlExtractor();
  const dados = await extractor.extractFromDirectory(sampleDir);

  console.log(`\n=== RESULTADO DO PARSE ===`);
  console.log(`Total de procedimentos: ${dados.length}`);

  if (dados.length > 0) {
    const g = dados[0];
    console.log(`\nCabecalho (1a linha):`);
    console.log(`  Operadora:        ${g.nomeOperadora} (CNPJ ${g.cnpjOperadora}, ANS ${g.registroANS})`);
    console.log(`  Nº Demonstrativo: ${g.numeroDemonstrativo}  | Emissao ${g.dataEmissao}`);
    console.log(`  Prestador:        ${g.codigoPrestador}  | CNES ${g.cnes}`);
    console.log(`  Protocolo:        ${g.numeroProtocolo}  | Lote ${g.numeroLote}  | ${g.dataProtocolo}`);

    // Guias distintas + totais
    const guias = new Set(dados.map((d) => d.numeroGuiaPrestador));
    const totalInformado = dados.reduce((s, d) => s + d.valorInformado, 0);
    const totalLiberado = dados.reduce((s, d) => s + d.valorLiberado, 0);
    const totalGlosa = dados.reduce((s, d) => s + d.valorGlosa, 0);
    const comGlosa = dados.filter((d) => d.valorGlosa > 0).length;

    console.log(`\nAgregados:`);
    console.log(`  Guias distintas:  ${guias.size}`);
    console.log(`  Procedimentos:    ${dados.length} (com glosa: ${comGlosa})`);
    console.log(`  Σ Informado:      R$ ${totalInformado.toFixed(2)}`);
    console.log(`  Σ Liberado:       R$ ${totalLiberado.toFixed(2)}`);
    console.log(`  Σ Glosa:          R$ ${totalGlosa.toFixed(2)}`);

    console.log(`\nPrimeiros 3 procedimentos:`);
    dados.slice(0, 3).forEach((d, i) => {
      console.log(
        `  ${i + 1}. guia ${d.numeroGuiaPrestador} | ${d.codigoProcedimento} ${d.descricaoProcedimento.slice(0, 40)} | ` +
          `inf ${d.valorInformado.toFixed(2)} lib ${d.valorLiberado.toFixed(2)} glosa ${d.valorGlosa.toFixed(2)}`
      );
    });

    const exporter = new XlsxExporter();
    const xlsxPath = exporter.exportToXlsx(
      dados,
      undefined,
      { nome: 'PRONTOBABY HOSPITAL DA CRIANCA LTDA', cnpj: '' },
      'analise_conta_SAMPLE.xlsx',
      outDir
    );
    console.log(`\nXLSX gerado: ${xlsxPath}`);
  } else {
    console.log('NENHUM procedimento extraido — verificar o parser/XML.');
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
