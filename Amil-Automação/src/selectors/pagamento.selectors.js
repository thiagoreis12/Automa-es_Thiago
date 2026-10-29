module.exports = {
  // Relatório Pagamento
  menuItemLink: 'a.item-acao:has-text("Demonstrativo de Pagamento - TISS 4")',
  operadoraSelect: '#cod_operadora_pgto',
  mesAnoRefSelect: '#mes_ano_ref',
  // Datas de pagamento na lista do mês (sem detalhe por protocolo).
  dateLinkPattern: 'a[href^="prs0298b.asp"]:not([href*="num_protocolo"])',
  // Protocolos dentro de uma data de pagamento (ind_detalhe / num_protocolo).
  protocolLinkPattern: 'a[href^="prs0298b.asp"][href*="num_protocolo"]',
  // Referência do site; a automação NÃO clica nele (diálogo nativo do Chrome).
  // PDF: abre a URL do protocolo numa página isolada e usa page.pdf() (sem frameset).
  imprimirIcon: 'img[title="Imprimir"], img[alt="Imprimir"], img[src*="printer_c.gif"]',
};
