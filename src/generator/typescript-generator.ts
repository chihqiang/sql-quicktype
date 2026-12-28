import { ColumnSchema, DatabaseSchema, SQLType, TableSchema } from '../types';
import { BaseGenerator, Options } from './base';

/**
 * TypeScript language generator
 * Generates type definitions conforming to TypeScript conventions
 */
export class TypeScriptGenerator extends BaseGenerator {
  private options: Options;
  constructor(options: Options = {}) {
    super();
    this.options = options;
  }

  /**
   * Format field name (camelCase)
   */
  protected formatFieldName(name: string): string {
    return this.toCamelCase(name, 'field');
  }

  /**
   * Generate type definitions for the entire database schema
   */
  generateDatabase(database: DatabaseSchema): string {
    let result = `// Database: ${database.name}\n`;
    result += `// Dialect: ${database.dialect}\n\n`;

    const usedTypeNames = new Set<string>();
    for (const table of database.tables) {
      result += this.generateTable(table, usedTypeNames);
      result += '\n';
    }

    return result;
  }

  /**
   * Generate type definition for a single table
   */
  generateTable(table: TableSchema, usedTypeNames?: Set<string>): string {
    const typeName = this.formatUniqueTypeName(table.name, usedTypeNames);
    let result = `// ${table.name} table structure\n`;
    result += `export interface ${typeName} {\n`;

    const usedFieldNames = new Set<string>();
    for (const column of table.columns) {
      result += this.generateColumn(column, usedFieldNames);
    }

    result += '}\n';
    return result;
  }

  /**
   * Generate column type definition
   */
  generateColumn(column: ColumnSchema, usedFieldNames?: Set<string>): string {
    const fieldName = this.formatUniqueFieldName(column.name, usedFieldNames);
    const typeName = this.mapSQLType(column.type);
    const optional = column.nullable ? '?' : '';

    let result = `\t${fieldName}${optional}: ${typeName}`;
    if (column.comment && this.options.generateComments !== false) {
      result += `; // ${this.formatComment(column.comment)}`;
    }
    result += '\n';

    return result;
  }

  /**
   * Map SQL type to TypeScript type
   */
  mapSQLType(type: SQLType): string {
    switch (type.kind) {
      case 'int':
      case 'bigint':
        return 'number';
      case 'float':
      case 'decimal':
        return 'number';
      case 'varchar':
      case 'char':
      case 'uuid':
      case 'text':
        return 'string';
      case 'boolean':
        return 'boolean';
      case 'date':
      case 'datetime':
        return 'Date';
      case 'json':
        return 'unknown';
      case 'enum':
        if (type.values && type.values.length > 0) {
          return type.values
            .map((v) => `'${this.escapeStringLiteral(v)}'`)
            .join(' | ');
        }
        return 'string';
      case 'array': {
        const element = this.mapSQLType(type.element);
        return element.includes(' | ') ? `(${element})[]` : `${element}[]`;
      }
      default:
        return 'string';
    }
  }

  private escapeStringLiteral(value: string): string {
    return value
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n');
  }
}
