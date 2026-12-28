import { ColumnSchema, TableSchema } from '../types';
import { Options } from './base';
import { GoBaseGenerator } from './go-base';

/**
 * GORM language generator
 * Generates type definitions conforming to GORM conventions
 */
export class GormGenerator extends GoBaseGenerator {
  constructor(options: Options = {}) {
    super(options);
  }

  /**
   * Generate type definition for a single table, including TableName()
   */
  generateTable(table: TableSchema, usedTypeNames?: Set<string>): string {
    const typeName = this.formatUniqueTypeName(table.name, usedTypeNames);
    let result = this.generateStruct(table, typeName);
    result += `\nfunc (${typeName}) TableName() string {\n`;
    result += `\treturn "${this.escapeGoString(table.name)}"\n`;
    result += '}\n';
    return result;
  }

  /**
   * Generate column type definition
   */
  generateColumn(column: ColumnSchema, usedFieldNames?: Set<string>): string {
    const fieldName = this.formatUniqueFieldName(column.name, usedFieldNames);
    const typeName = this.mapSQLType(column.type);
    const tag = this.generateGormTag(column);

    let result = `\t${fieldName} ${typeName} ${tag}`;
    if (column.comment && this.options.generateComments !== false) {
      result += ` // ${this.formatComment(column.comment)}`;
    }
    result += '\n';

    return result;
  }

  /**
   * Generate GORM struct tags
   */
  private generateGormTag(column: ColumnSchema): string {
    const tags = [];

    // add column tag
    tags.push(`column:${this.escapeGormTagValue(column.name)}`);

    // add type tag
    tags.push(`type:${this.getSQLTypeTag(column.type)}`);

    // add primaryKey tag
    if (column.primaryKey) {
      tags.push('primaryKey');
    }

    // add unique tag
    if (column.unique) {
      tags.push('unique');
    }

    // add not null tag
    if (!column.nullable) {
      tags.push('not null');
    }

    // add default tag
    const defaultValue = this.formatDefaultValue(column);
    if (defaultValue !== null) {
      tags.push(`default:${this.escapeGormTagValue(defaultValue)}`);
    }

    // add autoIncrement tag
    if (column.autoIncrement) {
      tags.push('autoIncrement');
    }

    // add comment tag
    if (column.comment) {
      tags.push(
        `comment:${this.escapeGormTagValue(this.formatComment(column.comment))}`
      );
    }

    return `\`gorm:"${tags.join(';')}" json:"${this.escapeTagValue(column.name)}"\``;
  }
}
