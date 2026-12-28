import {
  ColumnSchema,
  DatabaseSchema,
  SQLType,
  TableSchema,
  TableIndex,
  IntType,
  BigIntType,
  FloatType,
  DecimalType,
  CharType,
  VarcharType,
  TextType,
  BooleanType,
  DateType,
  DateTimeType,
  JsonType,
  EnumType,
  UuidType,
} from '../types';
import { nodeSqlParserAdapter } from './node-sql-parser';
import type {
  ColumnDefinition,
  DialectParserAdapter,
  ParsedColumn,
  ParsedTable,
  ColumnTypeDefinition,
} from './types';
import { unescapeSQLString } from './utils';

export type {
  CreateTableAST,
  ColumnDefinition,
  ConstraintDefinition,
  IndexDefinition,
  ColumnTypeDefinition,
  DialectParserAdapter,
  ParsedTable,
  ParsedColumn,
  ParsedForeignKey,
  ParsedIndex,
} from './types';

/**
 * Type resolver interface
 * For custom SQL type to SQLType mapping logic
 */
export interface TypeResolver {
  /**
   * Resolve SQL type definition to SQLType
   * @param def Column definition
   * @returns SQLType object
   */
  resolve(def: ColumnDefinition['definition']): SQLType | null;
}

/**
 * SQL parser configuration
 */
export interface SQLParserOptions {
  /**
   * Database dialect (affects AST parsing rules)
   */
  dialect: string;

  /**
   * Database name (used to build DatabaseSchema)
   */
  dbName?: string;

  /**
   * Enable strict mode
   * In strict mode, unrecognized types throw an error instead of falling back to text
   * Default: false
   */
  strictMode?: boolean;

  /**
   * Whether to ignore comments
   * Default: false
   */
  ignoreComments?: boolean;

  /**
   * Whether to parse foreign key constraints
   * Default: true
   */
  parseForeignKeys?: boolean;

  /**
   * Whether to parse indexes
   * Default: true
   */
  parseIndexes?: boolean;

  /**
   * Whether to map tinyint(1) to boolean
   * MySQL stores BOOLEAN as tinyint(1), but tinyint(1) can also hold
   * values other than 0/1. Default: true
   */
  tinyint1AsBool?: boolean;

  /**
   * Custom type resolvers
   * Used to extend or override the default type resolution logic
   */
  typeResolvers?: TypeResolver[];
}

export function parseSQL(
  sql: string,
  options: SQLParserOptions = { dialect: 'mysql' }
): DatabaseSchema {
  if (!sql || typeof sql !== 'string') {
    throw new Error('SQL string is required and must be a string');
  }

  try {
    const tables = nodeSqlParserAdapter.parse(sql, options.dialect);
    const sqlParser = new SQLParser(options);
    return sqlParser.parseTables(tables);
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(
        `SQL parsing error: ${error.message}\n` +
          `Dialect: ${options.dialect}\n` +
          `SQL length: ${sql.length} characters\n` +
          `First 200 characters: ${sql.substring(0, 200)}${sql.length > 200 ? '...' : ''}`
      );
    }
    throw new Error(
      `SQL parsing error: ${String(error)}\n` +
        `Dialect: ${options.dialect}\n` +
        `SQL length: ${sql.length} characters`
    );
  }
}

/**
 * Core normalized tables -> Schema IR converter
 *
 * The parser adapter handles dialect-specific AST details; this class applies
 * parser options, custom type resolvers and builds the public IR.
 */
export class SQLParser {
  options: SQLParserOptions & {
    strictMode: boolean;
    ignoreComments: boolean;
    parseForeignKeys: boolean;
    parseIndexes: boolean;
    tinyint1AsBool: boolean;
    typeResolvers: TypeResolver[];
  };
  private allResolvers: TypeResolver[];
  private adapter: DialectParserAdapter;

  constructor(
    options: SQLParserOptions = { dialect: 'mysql' },
    adapter: DialectParserAdapter = nodeSqlParserAdapter
  ) {
    this.options = {
      strictMode: false,
      ignoreComments: false,
      parseForeignKeys: true,
      parseIndexes: true,
      tinyint1AsBool: true,
      typeResolvers: [],
      ...options,
    };
    this.adapter = adapter;
    this.allResolvers = [
      ...this.options.typeResolvers,
      this.defaultTypeResolver,
    ];
  }

