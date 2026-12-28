/**
 * Compatibility AST types exported from the public parser module.
 * These mirror the shapes consumed by custom TypeResolvers.
 */
export interface CreateTableAST {
  type: 'create';
  keyword: 'table';
  table: Array<{
    table: string;
    db?: string;
  }>;
  create_definitions?: Array<
    ColumnDefinition | ConstraintDefinition | IndexDefinition
  >;
  table_options?: Array<{
    keyword: string;
    value: string;
  }>;
}

export interface ColumnDefinition {
  resource: 'column';
  column: {
    column: string;
  };
  definition: {
    dataType: string;
    length?: number | number[];
    scale?: number;
    unsigned?: boolean;
    generated?: boolean;
    array?: {
      dimension?: number;
      length?: Array<number | null>;
    };
    expr?: {
      value: Array<{
        value?: string;
        raw?: string;
      }>;
    };
  };
  nullable?: {
    type: string;
  };
  primary_key?: boolean;
  unique?: boolean;
  auto_increment?: string | boolean;
  default_val?: {
    value: unknown;
  };
  comment?: {
    value: {
      value: string;
    };
  };
}

export interface ConstraintDefinition {
  resource: 'constraint';
  constraint_type: string;
  definition?: Array<{
    column: string;
  }>;
  index?: string;
  reference?: {
    table?: Array<{
      table: string;
    }>;
    definition?: Array<{
      column: string;
    }>;
  };
  reference_definition?: {
    table?: Array<{
      table: string;
    }>;
    definition?: Array<{
      column: string;
    }>;
  };
  table?: Array<{
    table: string;
  }>;
  on_delete?: string;
  on_update?: string;
}

export interface IndexDefinition {
  resource: 'index';
  index: string;
  definition?: Array<{
    column: string;
  }>;
  unique?: boolean;
  index_type?: string;
}

/**
 * Normalized column definition consumed by SQLParser and TypeResolvers
 */
export interface ColumnTypeDefinition {
  dataType: string;
  length?: number | number[];
  scale?: number;
  unsigned?: boolean;
  generated?: boolean;
  array?: {
    dimension?: number;
    length?: Array<number | null>;
  };
  expr?: {
    value: Array<{
      value?: string;
      raw?: string;
    }>;
  };
}

/**
 * Normalized table/column/index structures produced by a parser adapter
 */
export interface ParsedColumn {
  name: string;
  definition: ColumnTypeDefinition;
  nullable: boolean;
  primaryKey: boolean;
  unique: boolean;
  default?: string | null;
  defaultExpression?: boolean;
  comment?: string;
  unsigned: boolean;
  generated: boolean;
  autoIncrement: boolean;
}

export interface ParsedForeignKey {
  name?: string;
  columns: string[];
  referencedTable: string;
  referencedColumns: string[];
  onDelete?: string;
  onUpdate?: string;
}

export interface ParsedIndex {
  name: string;
  columns: string[];
  unique: boolean;
  type?: string;
  /** True when the index came from a table-level UNIQUE constraint */
  fromConstraint?: boolean;
}

export interface ParsedTable {
  name: string;
  comment?: string;
  columns: ParsedColumn[];
  primaryKeys: string[];
  foreignKeys: ParsedForeignKey[];
  indexes: ParsedIndex[];
  autoIncrement?: boolean;
}

/**
 * Pluggable parser adapter interface.
 * Swapping SQL parsers only requires providing a new implementation.
 */
export interface DialectParserAdapter {
  parse(sql: string, dialect: string): ParsedTable[];
  normalize(ast: unknown): ParsedTable[];
}
