import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('XmlParser', () => {
  describe('constructor', () => {
    it('deve criar instancia do XmlParser', async () => {
      const { XmlParser } = await import('../XmlParser.js');
      const parser = new XmlParser();

      expect(parser).toBeDefined();
    });
  });

  describe('parse', () => {
    it('deve parsear XML TISS e retornar linhas do Excel', async () => {
      const { XmlParser } = await import('../XmlParser.js');
      const parser = new XmlParser();

      const xmlContent = `
        <?xml version="1.0"?>
        <mensagemTISS>
          <ans:registroANS>123456</ans:registroANS>
          <ans:numeroDemonstrativo>DEMO001</ans:numeroDemonstrativo>
          <ans:nomeOperadora>CASSI</ans:nomeOperadora>
          <ans:numeroCNPJ>12345678000190</ans:numeroCNPJ>
          <ans:dataEmissao>2025-01-15</ans:dataEmissao>
          <ans:cnpjContratado>98765432000110</ans:cnpjContratado>
          <ans:CNES>1234567</ans:CNES>
          <ans:dadosProtocolo>
            <ans:numeroProtocolo>PROT001</ans:numeroProtocolo>
            <ans:dataProtocolo>2025-01-10</ans:dataProtocolo>
            <ans:situacaoProtocolo>6</ans:situacaoProtocolo>
            <ans:valorInformadoGeral>1000.00</ans:valorInformadoGeral>
            <ans:valorProcessadoGeral>950.00</ans:valorProcessadoGeral>
            <ans:valorLiberadoGeral>900.00</ans:valorLiberadoGeral>
            <ans:valorGlosaGeral>50.00</ans:valorGlosaGeral>
            <ans:relacaoGuias>
              <ans:numeroGuiaPrestador>G001</ans:numeroGuiaPrestador>
              <ans:numeroGuiaOperadora>OP001</ans:numeroGuiaOperadora>
              <ans:senha>SENHA123</ans:senha>
              <ans:numeroCarteira>CART123456</ans:numeroCarteira>
              <ans:dataInicioFat>2025-01-01</ans:dataInicioFat>
              <ans:situacaoGuia>6</ans:situacaoGuia>
              <ans:valorInformadoGuia>500.00</ans:valorInformadoGuia>
              <ans:valorProcessadoGuia>480.00</ans:valorProcessadoGuia>
              <ans:valorLiberadoGuia>470.00</ans:valorLiberadoGuia>
              <ans:valorGlosaGuia>20.00</ans:valorGlosaGuia>
              <ans:detalhesGuia>
                <ans:sequencialItem>1</ans:sequencialItem>
                <ans:dataRealizacao>2025-01-05</ans:dataRealizacao>
                <ans:codigoTabela>22</ans:codigoTabela>
                <ans:codigoProcedimento>40302610</ans:codigoProcedimento>
                <ans:descricaoProcedimento>Consulta Medica</ans:descricaoProcedimento>
                <ans:grauParticipacao>1</ans:grauParticipacao>
                <ans:valorInformado>150.00</ans:valorInformado>
                <ans:qtdExecutada>1</ans:qtdExecutada>
                <ans:valorProcessado>150.00</ans:valorProcessado>
                <ans:valorLiberado>150.00</ans:valorLiberado>
                <ans:valorGlosa>0.00</ans:valorGlosa>
              </ans:detalhesGuia>
            </ans:relacaoGuias>
          </ans:dadosProtocolo>
        </mensagemTISS>
      `;

      const rows = parser.parse(xmlContent, '02/01/2025 00:00:00');

      expect(rows).toHaveLength(1);
      expect(rows[0].registroANS).toBe('123456');
      expect(rows[0].numeroDemonstrativo).toBe('DEMO001');
      expect(rows[0].nomeOperadora).toBe('CASSI');
      expect(rows[0].numeroProtocolo).toBe('PROT001');
      expect(rows[0].numeroGuiaPrestador).toBe('G001');
      expect(rows[0].sequencialItem).toBe('1');
    });

    it('deve formatar datas de YYYY-MM-DD para DD/MM/YYYY', async () => {
      const { XmlParser } = await import('../XmlParser.js');
      const parser = new XmlParser();

      const xmlContent = `
        <?xml version="1.0"?>
        <mensagemTISS>
          <ans:dataEmissao>2025-06-15</ans:dataEmissao>
          <ans:dadosProtocolo>
            <ans:dataProtocolo>2025-06-10</ans:dataProtocolo>
            <ans:relacaoGuias>
              <ans:detalhesGuia>
                <ans:dataRealizacao>2025-06-05</ans:dataRealizacao>
              </ans:detalhesGuia>
            </ans:relacaoGuias>
          </ans:dadosProtocolo>
        </mensagemTISS>
      `;

      const rows = parser.parse(xmlContent, '02/01/2025');

      expect(rows[0].dataEmissao).toBe('15/06/2025');
      expect(rows[0].dataProtocolo).toBe('10/06/2025');
      expect(rows[0].dataRealizacao).toBe('05/06/2025');
    });

    it('deve formatar valores com 2 casas decimais', async () => {
      const { XmlParser } = await import('../XmlParser.js');
      const parser = new XmlParser();

      const xmlContent = `
        <?xml version="1.0"?>
        <mensagemTISS>
          <ans:valorInformadoGeral>1000.5</ans:valorInformadoGeral>
          <ans:dadosProtocolo>
            <ans:relacaoGuias>
              <ans:valorInformadoGuia>500.9</ans:valorInformadoGuia>
              <ans:detalhesGuia>
                <ans:valorInformado>150</ans:valorInformado>
              </ans:detalhesGuia>
            </ans:relacaoGuias>
          </ans:dadosProtocolo>
        </mensagemTISS>
      `;

      const rows = parser.parse(xmlContent, '02/01/2025');

      expect(rows[0].valorInformadoProtocolo).toBe('1000.50');
      expect(rows[0].valorInformadoGuia).toBe('500.90');
      expect(rows[0].valorInformado).toBe('150.00');
    });

    it('deve mapear situacao para descricao', async () => {
      const { XmlParser } = await import('../XmlParser.js');
      const parser = new XmlParser();

      const xmlContent = `
        <?xml version="1.0"?>
        <mensagemTISS>
          <ans:dadosProtocolo>
            <ans:situacaoProtocolo>6</ans:situacaoProtocolo>
            <ans:relacaoGuias>
              <ans:situacaoGuia>3</ans:situacaoGuia>
              <ans:detalhesGuia></ans:detalhesGuia>
            </ans:relacaoGuias>
          </ans:dadosProtocolo>
        </mensagemTISS>
      `;

      const rows = parser.parse(xmlContent, '02/01/2025');

      expect(rows[0].situacaoProtocolo).toBe('Pagamento efetuado');
      expect(rows[0].situacaoGuia).toBe('Liberado para pagamento');
    });

    it('deve remover hora da data de pagamento', async () => {
      const { XmlParser } = await import('../XmlParser.js');
      const parser = new XmlParser();

      const xmlContent = `
        <?xml version="1.0"?>
        <mensagemTISS>
          <ans:dadosProtocolo>
            <ans:relacaoGuias>
              <ans:detalhesGuia></ans:detalhesGuia>
            </ans:relacaoGuias>
          </ans:dadosProtocolo>
        </mensagemTISS>
      `;

      const rows = parser.parse(xmlContent, '02/01/2025 00:00:00');

      expect(rows[0].dataPagamento).toBe('02/01/2025');
    });

    it('deve retornar array vazio para XML invalido', async () => {
      const { XmlParser } = await import('../XmlParser.js');
      const parser = new XmlParser();

      const xmlContent = 'Invalid XML content';

      const rows = parser.parse(xmlContent, '02/01/2025');

      expect(rows).toHaveLength(0);
    });

    it('deve processar multiplas guias', async () => {
      const { XmlParser } = await import('../XmlParser.js');
      const parser = new XmlParser();

      const xmlContent = `
        <?xml version="1.0"?>
        <mensagemTISS>
          <ans:dadosProtocolo>
            <ans:relacaoGuias>
              <ans:numeroGuiaPrestador>G001</ans:numeroGuiaPrestador>
              <ans:detalhesGuia>
                <ans:sequencialItem>1</ans:sequencialItem>
              </ans:detalhesGuia>
              <ans:detalhesGuia>
                <ans:sequencialItem>2</ans:sequencialItem>
              </ans:detalhesGuia>
            </ans:relacaoGuias>
            <ans:relacaoGuias>
              <ans:numeroGuiaPrestador>G002</ans:numeroGuiaPrestador>
              <ans:detalhesGuia>
                <ans:sequencialItem>1</ans:sequencialItem>
              </ans:detalhesGuia>
            </ans:relacaoGuias>
          </ans:dadosProtocolo>
        </mensagemTISS>
      `;

      const rows = parser.parse(xmlContent, '02/01/2025');

      expect(rows).toHaveLength(3);
    });
  });

  describe('xmlParser singleton', () => {
    it('deve exportar instancia singleton', async () => {
      const { xmlParser } = await import('../XmlParser.js');

      expect(xmlParser).toBeDefined();
      expect(typeof xmlParser.parse).toBe('function');
    });
  });
});

