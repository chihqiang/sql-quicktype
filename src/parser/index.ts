export { parseSQL, SQLParser } from './sql-parser';
export type { SQLParserOptions, TypeResolver } from './sql-parser';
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