  /**
   * Parse raw parser AST into DatabaseSchema (kept for backwards compatibility)
   */
  public parseDatabase(
    ast: unknown[],
    dbName: string = this.options.dbName || 'db'
  ): DatabaseSchema {
    return this.parseTables(this.adapter.normalize(ast), dbName);
  }

  /**
   * Convert normalized tables produced by a parser adapter into DatabaseSchema
   */
  public parseTables(
    tables: ParsedTable[],
    dbName: string = this.options.dbName || 'db'
  ): DatabaseSchema {
    const db: DatabaseSchema = {
      name: dbName,
      dialect: this.options.dialect,
      tables: [],
    };

    for (const table of tables) {
      db.tables.push(this.toTableSchema(table));
    }

    db.tablesMap = Object.fromEntries(
      db.tables.filter((t) => t.name).map((t) => [t.name, t])
    );

    return db;
  }

  private toTableSchema(parsed: ParsedTable): TableSchema {
    try {
      const table: TableSchema = {
        name: parsed.name,
        comment: this.options.ignoreComments ? undefined : parsed.comment,
        columns: parsed.columns.map((column) => this.toColumnSchema(column)),
        primaryKeys: [...parsed.primaryKeys],
        indexes: [],
      };

      if (parsed.autoIncrement) {
        table.autoIncrement = true;
      }

      if (this.options.parseIndexes) {
        const columnByName = new Map(
          table.columns.map((column) => [column.name, column])
        );
        for (const index of parsed.indexes) {
          const tableIndex: TableIndex = {
            name: index.name,
            columns: index.columns,
            unique: index.unique,
            type: index.type,
          };
          table.indexes!.push(tableIndex);

          // Only a single-column unique constraint marks the column itself unique
          if (index.fromConstraint && index.columns.length === 1) {
            const col = columnByName.get(index.columns[0]);
            if (col) {
              col.unique = true;
            }
          }
        }
      }

      if (this.options.parseForeignKeys && parsed.foreignKeys.length > 0) {
        table.foreignKeys = parsed.foreignKeys.map((fk) => ({
          name: fk.name,
          columns: fk.columns,
          referencedTable: fk.referencedTable,
          referencedColumns: fk.referencedColumns,
          onDelete: fk.onDelete,
          onUpdate: fk.onUpdate,
        }));
      }

      return table;
    } catch (error) {
      throw new Error(
        `Error parsing table ${parsed.name}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  private toColumnSchema(column: ParsedColumn): ColumnSchema {
    return {
      name: column.name,
      type: this.mapSQLType(column.definition),
      nullable: column.nullable,
      primaryKey: column.primaryKey,
      unique: column.unique,
      default: column.default,
      defaultExpression: column.defaultExpression,
      comment: this.options.ignoreComments ? undefined : column.comment,
      unsigned: column.unsigned,
      generated: column.generated,
      autoIncrement: column.autoIncrement,
    };
  }

  /**
   * Default type resolver
   * Provides basic SQL type to SQLType mapping logic
   */
  private defaultTypeResolver: TypeResolver = {
    resolve: (def: ColumnDefinition['definition']): SQLType | null => {
      if (!def || !def.dataType) {
        const textType: TextType = { kind: 'text' };
        return textType;
      }

      const dt = def.dataType.toLowerCase();

      if (def.array?.dimension || dt.endsWith('[]')) {
        const baseDataType = dt.endsWith('[]')
          ? def.dataType.replace(/\[\]$/, '')
          : def.dataType;
        const elementDef: ColumnDefinition['definition'] = {
          dataType: baseDataType,
          length: def.length,
          scale: def.scale,
          unsigned: def.unsigned,
          generated: def.generated,
          expr: def.expr,
        };
        const element = this.defaultTypeResolver.resolve(elementDef);
        if (!element) {
          return null;
        }
        const dimensions = Math.max(1, def.array?.dimension ?? 1);
        let arrayType: SQLType = element;
        for (let i = 0; i < dimensions; i++) {
          arrayType = { kind: 'array', element: arrayType };
        }
        return arrayType;
      }

      switch (dt) {
        case 'int':
        case 'integer':
        case 'smallint':
        case 'mediumint':
        case 'year':
        case 'serial':
        case 'smallserial':
          const intType: IntType = {
            kind: 'int',
            length: Array.isArray(def.length) ? def.length[0] : def.length,
          };
          return intType;

        case 'bigint':
        case 'bigserial':
          const bigIntType: BigIntType = {
            kind: 'bigint',
            length: Array.isArray(def.length) ? def.length[0] : def.length,
          };
          return bigIntType;

        case 'float':
        case 'double':
        case 'double precision':
          const floatType: FloatType = {
            kind: 'float',
            precision: Array.isArray(def.length) ? def.length[0] : def.length,
            scale:
              Array.isArray(def.length) && def.length[1]
                ? def.length[1]
                : def.scale,
          };
          return floatType;

        case 'decimal':
        case 'numeric':
        case 'money':
          const decimalType: DecimalType = {
            kind: 'decimal',
            precision: Array.isArray(def.length) ? def.length[0] : def.length,
            scale:
              Array.isArray(def.length) && def.length[1]
                ? def.length[1]
                : def.scale,
          };
          return decimalType;

        case 'char':
        case 'nchar':
        case 'character':
          const charType: CharType = {
            kind: 'char',
            length: Array.isArray(def.length) ? def.length[0] : def.length,
          };
          return charType;

        case 'varchar':
        case 'nvarchar':
        case 'character varying':
          const varcharType: VarcharType = {
            kind: 'varchar',
            length: Array.isArray(def.length) ? def.length[0] : def.length,
          };
          return varcharType;

        case 'text':
        case 'longtext':
        case 'tinytext':
        case 'mediumtext':
        case 'ntext':
        case 'blob':
        case 'tinyblob':
        case 'mediumblob':
        case 'longblob':
        case 'bytea':
        case 'binary':
        case 'varbinary':
        case 'time':
        case 'interval':
        case 'set':
        case 'xml':
          const textType: TextType = { kind: 'text' };
          return textType;

        case 'boolean':
        case 'bool':
          const booleanType: BooleanType = { kind: 'boolean' };
          return booleanType;

        case 'bit':
          if (
            !def.length ||
            (Array.isArray(def.length) ? def.length[0] === 1 : def.length === 1)
          ) {
            const booleanType: BooleanType = { kind: 'boolean' };
            return booleanType;
          }
          const bitIntType: IntType = { kind: 'int' };
          return bitIntType;

        case 'tinyint':
          // Only treat as boolean when length is 1
          if (
            this.options.tinyint1AsBool &&
            def.length &&
            (Array.isArray(def.length) ? def.length[0] === 1 : def.length === 1)
          ) {
            const booleanType: BooleanType = { kind: 'boolean' };
            return booleanType;
          }
          const tinyIntType: IntType = { kind: 'int' };
          return tinyIntType;

        case 'date':
          const dateType: DateType = { kind: 'date' };
          return dateType;

        case 'datetime':
        case 'timestamp':
        case 'timestamptz':
        case 'datetime2':
        case 'smalldatetime':
          const dateTimeType: DateTimeType = { kind: 'datetime' };
          return dateTimeType;

        case 'json':
        case 'jsonb':
          const jsonType: JsonType = { kind: 'json' };
          return jsonType;

        case 'uuid':
        case 'uniqueidentifier':
          const uuidType: UuidType = { kind: 'uuid' };
          return uuidType;

        case 'enum':
          if (def.expr && def.expr.value) {
            const values = def.expr.value.map(
              (v: { value?: string; raw?: unknown }) => {
                let value: string;
                if (typeof v.value === 'string') {
                  value = v.value;
                } else if (v.raw !== undefined) {
                  value = String(v.raw);
                } else {
                  value = String(v);
                }
                // Remove possible outer quotes and decode SQL escapes
                return unescapeSQLString(value.replace(/^['"]|['"]$/g, ''));
              }
            );
            const enumType: EnumType = {
              kind: 'enum',
              values,
            };
            return enumType;
          }
          const emptyEnumType: EnumType = {
            kind: 'enum',
            values: [],
          };
          return emptyEnumType;

        /**
         * Unrecognized types fall back to text by default to avoid parse failure
         * In strict mode, unrecognized types throw an error
         */
        default:
          if (this.options.strictMode) {
            throw new Error(`Unsupported SQL type: ${dt}`);
          }
          const defaultTextType: TextType = { kind: 'text' };
          return defaultTextType;
      }
    },
  };

  /**
   * SQL type definition -> SQLType (cross-dialect abstraction)
   */
  private mapSQLType(def: ColumnTypeDefinition): SQLType {
    // Try custom resolvers first, then the default resolver
    for (const resolver of this.allResolvers) {
      const result = resolver.resolve(def);
      if (result) {
        return result;
      }
    }

    // If all resolvers return null, default to text type
    const textType: TextType = { kind: 'text' };
    return textType;
  }
}
