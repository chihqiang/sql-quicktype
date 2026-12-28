import { ColumnSchema } from '../types';
import { Options } from './base';
import { GoBaseGenerator } from './go-base';

/**
 * Go language generator
 * Generates type definitions conforming to Go conventions
 */
export class GoGenerator extends GoBaseGenerator {
  constructor(options: Options = {}) {
    super(options);
  }

  /**
   * Generate column type definition
   */
  generateColumn(column: ColumnSchema, usedFieldNames?: Set<string>): string {
    const fieldName = this.formatUniqueFieldName(column.name, usedFieldNames);
    const typeName = this.mapSQLType(column.type);
    const tag = this.generateGoTag(column);

    let result = `\t${fieldName} ${typeName} ${tag}`;
    if (column.comment && this.options.generateComments !== false) {
      result += ` // ${this.formatComment(column.comment)}`;
    }
    result += '\n';

    return result;
  }

  /**
   * Generate Go struct tags
   */
  private generateGoTag(column: ColumnSchema): string {
    const tags = [];
    const columnName = this.escapeTagValue(column.name);
    tags.push(`json:"${columnName}"`);
    tags.push(`db:"${columnName}"`);
    return `\`${tags.join(' ')}\``;
  }
}
