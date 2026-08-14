module.exports = {
  radioProtocolo: 'label[for="PROTOCOLOS"]',
  radioPersonalizado: 'label[for="PERSONALIZADO"]',
  dataInicial: '#dataInicial',
  dataFinal: '#dataFinal',
  statusRadioLabel: (id) => `label[for="${id}"]`,
  pesquisarButton: 'button[type="submit"][value="filtrar"]',
  resultRows: 'table.sub-grid tbody tr',
  protocoloCell: 'td[aria-label="Nº protocolo"]',
  referenciaCell: 'td[aria-label="Referência"]',
  visualizarButton: 'button.icone-visualizar',
  downloadButtons: '.topo-download button.download',
  voltarButton: 'button.voltar',
};
