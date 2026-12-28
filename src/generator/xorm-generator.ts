import { ColumnSchema } from '../types';
import { Options } from './base';
import { GoBaseGenerator } from './go-base';

/**
 * XORM language generator
 * Generates type definitions conforming to XORM conventions
 */
export class XormGenerator extends GoBaseGenerator {
  constructor(options: Options = {}) {
    super(options);
  }

  /**
   * Generate column type definition
   */
  generateColumn(column: ColumnSchema, usedFieldNames?: Set<string>): string {
    const fieldName = this.formatUniqueFieldName(column.name, usedFieldNames);
    const typeName = this.mapSQLType(column.type);
    const tag = this.generateXormTag(column);

    let result = `\t${fieldName} ${typeName} ${tag}`;
    if (column.comment && this.options.generateComments !== false) {
      result += ` // ${this.formatComment(column.comment)}`;
    }
    result += '\n';

    return result;
  }

  /**
   * Generate XORM struct tags
   */
  private generateXormTag(column: ColumnSchema): string {
    const tags = [];

    // add column tag
    const columnName = /^[A-Za-z_][A-Za-z0-9_]*$/.test(column.name)
      ? column.name
      : `'${this.escapeXormTagValue(column.name)}'`;
    tags.push(columnName);

    // add type tag
    tags.push(this.getSQLTypeTag(column.type));

    // add primaryKey tag
    if (column.primaryKey) {
      tags.push('pk');
    }

    // add unique tag
    if (column.unique) {
      tags.push('unique');
    }

    // add not null tag
    if (!column.nullable) {
      tags.push('notnull');
    }

    // add default tag
    const defaultValue = this.formatDefaultValue(column);
    if (defaultValue !== null) {
      tags.push(`default(${this.escapeTagValue(defaultValue)})`);
    }

    // add autoIncrement tag
    if (column.autoIncrement) {
      tags.push('autoincr');
    }

    // add comment tag
    if (column.comment) {
      tags.push(
        `comment('${this.escapeXormTagValue(this.formatComment(column.comment))}')`
      );
    }

    return `\`xorm:"${tags.join(' ')}" json:"${this.escapeTagValue(column.name)}"\``;
  }
}
