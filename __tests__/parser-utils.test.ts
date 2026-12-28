import {
  normalizeComment,
  normalizeSQL,
  unescapeSQLString,
} from '../src/parser/utils';
import { nodeSqlParserAdapter } from '../src/parser/node-sql-parser';

describe('Parser utilities', () => {
  describe('normalizeSQL', () => {
    it('should preserve content inside quotes and comments', () => {
      const sql = [
        'CREATE TABLE t (',
        "  a VARCHAR(50) DEFAULT 'x;;y',",
        "  b VARCHAR(50) DEFAULT 'it''s',",
        '  c VARCHAR(50) DEFAULT "a;;b",',
        '  d VARCHAR(50) DEFAULT `a;;b`',
        '); /* block ;; comment */ -- line ;; comment',
        '# hash ;; comment',
        'CREATE TABLE u (id INT PRIMARY KEY);;',
      ].join('\n');

      const normalized = normalizeSQL(sql);

      expect(normalized).toContain("DEFAULT 'x;;y'");
      expect(normalized).toContain("DEFAULT 'it''s'");
      expect(normalized).toContain('DEFAULT "a;;b"');
      expect(normalized).toContain('DEFAULT `a;;b`');
      expect(normalized).toContain('/* block ;; comment */');
      expect(normalized).toContain('-- line ;; comment');
      expect(normalized).toContain('# hash ;; comment');
      expect(normalized.endsWith('CREATE TABLE u (id INT PRIMARY KEY);')).toBe(
        true
      );
    });

    it('should preserve escaped quotes and bracket identifiers', () => {
      const sql = "CREATE TABLE [a;;b] ([c]]d] VARCHAR(20) DEFAULT 'it\\'s');;";
      const normalized = normalizeSQL(sql);

      expect(normalized).toContain('[a;;b]');
      expect(normalized).toContain('[c]]d]');
      expect(normalized).toContain("'it\\'s'");
      expect(normalized.endsWith(';')).toBe(true);
    });

    it('should keep single semicolons and trim outer whitespace', () => {
      const sql = '  CREATE TABLE t (id INT);\n\n';
      expect(normalizeSQL(sql)).toBe('CREATE TABLE t (id INT);');
    });
  });

  describe('unescapeSQLString', () => {
    it('should decode SQL quote and backslash escapes', () => {
      expect(unescapeSQLString("it''s")).toBe("it's");
      expect(unescapeSQLString("it\\'s")).toBe("it's");
      expect(unescapeSQLString('say \\"hi\\"')).toBe('say "hi"');
      expect(unescapeSQLString('a\\\\b')).toBe('a\\b');
      expect(unescapeSQLString('line\\nbreak')).toBe('line\\nbreak');
      expect(unescapeSQLString('plain')).toBe('plain');
    });
  });

  describe('normalizeComment', () => {
    it('should handle quoted, unquoted, escaped and undefined comments', () => {
      expect(normalizeComment(undefined)).toBeUndefined();
      expect(normalizeComment('plain comment')).toBe('plain comment');
      expect(normalizeComment("'single quoted'")).toBe('single quoted');
      expect(normalizeComment('"double quoted"')).toBe('double quoted');
      expect(normalizeComment("'it''s fine'")).toBe("it's fine");
      expect(normalizeComment("'unterminated")).toBe("'unterminated");
    });
  });
});

