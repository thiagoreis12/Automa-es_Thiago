import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Entity que mapeia a tabela 'bradesco' existente no banco
 */
@Entity('bradesco')
export class Bradesco {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: number;

  // Identificação ANS / Operadora
  @Column({ type: 'varchar', length: 30, nullable: true })
  registro_ans!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  numero_demonstrativo!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  nome_operadora!: string | null;

  @Column({ type: 'char', length: 14, nullable: true })
  cnpj_operadora!: string | null;

  @Column({ type: 'date', nullable: true })
  data_emissao!: string | null;

  // Clinic
  @Column({ type: 'varchar', length: 255, nullable: true })
  nome_clinic!: string | null;

  @Column({ type: 'char', length: 14, nullable: true })
  cnpj_clinic!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  codigo_prestador!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  cnes!: string | null;

  // Protocolo
  @Column({ type: 'varchar', length: 30 })
  numero_protocolo!: string;

  @Column({ type: 'date' })
  data_protocolo!: string;

  @Column({ type: 'varchar', length: 50 })
  situacao_protocolo!: string;

  @Column({ type: 'date', nullable: true })
  data_pagamento!: string | null;

  // Guia
  @Column({ type: 'varchar', length: 50, nullable: true })
  numero_guia_prestador!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  numero_guia_operadora!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  senha!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  numero_carteira!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  situacao_guia!: string | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor_informado_guia!: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor_processado_guia!: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor_liberado_guia!: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor_glosa_guia!: number | null;

  // Item
  @Column({ type: 'integer', nullable: true })
  sequencial_item!: number | null;

  @Column({ type: 'date', nullable: true })
  data_realizacao!: string | null;

  @Column({ type: 'integer', nullable: true })
  codigo_tabela!: number | null;

  @Column({ type: 'integer', nullable: true })
  codigo_procedimento!: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  descricao_procedimento!: string | null;

  @Column({ type: 'integer', nullable: true })
  qtd_executada!: number | null;

  @Column({ type: 'integer', nullable: true })
  grau_participacao!: number | null;

  @Column({ type: 'integer', nullable: true })
  tipo_glosa!: number | null;

  @Column({ type: 'text', nullable: true })
  glosas!: string | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor_informado_item!: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor_processado_item!: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor_liberado_item!: number | null;

  @Column({ type: 'numeric', precision: 15, scale: 2, nullable: true })
  valor_glosa_item!: number | null;

  // Protocolo valores
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  valor_informado_protocolo!: number;

  @Column({ type: 'numeric', precision: 15, scale: 2 })
  valor_processado_protocolo!: number;

  @Column({ type: 'numeric', precision: 15, scale: 2 })
  valor_liberado_protocolo!: number;

  @Column({ type: 'numeric', precision: 15, scale: 2 })
  valor_glosa_protocolo!: number;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn({ name: 'update_at' })
  update_at!: Date;
}
