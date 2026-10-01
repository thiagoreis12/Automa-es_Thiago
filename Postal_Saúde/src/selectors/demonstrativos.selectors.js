// Seletores comuns às páginas de Demonstrativo de Pagamento e Análise de Conta
// (/Demonstrativos/Pagamento/Demonstrativos e /Demonstrativos/AnaliseConta/Index) -
// as duas usam o mesmo componente Angular de filtro (bc-filtro-demonstrativo).
module.exports = {
  operadoraSelect2Choice: '#s2id_OperadorasCredenciadas_HandleOperadoraSelected .select2-choice',
  operadoraHiddenSelect: '#OperadorasCredenciadas_HandleOperadoraSelected',
  select2ActiveDrop: '.select2-drop-active',
  select2ResultItem: '.select2-drop-active .select2-results li',

  // Só existe na página de Pagamento
  competenciaTabLink: 'a[href="#tab_competencia"]',
  mesCalendarIcon: '#tab_competencia .glyphicon-calendar',
  datepickerWidget: '.bootstrap-datetimepicker-widget',
  datepickerMonthsView: '.datepicker-months',
  datepickerYearLabel: '.datepicker-months .picker-switch',
  datepickerPrevYear: '.datepicker-months th.prev',
  datepickerNextYear: '.datepicker-months th.next',
  datepickerMonthSpan: '.datepicker-months span.month',

  // Só existe na página de Análise de Conta (aparece depois de escolher a operadora)
  protocoloInput: '#Protocolo',

  baixarXmlButton: '#btn-Baixar_XML',
};
