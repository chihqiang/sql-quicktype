/**
 * SQL type union
 */
export type SQLType =
  | IntType
  | BigIntType
  | FloatType
  | DecimalType
  | CharType
  | VarcharType
  | TextType
  | BooleanType
  | DateType
  | DateTimeType
  | JsonType
  | EnumType
  | UuidType
  | ArrayType;

/**
 * Cross-dialect SQL type abstraction layer
 * This is the most critical layer of the IR: type system mapping
 */

/**
 * Integer type
 */
export interface IntType {
  kind: 'int';
  /** Display width (e.g., INT(10)) */
  length?: number;
}

/**
 * Big integer type
 */
export interface BigIntType {
  kind: 'bigint';
  /** Display width (e.g., BIGINT(20)) */
  length?: number;
}

/**
 * Float type
 */
export interface FloatType {
  kind: 'float';
  /** Precision (e.g., 10 in FLOAT(10,2)) */
  precision?: number;
  /** Scale (e.g., 2 in FLOAT(10,2)) */
  scale?: number;
}

/**
 * Decimal type
 */
export interface DecimalType {
  kind: 'decimal';
  precision?: number;
  scale?: number;
}

/**
 * Fixed-length string type
 */
export interface CharType {
  kind: 'char';
  length?: number;
}

/**
 * Variable-length string type
 */
export interface VarcharType {
  kind: 'varchar';
  length?: number;
}

/**
 * Text type
 */
export interface TextType {
  kind: 'text';
}

/**
 * Boolean type
 */
export interface BooleanType {
  kind: 'boolean';
}

/**
 * Date type
 */
export interface DateType {
  kind: 'date';
}

/**
 * Datetime type
 */
export interface DateTimeType {
  kind: 'datetime';
}

/**
 * JSON type
 */
export interface JsonType {
  kind: 'json';
}

/**
 * Enum type
 */
export interface EnumType {
  kind: 'enum';
  values: string[];
}

/**
 * UUID type (PostgreSQL UUID, SQL Server UNIQUEIDENTIFIER)
 */
export interface UuidType {
  kind: 'uuid';
}

/**
 * Array type (e.g. PostgreSQL INT[])
 */
export interface ArrayType {
  kind: 'array';
  element: SQLType;
}
