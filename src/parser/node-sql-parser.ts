import mysqlParser from 'node-sql-parser/build/mysql.js';
import postgresqlParser from 'node-sql-parser/build/postgresql.js';
import sqliteParser from 'node-sql-parser/build/sqlite.js';
import transactsqlParser from 'node-sql-parser/build/transactsql.js';
import type {
  ColumnDefinition,
  ColumnTypeDefinition,
  ConstraintDefinition,
  CreateTableAST,
  DialectParserAdapter,
  IndexDefinition,
  ParsedColumn,
  ParsedForeignKey,
  ParsedIndex,
  ParsedTable,
} from './types';
import { normalizeComment, normalizeSQL, unescapeSQLString } from './utils';

interface SqlParserInstance {
  astify(sql: string, options?: { database?: string }): unknown;
}

type SqlParserConstructor = new () => SqlParserInstance;

const parserCache = new Map<string, SqlParserInstance>();

function getParserInstance(dialect: string): SqlParserInstance | undefined {
  const key = normalizeDialect(dialect).toLowerCase();
  const cached = parserCache.get(key);
  if (cached) {
    return cached;
  }

  let ParserClass: SqlParserConstructor | undefined;
  switch (key) {
    case 'mysql':
      ParserClass = (mysqlParser as unknown as { Parser: SqlParserConstructor })
        .Parser;
      break;
    case 'postgresql':
      ParserClass = (
        postgresqlParser as unknown as { Parser: SqlParserConstructor }
      ).Parser;
      break;
    case 'sqlite':
      ParserClass = (
        sqliteParser as unknown as { Parser: SqlParserConstructor }
      ).Parser;
      break;
    case 'transactsql':
      ParserClass = (
        transactsqlParser as unknown as { Parser: SqlParserConstructor }
      ).Parser;
      break;
  }

  if (!ParserClass) {
    return undefined;
  }

  const instance = new ParserClass();
  parserCache.set(key, instance);
  return instance;
}

/**
 * Extract a column name from the different AST shapes returned by node-sql-parser
 * (PostgreSQL wraps the identifier in an expression object)
 */
function extractColumnName(raw: unknown): string | undefined {
  if (typeof raw === 'string') {
    return raw;
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as {
      expr?: { value?: unknown };
      value?: unknown;
      column?: unknown;
    };
    if (
      obj.expr &&
      typeof obj.expr === 'object' &&
      typeof obj.expr.value === 'string'
    ) {
      return obj.expr.value;
    }
    if (typeof obj.value === 'string') {
      return obj.value;
    }
    if (typeof obj.column === 'string') {
      return obj.column;
    }
  }
  return undefined;
}

/**
 * Map user-facing dialect names to the identifiers expected by node-sql-parser
 */
function normalizeDialect(dialect: string): string {
  switch (dialect.toLowerCase()) {
    case 'postgres':
    case 'postgresql':
      return 'postgresql';
    case 'sqlserver':
    case 'mssql':
    case 'transactsql':
      return 'transactsql';
    default:
      return dialect;
  }
}

function isCreateTable(node: unknown): node is CreateTableAST {
  if (!node || typeof node !== 'object') return false;
  const n = node as Record<string, unknown>;
  return n.type === 'create' && n.keyword === 'table';
}

function parseDefaultValue(def: { value: unknown }): string | null {
  return serializeDefaultNode(def.value);
}

function isDefaultExpressionNode(node: unknown): boolean {
  if (!node || typeof node !== 'object') {
    return false;
  }
  const type = (node as Record<string, unknown>).type;
  if (typeof type !== 'string') {
    return false;
  }
  return ![
    'null',
    'single_quote_string',
    'double_quote_string',
    'string',
    'number',
    'bool',
  ].includes(type);
}

function serializeDefaultNode(node: unknown): string | null {
  if (node === null || node === undefined) {
    return null;
  }
  if (typeof node !== 'object') {
    return String(node);
  }

  const val = node as Record<string, unknown>;
  switch (val.type) {
    case 'null':
      return null;
    case 'single_quote_string':
    case 'double_quote_string':
    case 'string':
      return unescapeSQLString(String(val.value ?? ''));
    case 'number':
    case 'bool':
      return String(val.value);
    case 'function': {
      const name = val.name as Record<string, unknown> | undefined;
      const firstName = name?.name as
        Array<Record<string, unknown>> | undefined;
      const functionName = firstName?.[0]?.value;
      if (typeof functionName !== 'string') {
        return String(val);
      }
      const args = val.args as { value?: unknown[] } | undefined;
      if (!args || !Array.isArray(args.value)) {
        return functionName;
      }
      const serializedArgs = args.value
        .map((arg) => serializeDefaultNode(arg))
        .filter((arg): arg is string => arg !== null);
      return `${functionName}(${serializedArgs.join(', ')})`;
    }
    case 'binary_expr': {
      const left = serializeDefaultNode(val.left) ?? '';
      const right = serializeDefaultNode(val.right) ?? '';
      const expression =
        `${left} ${String(val.operator ?? '')} ${right}`.trim();
      return val.parentheses ? `(${expression})` : expression;
    }
    default:
      if (
        typeof val.value === 'string' ||
        typeof val.value === 'number' ||
        typeof val.value === 'boolean'
      ) {
        return unescapeSQLString(String(val.value));
      }
      return String(val);
  }
}