describe('NodeSqlParserAdapter normalization', () => {
  it('should ignore non CREATE TABLE nodes and accept single AST nodes', () => {
    expect(nodeSqlParserAdapter.normalize({ type: 'select' })).toEqual([]);
    expect(nodeSqlParserAdapter.normalize(null)).toEqual([]);

    const tables = nodeSqlParserAdapter.normalize({
      type: 'create',
      keyword: 'table',
      table: [{ table: 'single' }],
      create_definitions: [
        {
          resource: 'column',
          column: { column: 'id' },
          definition: { dataType: 'INT' },
        },
      ],
    });
    expect(tables).toHaveLength(1);
    expect(tables[0].name).toBe('single');
  });

  it('should support alternate column identifier shapes', () => {
    const tables = nodeSqlParserAdapter.normalize({
      type: 'create',
      keyword: 'table',
      table: [{ table: 'shapes' }],
      create_definitions: [
        {
          resource: 'column',
          column: { column: { value: 'by_value' } },
          definition: { dataType: 'INT' },
        },
        {
          resource: 'column',
          column: { column: { column: 'by_column' } },
          definition: { dataType: 'INT' },
        },
      ],
    });
    expect(tables[0].columns.map((c) => c.name)).toEqual([
      'by_value',
      'by_column',
    ]);
  });

  it('should reject malformed table and column definitions', () => {
    expect(() =>
      nodeSqlParserAdapter.normalize({
        type: 'create',
        keyword: 'table',
        table: [{}],
      })
    ).toThrow('Table name is required');

    expect(() =>
      nodeSqlParserAdapter.normalize({
        type: 'create',
        keyword: 'table',
        table: [{ table: 't' }],
        create_definitions: [
          {
            resource: 'column',
            column: { column: {} },
            definition: { dataType: 'INT' },
          },
        ],
      })
    ).toThrow('Column name is required');

    expect(() =>
      nodeSqlParserAdapter.normalize({
        type: 'create',
        keyword: 'table',
        table: [{ table: 't' }],
        create_definitions: [{ resource: 'column', column: { column: 'id' } }],
      })
    ).toThrow('Column id missing definition');
  });

  it('should serialize various default AST shapes', () => {
    const tables = nodeSqlParserAdapter.normalize({
      type: 'create',
      keyword: 'table',
      table: [{ table: 'defaults' }],
      create_definitions: [
        {
          resource: 'column',
          column: { column: 's' },
          definition: { dataType: 'VARCHAR' },
          default_val: {
            value: { type: 'single_quote_string', value: "it''s" },
          },
        },
        {
          resource: 'column',
          column: { column: 'n' },
          definition: { dataType: 'INT' },
          default_val: { value: { type: 'number', value: 5 } },
        },
        {
          resource: 'column',
          column: { column: 'b' },
          definition: { dataType: 'BOOLEAN' },
          default_val: { value: { type: 'bool', value: true } },
        },
        {
          resource: 'column',
          column: { column: 'nul' },
          definition: { dataType: 'INT' },
          default_val: { value: { type: 'null', value: null } },
        },
        {
          resource: 'column',
          column: { column: 'fn' },
          definition: { dataType: 'DATETIME' },
          default_val: {
            value: {
              type: 'function',
              name: { name: [{ type: 'default', value: 'COALESCE' }] },
              args: {
                value: [
                  { type: 'number', value: 1 },
                  { type: 'null', value: null },
                ],
              },
            },
          },
        },
        {
          resource: 'column',
          column: { column: 'expr' },
          definition: { dataType: 'INT' },
          default_val: {
            value: {
              type: 'binary_expr',
              operator: '+',
              left: { type: 'number', value: 1 },
              right: { type: 'number', value: 2 },
              parentheses: false,
            },
          },
        },
        {
          resource: 'column',
          column: { column: 'unknown' },
          definition: { dataType: 'INT' },
          default_val: { value: { type: 'custom_node', value: 'xyz' } },
        },
        {
          resource: 'column',
          column: { column: 'empty' },
          definition: { dataType: '' },
        },
      ],
    });

    const columns = tables[0].columns;
    expect(columns[0].default).toBe("it's");
    expect(columns[0].defaultExpression).toBe(false);
    expect(columns[1].default).toBe('5');
    expect(columns[2].default).toBe('true');
    expect(columns[3].default).toBeNull();
    expect(columns[4].default).toBe('COALESCE(1)');
    expect(columns[4].defaultExpression).toBe(true);
    expect(columns[5].default).toBe('1 + 2');
    expect(columns[5].defaultExpression).toBe(true);
    expect(columns[6].default).toBe('xyz');
    expect(columns[7].definition.dataType).toBe('');
  });
});
