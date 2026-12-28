import { ColumnSchema, DatabaseSchema, SQLType, TableSchema } from '../types';
import { BaseGenerator, Options } from './base';

/**
 * Shared base class for Go-based generators (Go, GORM, XORM)
 * Handles package/import scaffolding, struct generation and Go type mapping
 */
export abstract class GoBaseGenerator extends BaseGenerator {
  protected options: Options;

  constructor(options: Options = {}) {
    super();
    this.options = options;
  }

  /**
   * Generate type definitions for the entire database schema
   */
  generateDatabase(database: DatabaseSchema): string {
    let result = `// Database: ${database.name}\n`;
    result += `// Dialect: ${database.dialect}\n\n`;

    // Add package statement if namespace is provided
    if (this.options.namespace) {
      result += `package ${this.options.namespace}\n\n`;
    }

    // Add imports if needed
    if (this.needsTimeImport(database)) {
      result += `import "time"\n\n`;
    }

    const usedTypeNames = new Set<string>();
    for (const table of database.tables) {
      result += this.generateTable(table, usedTypeNames);
      result += '\n';
    }

    return result;
  }

  /**
   * Generate a struct with the given type name
   */
  protected generateStruct(table: TableSchema, typeName: string): string {
    let result = `// ${table.name} table structure\n`;
    result += `type ${typeName} struct {\n`;

    const usedFieldNames = new Set<string>();
    for (const column of table.columns) {
      result += this.generateColumn(column, usedFieldNames);
    }

    result += '}\n';
    return result;
  }

  /**
   * Generate type definition for a single table
   */
  generateTable(table: TableSchema, usedTypeNames?: Set<string>): string {
    const typeName = this.formatUniqueTypeName(table.name, usedTypeNames);
    return this.generateStruct(table, typeName);
  }

  /**
   * Map SQL type to Go type
   */
  mapSQLType(type: SQLType): string {
    switch (type.kind) {
      case 'int':
        return 'int';
      case 'bigint':
        return 'int64';
      case 'float':
      case 'decimal':
        return 'float64';
      case 'varchar':
      case 'char':
      case 'uuid':
      case 'text':
        return 'string';
      case 'boolean':
        return 'bool';
      case 'date':
      case 'datetime':
        return 'time.Time';
      case 'json':
        return 'interface{}';
      case 'enum':
        return 'string';
      case 'array':
        return `[]${this.mapSQLType(type.element)}`;
      default:
        return 'string';
    }
  }

  protected getTableImports(table: TableSchema): string[] {
    return this.tableNeedsTimeImport(table) ? ['time'] : [];
  }

  /**
   * Build the SQL type representation used in GORM/XORM struct tags
   */
  protected getSQLTypeTag(type: SQLType): string {
    switch (type.kind) {
      case 'int':
        return type.length ? `int(${type.length})` : 'int';
      case 'bigint':
        return type.length ? `bigint(${type.length})` : 'bigint';
      case 'float':
      case 'decimal':
        if (!type.precision) {
          return type.kind;
        }
        return type.scale
          ? `${type.kind}(${type.precision},${type.scale})`
          : `${type.kind}(${type.precision})`;
      case 'varchar':
        return type.length ? `varchar(${type.length})` : 'varchar';
      case 'char':
        return type.length ? `char(${type.length})` : 'char';
      case 'uuid':
        return 'uuid';
      case 'text':
        return 'text';
      case 'boolean':
        return 'bool';
      case 'date':
        return 'date';
      case 'datetime':
        return 'datetime';
      case 'json':
        return 'json';
      case 'enum':
        return 'enum';
      case 'array':
        return `${this.getSQLTypeTag(type.element)}[]`;
      default:
        return 'string';
    }
  }
}
