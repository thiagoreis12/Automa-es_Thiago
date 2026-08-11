module.exports = {
  // Relatório Pagamento
  menuItemLink: 'a.item-acao:has-text("Demonstrativo de Pagamento - TISS 4")',
  operadoraSelect: '#cod_operadora_pgto',
  mesAnoRefSelect: '#mes_ano_ref',
  dateLinkPattern: 'a[href^="prs0298b.asp"]',
  // Referência do site; a automação NÃO clica nele (diálogo nativo do Chrome).
  // Em vez disso gera PDF via page.pdf() — funciona em headless sem o botão "Salvar".
  imprimirIcon: 'img[title="Imprimir"], img[alt="Imprimir"], img[src*="printer_c.gif"]',
};
