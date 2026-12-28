import type { SQLType } from './sql-type';

/**
 * Abstract representation of a database (Database AST / IR)
 * Use cases:
 * - Parse DDL into structured representation
 * - Generate DDL from structure
 * - Schema diff / migration tools
 * - Visualize database structure
 */
export interface DatabaseSchema {
  /** Database name */
  name: string;

  /** Database dialect (determines type mapping, DDL generation strategy), values: mysql | postgres | sqlite | sqlserver */
  dialect: string;

  /** Default charset (commonly used by MySQL) */
  charset?: string;

  /** Default collation (commonly used by MySQL) */
  collation?: string;

  /** Database comment */
  comment?: string;

  /** Table collection (core) */
  tables: TableSchema[];

  /**
   * Metadata (not involved in DDL generation, but useful for tools)
   * e.g., source, version, parse time, engine, etc.
   */
  metadata?: {
    createdAt?: string;
    updatedAt?: string;
    version?: string;
    engine?: string;
    [key: string]: unknown;
  };

  /**
   * Runtime fast index (non-persistent field)
   * name -> TableSchema
   */
  tablesMap?: Record<string, TableSchema>;
}

/**
 * Abstract representation of a table structure
 */
export interface TableSchema {
  /** Table name */
  name: string;

  /** Table comment */
  comment?: string;

  /** Schema name (commonly used by PostgreSQL / SQL Server) */
  schema?: string;

  /** Primary key column names */
  primaryKeys?: string[];

  /** Whether auto-increment primary key exists (affects DDL generation strategy) */
  autoIncrement?: boolean;

  /** Column definitions (core) */
  columns: ColumnSchema[];

  /** Foreign key definitions */
  foreignKeys?: TableForeignKey[];

  /** Index definitions */
  indexes?: TableIndex[];
}

/**
 * Table foreign key definition
 */
export interface TableForeignKey {
  /** Foreign key name */
  name?: string;

  /** Foreign key columns */
  columns: string[];

  /** Referenced table name */
  referencedTable: string;

  /** Referenced column names */
  referencedColumns: string[];

  /** Cascade delete strategy */
  onDelete?: string;

  /** Cascade update strategy */
  onUpdate?: string;
}

/**
 * Abstract representation of a column
 */
export interface ColumnSchema {
  /** Column name */
  name: string;

  /** Abstract SQL type (cross-dialect type system) */
  type: SQLType;

  /** Whether NULL is allowed */
  nullable: boolean;

  /** Whether this is a primary key column (redundant field for quick check) */
  primaryKey: boolean;

  /** Whether unique */
  unique: boolean;

  /** Default value expression (preserved as SQL string) */
  default?: string | null;

  /** Whether default is a SQL expression rather than a literal value */
  defaultExpression?: boolean;

  /** Column comment */
  comment?: string;

  /** Whether unsigned (MySQL specific) */
  unsigned?: boolean;

  /** Whether this is a generated column */
  generated?: boolean;

  /** Whether this column is AUTO_INCREMENT */
  autoIncrement?: boolean;
}

/**
 * Table index definition
 */
export interface TableIndex {
  /** Index name */
  name: string;

  /** Index column order (order is important) */
  columns: string[];

  /** Whether unique index */
  unique?: boolean;

  /** Index type: BTREE / HASH / FULLTEXT / GIN, etc. */
  type?: string;
}
