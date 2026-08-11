import 'reflect-metadata';
import { DataSource, EntityTarget, ObjectLiteral, Repository } from 'typeorm';
import { Bradesco, Glosa } from '../entities';

export { Bradesco, Glosa };

let _dataSource: DataSource | null = null;

export function getAppDataSource(): DataSource {
  if (!_dataSource) {
    _dataSource = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST,
      port: parseInt(process.env.DB_PORT || '5432'),
      username: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      synchronize: false,
      logging: process.env.DB_LOGGING === 'true',
      entities: [Bradesco, Glosa],
    });
  }
  return _dataSource;
}

// Alias para compatibilidade
export const AppDataSource = {
  get isInitialized() {
    return _dataSource?.isInitialized ?? false;
  },
  async initialize() {
    const ds = getAppDataSource();
    if (!ds.isInitialized) {
      await ds.initialize();
    }
    return ds;
  },
  async destroy() {
    if (_dataSource?.isInitialized) {
      await _dataSource.destroy();
    }
  },
  getRepository<Entity extends ObjectLiteral>(target: EntityTarget<Entity>): Repository<Entity> {
    return getAppDataSource().getRepository(target);
  },
};
