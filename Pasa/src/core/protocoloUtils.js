const fs = require('fs');

// O Demonstrativo de Pagamento pode conter mais de um <relacaoProtocolos> (um lote pago
// naquele mês pode ter vários protocolos) - extrai todos, sem duplicar.
function extractProtocolos(xmlFilePath) {
  const xml = fs.readFileSync(xmlFilePath, 'utf-8');
  const matches = [
    ...xml.matchAll(/<(?:[\w-]+:)?numeroProtocolo>\s*(\d+)\s*<\/(?:[\w-]+:)?numeroProtocolo>/g),
  ];
  return [...new Set(matches.map((m) => m[1]))];
}

module.exports = { extractProtocolos };
