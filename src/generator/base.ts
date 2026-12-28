import { ColumnSchema, DatabaseSchema, SQLType, TableSchema } from '../types';
import type { Language } from '../types';

/**
 * Generator options
 */
export interface Options {
  /**
   * Target language (optional; the factory already selects the generator)
   */
  language?: Language;

  /**
   * Whether to generate comments (default: true)
   */
  generateComments?: boolean;

  /**
   * Namespace/package name (for Go, GORM, XORM, etc.)
   */
  namespace?: string;
}

/**
 * Base language generator class
 * Defines common interface and methods for generating code in different languages
 */
export abstract class BaseGenerator {
  /**
   * Generate type definitions for the entire database schema
   */
  abstract generateDatabase(database: DatabaseSchema): string;

  /**
   * Generate type definitions for a single table
   */
  abstract generateTable(
    table: TableSchema,
    usedTypeNames?: Set<string>
  ): string;

  /**
   * Generate column type definition
   */
  abstract generateColumn(
    column: ColumnSchema,
    usedFieldNames?: Set<string>
  ): string;

  /**
   * Map SQL type to target language type
   */
  abstract mapSQLType(type: SQLType): string;

  /**
   * Split an identifier into words on separators and camelCase boundaries
   */
  protected splitWords(name: string): string[] {
    return name
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/[^A-Za-z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }

  private capitalizeWord(word: string): string {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }

  protected toPascalCase(name: string, fallback: string): string {
    const words = this.splitWords(name);
    if (words.length === 0) {
      return fallback;
    }
    const result = words.map((word) => this.capitalizeWord(word)).join('');
    return /^[0-9]/.test(result) ? `_${result}` : result;
  }

  protected toCamelCase(name: string, fallback: string): string {
    const words = this.splitWords(name);
    if (words.length === 0) {
      return fallback;
    }
    const [first, ...rest] = words;
    const result =
      first.toLowerCase() +
      rest.map((word) => this.capitalizeWord(word)).join('');
    return /^[0-9]/.test(result) ? `_${result}` : result;
  }

  /**
   * Format type name (e.g., PascalCase)
   */
  protected formatTypeName(name: string): string {
    return this.toPascalCase(name, 'Table');
  }

  /**
   * Format field name
   */
  protected formatPascalCase(name: string): string {
    return this.toPascalCase(name, 'Field');
  }

  protected formatFieldName(name: string): string {
    return this.formatPascalCase(name);
  }

  private makeUniqueName(name: string, used?: Set<string>): string {
    if (!used) {
      return name;
    }
    let candidate = name;
    let suffix = 2;
    while (used.has(candidate)) {
      candidate = `${name}${suffix}`;
      suffix++;
    }
    used.add(candidate);
    return candidate;
  }

  protected formatUniqueTypeName(
    name: string,
    usedTypeNames?: Set<string>
  ): string {
    return this.makeUniqueName(this.formatTypeName(name), usedTypeNames);
  }

  protected formatUniqueFieldName(
    name: string,
    usedFieldNames?: Set<string>
  ): string {
    return this.makeUniqueName(this.formatFieldName(name), usedFieldNames);
  }

  /**
   * Format a default value for use in an ORM tag
   * String-like literals are quoted so migrations produce valid SQL
   */
  protected formatDefaultValue(column: ColumnSchema): string | null {
    const value = column.default;
    if (value === null || value === undefined) {
      return null;
    }
    if (column.defaultExpression === true) {
      return value;
    }
    if (value === '') {
      return "''";
    }
    if (
      column.defaultExpression === undefined &&
      this.isDefaultExpression(value)
    ) {
      return value;
    }

    switch (column.type.kind) {
      case 'varchar':
      case 'text':
      case 'date':
      case 'datetime':
      case 'enum':
        return `'${value.replace(/'/g, "''")}'`;
      default:
        return value;
    }
  }

  /**
   * Fallback heuristic for manually constructed schemas without
   * the defaultExpression flag from the parser
   */
  private isDefaultExpression(value: string): boolean {
    return (
      /^current_timestamp(?:\(\d*\))?$/i.test(value) ||
      /^current_date$/i.test(value) ||
      /^now\(\)$/i.test(value) ||
      /^[a-z_][a-z0-9_]*\(.*\)$/i.test(value) ||
      /^\(.*\)$/.test(value)
    );
  }

  /**
   * Collapse a comment to a single line so it can be safely embedded in generated code
   */
  protected formatComment(comment: string): string {
    return comment.replace(/\s+/g, ' ').trim();
  }

  /**
   * Escape a value for use inside a Go string literal
   */
  protected escapeGoString(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  /**
   * Escape a value for embedding inside a Go struct tag
   */
  protected escapeTagValue(value: string): string {
    return value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/`/g, "'")
      .replace(/[\r\n]+/g, ' ');
  }

  /**
   * Escape a value for a GORM tag; GORM uses ';' as option separator
   */
  protected escapeGormTagValue(value: string): string {
    return this.escapeTagValue(value.replace(/;/g, ','));
  }

  /**
   * Escape a value for an XORM quoted tag value (e.g. comment('...'))
   */
  protected escapeXormTagValue(value: string): string {
    return this.escapeTagValue(value.replace(/['`]/g, '’'));
  }

  /**
   * Imports required for a standalone per-table file
   */
  protected getTableImports(_table: TableSchema): string[] {
    return [];
  }

  /**
   * Generate a complete file for a single table, including package and imports
   */
  generateTableFile(table: TableSchema, namespace?: string): string {
    let result = '';
    if (namespace) {
      result += `package ${namespace}\n\n`;
    }

    const imports = this.getTableImports(table);
    if (imports.length === 1) {
      result += `import "${imports[0]}"\n\n`;
    } else if (imports.length > 1) {
      result += `import (\n${imports.map((item) => `\t"${item}"`).join('\n')}\n)\n\n`;
    }

    result += this.generateTable(table);
    return result;
  }

  protected tableNeedsTimeImport(table: TableSchema): boolean {
    return table.columns.some(
      (column) => column.type.kind === 'date' || column.type.kind === 'datetime'
    );
  }

  protected needsTimeImport(database: DatabaseSchema): boolean {
    return database.tables.some((table) => this.tableNeedsTimeImport(table));
  }
}

/**
 * Language generator factory
 * Used to create generator instances for different languages
 */
export class GeneratorFactory {
  private static registry: Record<
    string,
    new (options: Options) => BaseGenerator
  > = {};

  static register(
    language: string,
    constructor: new (options: Options) => BaseGenerator
  ) {
    this.registry[language] = constructor;
  }

  static createGenerator(
    language: Language,
    options: Options = {}
  ): BaseGenerator {
    const Generator = this.registry[language];
    if (!Generator) {
      throw new Error(`Unsupported language: ${language}`);
    }
    return new Generator(options);
  }
}
