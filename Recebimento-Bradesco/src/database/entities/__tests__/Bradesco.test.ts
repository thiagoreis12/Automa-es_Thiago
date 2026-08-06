import { describe, it, expect } from 'vitest';
import { Bradesco } from '../Bradesco.js';

describe('Recebimento-Bradesco Entity', () => {
  it('should create a Recebimento-Bradesco instance', () => {
    const bradesco = new Bradesco();
    expect(bradesco).toBeInstanceOf(Bradesco);
  });

  it('should have all required properties', () => {
    const bradesco = new Bradesco();

    // Operadora fields
    expect(bradesco).toHaveProperty('registro_ans');
    expect(bradesco).toHaveProperty('numero_demonstrativo');
    expect(bradesco).toHaveProperty('nome_operadora');
    expect(bradesco).toHaveProperty('cnpj_operadora');
    expect(bradesco).toHaveProperty('data_emissao');

    // Clinic fields
    expect(bradesco).toHaveProperty('nome_clinic');
    expect(bradesco).toHaveProperty('cnpj_clinic');
    expect(bradesco).toHaveProperty('codigo_prestador');
    expect(bradesco).toHaveProperty('cnes');

    // Protocolo fields
    expect(bradesco).toHaveProperty('numero_protocolo');
    expect(bradesco).toHaveProperty('data_protocolo');
    expect(bradesco).toHaveProperty('situacao_protocolo');
    expect(bradesco).toHaveProperty('data_pagamento');

    // Guia fields
    expect(bradesco).toHaveProperty('numero_guia_prestador');
    expect(bradesco).toHaveProperty('numero_guia_operadora');
    expect(bradesco).toHaveProperty('senha');
    expect(bradesco).toHaveProperty('numero_carteira');
    expect(bradesco).toHaveProperty('situacao_guia');
    expect(bradesco).toHaveProperty('valor_informado_guia');
    expect(bradesco).toHaveProperty('valor_processado_guia');
    expect(bradesco).toHaveProperty('valor_liberado_guia');
    expect(bradesco).toHaveProperty('valor_glosa_guia');

    // Item fields
    expect(bradesco).toHaveProperty('sequencial_item');
    expect(bradesco).toHaveProperty('data_realizacao');
    expect(bradesco).toHaveProperty('codigo_tabela');
    expect(bradesco).toHaveProperty('codigo_procedimento');
    expect(bradesco).toHaveProperty('descricao_procedimento');
    expect(bradesco).toHaveProperty('qtd_executada');
    expect(bradesco).toHaveProperty('grau_participacao');
    expect(bradesco).toHaveProperty('tipo_glosa');
    expect(bradesco).toHaveProperty('glosas');
    expect(bradesco).toHaveProperty('valor_informado_item');
    expect(bradesco).toHaveProperty('valor_processado_item');
    expect(bradesco).toHaveProperty('valor_liberado_item');
    expect(bradesco).toHaveProperty('valor_glosa_item');

    // Protocolo valores
    expect(bradesco).toHaveProperty('valor_informado_protocolo');
    expect(bradesco).toHaveProperty('valor_processado_protocolo');
    expect(bradesco).toHaveProperty('valor_liberado_protocolo');
    expect(bradesco).toHaveProperty('valor_glosa_protocolo');

    // Timestamps
    expect(bradesco).toHaveProperty('created_at');
    expect(bradesco).toHaveProperty('update_at');
  });

  it('should allow setting properties', () => {
    const bradesco = new Bradesco();

    bradesco.numero_protocolo = '123456789012';
    bradesco.data_protocolo = '2025-01-01';
    bradesco.situacao_protocolo = 'PAGO';
    bradesco.valor_informado_protocolo = 100.0;
    bradesco.valor_processado_protocolo = 100.0;
    bradesco.valor_liberado_protocolo = 100.0;
    bradesco.valor_glosa_protocolo = 0.0;

    expect(bradesco.numero_protocolo).toBe('123456789012');
    expect(bradesco.data_protocolo).toBe('2025-01-01');
    expect(bradesco.situacao_protocolo).toBe('PAGO');
    expect(bradesco.valor_informado_protocolo).toBe(100.0);
  });

  it('should allow null for nullable fields', () => {
    const bradesco = new Bradesco();

    bradesco.registro_ans = null;
    bradesco.nome_clinic = null;
    bradesco.data_pagamento = null;
    bradesco.valor_informado_guia = null;

    expect(bradesco.registro_ans).toBeNull();
    expect(bradesco.nome_clinic).toBeNull();
    expect(bradesco.data_pagamento).toBeNull();
    expect(bradesco.valor_informado_guia).toBeNull();
  });
});
