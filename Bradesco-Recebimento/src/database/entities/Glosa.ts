import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Entity que mapeia a tabela 'glosas' existente no banco
 */
@Entity('glosas')
export class Glosa {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'integer' })
  disallowance_code!: number;

  @Column({ type: 'varchar', length: 255 })
  disallowance_description!: string;
}