describe('ExcelRow interface', () => {
  it('deve ter todas as propriedades necessarias', async () => {
    const { XmlParser } = await import('../XmlParser.js');
    const parser = new XmlParser();

    const xmlContent = `
      <?xml version="1.0"?>
      <mensagemTISS>
        <ans:dadosProtocolo>
          <ans:relacaoGuias>
            <ans:detalhesGuia></ans:detalhesGuia>
          </ans:relacaoGuias>
        </ans:dadosProtocolo>
      </mensagemTISS>
    `;

    const rows = parser.parse(xmlContent, '02/01/2025');

    if (rows.length > 0) {
      const row = rows[0];
      expect(row).toHaveProperty('registroANS');
      expect(row).toHaveProperty('numeroDemonstrativo');
      expect(row).toHaveProperty('nomeOperadora');
      expect(row).toHaveProperty('cnpjOperadora');
      expect(row).toHaveProperty('dataEmissao');
      expect(row).toHaveProperty('cnpjPrestador');
      expect(row).toHaveProperty('cnes');
      expect(row).toHaveProperty('numeroProtocolo');
      expect(row).toHaveProperty('dataProtocolo');
      expect(row).toHaveProperty('situacaoProtocolo');
      expect(row).toHaveProperty('numeroGuiaPrestador');
      expect(row).toHaveProperty('sequencialItem');
      expect(row).toHaveProperty('dataRealizacao');
    }
  });
});