function parseColumnNode(def: ColumnDefinition): ParsedColumn {
  const columnName = extractColumnName(def.column?.column);

  if (!columnName) {
    throw new Error('Column name is required in column definition');
  }

  if (!def.definition) {
    throw new Error(`Column ${columnName} missing definition`);
  }

  const primaryKey = !!def.primary_key;
  const dataType = def.definition.dataType?.toLowerCase();
  const autoIncrement =
    !!def.auto_increment ||
    dataType === 'serial' ||
    dataType === 'bigserial' ||
    dataType === 'smallserial';

  const definition: ColumnTypeDefinition = {
    dataType: def.definition.dataType,
    length: def.definition.length,
    scale: def.definition.scale,
    unsigned: def.definition.unsigned,
    generated: def.definition.generated,
    array: def.definition.array,
    expr: def.definition.expr,
  };

  return {
    name: columnName,
    definition,
    nullable:
      !primaryKey && !(def.nullable && def.nullable.type === 'not null'),
    primaryKey,
    unique: !!def.unique,
    default: def.default_val ? parseDefaultValue(def.default_val) : undefined,
    defaultExpression: def.default_val
      ? isDefaultExpressionNode(def.default_val.value)
      : undefined,
    comment: normalizeComment(def.comment?.value?.value),
    unsigned: !!def.definition.unsigned,
    generated: !!def.definition.generated,
    autoIncrement,
  };
}

function parseTableConstraintNode(
  def: ConstraintDefinition,
  table: ParsedTable
) {
  const type = def.constraint_type?.toUpperCase();
  const columns =
    def.definition
      ?.map((c: { column: unknown }) => extractColumnName(c.column))
      .filter((name): name is string => !!name) || [];

  if (type === 'PRIMARY KEY') {
    table.primaryKeys.push(...columns);

    columns.forEach((name: string) => {
      const col = table.columns.find((c) => c.name === name);
      if (col) {
        col.primaryKey = true;
        col.nullable = false;
      }
    });
    return;
  }

  if (type === 'UNIQUE' || type === 'UNIQUE KEY') {
    const index: ParsedIndex = {
      name: def.index || `unique_${columns.join('_')}`,
      columns,
      unique: true,
      fromConstraint: true,
    };
    table.indexes.push(index);
  }

  if (type === 'FOREIGN KEY') {
    let referencedTable: string | undefined;
    let referencedColumns: string[] = [];

    const reference =
      ('reference_definition' in def && def.reference_definition) ||
      ('reference' in def && def.reference) ||
      undefined;

    if (reference) {
      referencedTable = reference.table?.[0]?.table;
      referencedColumns =
        reference.definition
          ?.map((c: { column: unknown }) => extractColumnName(c.column))
          .filter((name): name is string => !!name) || [];
    } else if ('table' in def && def.table) {
      referencedTable = def.table?.[0]?.table;
      referencedColumns = columns;
    }

    if (referencedTable && referencedColumns.length > 0) {
      const foreignKey: ParsedForeignKey = {
        name: def.index,
        columns,
        referencedTable,
        referencedColumns,
        onDelete: def.on_delete,
        onUpdate: def.on_update,
      };
      table.foreignKeys.push(foreignKey);
    }
  }
}

function parseIndexNode(def: IndexDefinition, table: ParsedTable) {
  const columns =
    def.definition
      ?.map((c: { column: unknown }) => extractColumnName(c.column))
      .filter((name): name is string => !!name) || [];
  table.indexes.push({
    name: def.index || `idx_${columns.join('_') || 'index'}`,
    columns,
    unique: !!def.unique,
    type: def.index_type || undefined,
  });
}

function parseTableNode(node: CreateTableAST): ParsedTable {
  const tableName = node.table?.[0]?.table;

  if (!tableName) {
    throw new Error('Table name is required in CREATE TABLE statement');
  }

  const comment = node.table_options?.find(
    (o: { keyword: string; value: string }) => o.keyword === 'comment'
  )?.value;

  const table: ParsedTable = {
    name: tableName,
    comment: normalizeComment(comment),
    columns: [],
    primaryKeys: [],
    foreignKeys: [],
    indexes: [],
  };

  for (const def of node.create_definitions || []) {
    try {
      switch (def.resource) {
        case 'column': {
          const col = parseColumnNode(def);
          table.columns.push(col);

          if (col.primaryKey) {
            table.primaryKeys.push(col.name);
          }
          if (col.autoIncrement) {
            table.autoIncrement = true;
          }
          break;
        }

        case 'constraint':
          parseTableConstraintNode(def, table);
          break;

        case 'index':
          parseIndexNode(def, table);
          break;
      }
    } catch (error) {
      throw new Error(
        `Error parsing table ${tableName}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return table;
}

function normalizeTablesFromAST(ast: unknown): ParsedTable[] {
  const astArray = Array.isArray(ast) ? ast : [ast];
  const tables: ParsedTable[] = [];

  for (const node of astArray) {
    if (isCreateTable(node)) {
      tables.push(parseTableNode(node));
    }
  }

  return tables;
}

export const nodeSqlParserAdapter: DialectParserAdapter = {
  parse(sql: string, dialect: string): ParsedTable[] {
    const normalDialect = normalizeDialect(dialect);
    const parser = getParserInstance(dialect);
    if (!parser) {
      throw new Error(`${normalDialect} is not supported currently`);
    }

    const processedSql = normalizeSQL(sql);
    const ast = parser.astify(processedSql, {
      database: normalDialect,
    });

    if (!ast) {
      throw new Error('Failed to parse SQL: AST is null or undefined');
    }

    return normalizeTablesFromAST(ast);
  },

  normalize(ast: unknown): ParsedTable[] {
    return normalizeTablesFromAST(ast);
  },
};
