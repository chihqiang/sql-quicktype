import { BaseGenerator, GeneratorFactory } from '../src/generator';
import { parseSQL } from '../src/parser';

describe('Generator', () => {
  const sql = `
    CREATE TABLE users (
      id INT PRIMARY KEY AUTO_INCREMENT COMMENT 'user ID',
      name VARCHAR(255) NOT NULL COMMENT 'user name',
      email VARCHAR(255) UNIQUE NOT NULL COMMENT 'user email',
      age INT COMMENT 'user age',
      is_active BOOLEAN DEFAULT TRUE COMMENT 'is active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT 'created at'
    ) COMMENT 'users table';
  `;

  const dbSchema = parseSQL(sql, { dialect: 'mysql', dbName: 'test_db' });

  describe('GORM Generator', () => {
    it('should generate GORM code', () => {
      const generator = GeneratorFactory.createGenerator('gorm');
      const code = generator.generateDatabase(dbSchema);

      expect(code).toContain('type Users struct');
      expect(code).toContain('gorm:"');
      expect(code).toContain('comment:user ID');
      expect(code).toContain('comment:user name');
    });

    it('should generate GORM code with namespace', () => {
      const generator = GeneratorFactory.createGenerator('gorm', {
        language: 'gorm',
        namespace: 'models',
      });
      const code = generator.generateDatabase(dbSchema);

      expect(code).toContain('package models');
    });

    it('should generate single table', () => {
      const generator = GeneratorFactory.createGenerator('gorm');
      const code = generator.generateTable(dbSchema.tables[0]);

      expect(code).toContain('type Users struct');
      expect(code).toContain('Id int');
      expect(code).toContain('Name string');
    });

    it('should generate a TableName method matching the source table', () => {
      const generator = GeneratorFactory.createGenerator('gorm');
      const code = generator.generateTable(dbSchema.tables[0]);

      expect(code).toContain('func (Users) TableName() string {');
      expect(code).toContain('return "users"');
    });

    it('should include time import when datetime column exists', () => {
      const generator = GeneratorFactory.createGenerator('gorm');
      const code = generator.generateDatabase(dbSchema);
      expect(code).toContain('import "time"');
    });

    it('should handle composite primary keys', () => {
      const pkSql = `
        CREATE TABLE order_items (
          order_id INT,
          product_id INT,
          quantity INT,
          PRIMARY KEY (order_id, product_id)
        );
      `;
      const schema = parseSQL(pkSql, { dialect: 'mysql', dbName: 'test' });
      const generator = GeneratorFactory.createGenerator('gorm');
      const code = generator.generateTable(schema.tables[0]);
      expect(code).toContain('type OrderItems struct');
    });

    it('should handle unsigned columns', () => {
      const unsignedSql = `
        CREATE TABLE test (
          id INT PRIMARY KEY,
          age INT UNSIGNED
        );
      `;
      const schema = parseSQL(unsignedSql, {
        dialect: 'mysql',
        dbName: 'test',
      });
      const generator = GeneratorFactory.createGenerator('gorm');
      const code = generator.generateTable(schema.tables[0]);
      expect(code).toContain('type Test struct');
    });

    it('should quote string and date defaults in tags', () => {
      const defaultSql = `
        CREATE TABLE defaults_test (
          id INT PRIMARY KEY,
          name VARCHAR(20) NOT NULL DEFAULT 'x',
          empty_name VARCHAR(20) NOT NULL DEFAULT '',
          created_on DATE NOT NULL DEFAULT '0000-00-00',
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          amount INT NOT NULL DEFAULT 0
        );
      `;
      const schema = parseSQL(defaultSql, {
        dialect: 'mysql',
        dbName: 'test',
      });
      const generator = GeneratorFactory.createGenerator('gorm');
      const code = generator.generateTable(schema.tables[0]);

      expect(code).toContain("default:'x'");
      expect(code).toContain("default:''");
      expect(code).toContain("default:'0000-00-00'");
      expect(code).toContain('default:CURRENT_TIMESTAMP');
      expect(code).toContain('default:0');
    });

    it('should sanitize multi-line comments and quotes in generated code', () => {
      const commentSql = `
        CREATE TABLE notes (
          id INT PRIMARY KEY,
          body VARCHAR(255) NOT NULL DEFAULT 'x' COMMENT 'line1
line2 "quoted"'
        );
      `;
      const schema = parseSQL(commentSql, { dialect: 'mysql', dbName: 'test' });
      const generator = GeneratorFactory.createGenerator('gorm');
      const code = generator.generateTable(schema.tables[0]);

      expect(code).toContain('comment:line1 line2 \\"quoted\\"');
      expect(code).toContain('// line1 line2 "quoted"');
      expect(code).not.toContain('line1\nline2');
    });

    it('should generate without inline column comments when disabled', () => {
      const generator = GeneratorFactory.createGenerator('gorm', {
        language: 'gorm',
        generateComments: false,
      });
      const code = generator.generateDatabase(dbSchema);
      // Header comments still present, but column-level inline comments removed
      expect(code).not.toContain('// user ID');
      expect(code).not.toContain('// user name');
    });
  });

  describe('TypeScript Generator', () => {
    it('should generate TypeScript code', () => {
      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateDatabase(dbSchema);

      expect(code).toContain('interface Users');
      expect(code).toContain('id: number');
      expect(code).toContain('name: string');
    });

    it('should generate single table', () => {
      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateTable(dbSchema.tables[0]);

      expect(code).toContain('interface Users');
      expect(code).toContain('id: number');
      expect(code).toContain('name: string');
    });

    it('should map all SQL types correctly', () => {
      const typeSql = `
        CREATE TABLE all_types (
          id INT PRIMARY KEY,
          big_id BIGINT,
          salary FLOAT,
          price DECIMAL(10,2),
          name VARCHAR(255),
          bio TEXT,
          active BOOLEAN,
          birthday DATE,
          created_at DATETIME,
          metadata JSON,
          status ENUM('a','b')
        );
      `;
      const schema = parseSQL(typeSql, { dialect: 'mysql', dbName: 'test' });
      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateDatabase(schema);

      expect(code).toContain('number');
      expect(code).toContain('string');
      expect(code).toContain('boolean');
      expect(code).toContain('Date');
      expect(code).toContain('unknown');
    });

    it('should handle nullable columns with optional marker', () => {
      const nullableSql = `
        CREATE TABLE test (
          id INT PRIMARY KEY,
          name VARCHAR(255),
          email VARCHAR(255) NOT NULL
        );
      `;
      const schema = parseSQL(nullableSql, {
        dialect: 'mysql',
        dbName: 'test',
      });
      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateDatabase(schema);
      expect(code).toContain('name?');
    });
  });

  describe('XORM Generator', () => {
    it('should generate XORM code', () => {
      const generator = GeneratorFactory.createGenerator('xorm');
      const code = generator.generateDatabase(dbSchema);

      expect(code).toContain('type Users struct');
      expect(code).toContain('xorm:"');
      expect(code).toContain("comment('user ID')");
    });

    it('should generate XORM code with namespace', () => {
      const generator = GeneratorFactory.createGenerator('xorm', {
        language: 'xorm',
        namespace: 'models',
      });
      const code = generator.generateDatabase(dbSchema);

      expect(code).toContain('package models');
    });

    it('should generate single table', () => {
      const generator = GeneratorFactory.createGenerator('xorm');
      const code = generator.generateTable(dbSchema.tables[0]);

      expect(code).toContain('type Users struct');
      expect(code).toContain('Id int');
      expect(code).toContain('Name string');
    });

    it('should include time import when datetime column exists', () => {
      const generator = GeneratorFactory.createGenerator('xorm');
      const code = generator.generateDatabase(dbSchema);
      expect(code).toContain('import "time"');
    });

    it('should handle composite primary keys', () => {
      const pkSql = `
        CREATE TABLE order_items (
          order_id INT,
          product_id INT,
          PRIMARY KEY (order_id, product_id)
        );
      `;
      const schema = parseSQL(pkSql, { dialect: 'mysql', dbName: 'test' });
      const generator = GeneratorFactory.createGenerator('xorm');
      const code = generator.generateTable(schema.tables[0]);
      expect(code).toContain('type OrderItems struct');
    });
  });

  describe('Go Generator', () => {
    it('should generate Go code', () => {
      const generator = GeneratorFactory.createGenerator('go');
      const code = generator.generateDatabase(dbSchema);

      expect(code).toContain('type Users struct');
      expect(code).toContain('json:"');
    });

    it('should generate Go code with namespace', () => {
      const generator = GeneratorFactory.createGenerator('go', {
        language: 'go',
        namespace: 'models',
      });
      const code = generator.generateDatabase(dbSchema);

      expect(code).toContain('package models');
    });

    it('should generate single table', () => {
      const generator = GeneratorFactory.createGenerator('go');
      const code = generator.generateTable(dbSchema.tables[0]);

      expect(code).toContain('type Users struct');
      expect(code).toContain('Id int');
      expect(code).toContain('Name string');
    });

    it('should include time import when datetime column exists', () => {
      const generator = GeneratorFactory.createGenerator('go');
      const code = generator.generateDatabase(dbSchema);
      expect(code).toContain('import "time"');
    });

    it('should generate db tag alongside json tag', () => {
      const generator = GeneratorFactory.createGenerator('go');
      const code = generator.generateDatabase(dbSchema);
      expect(code).toContain('db:"');
      expect(code).toContain('json:"');
    });
  });

  describe('Generator Factory', () => {
    it('should throw error for unsupported language', () => {
      expect(() => {
        GeneratorFactory.createGenerator('unsupported' as any);
      }).toThrow('Unsupported language: unsupported');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty database schema', () => {
      const emptySchema = {
        name: 'test_db',
        dialect: 'mysql' as const,
        tables: [],
      };

      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateDatabase(emptySchema);

      expect(code).toBeDefined();
    });

    it('should handle table with no columns', () => {
      const tableWithNoColumns = {
        name: 'empty_table',
        comment: 'Empty table',
        columns: [],
        primaryKeys: [],
        foreignKeys: [],
        indexes: [],
      };

      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateTable(tableWithNoColumns);

      expect(code).toBeDefined();
      expect(code).toContain('interface EmptyTable');
    });

    it('should handle tables with backtick-quoted names', () => {
      const specialSql = 'CREATE TABLE `user data` (`full name` VARCHAR(255));';
      const schema = parseSQL(specialSql, { dialect: 'mysql', dbName: 'test' });
      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateDatabase(schema);
      expect(code).toContain('interface UserData');
      expect(code).toContain('fullName?: string');
    });

    it('should normalize camelCase and special-character identifiers', () => {
      const specialSql = `
        CREATE TABLE \`user-profiles\` (
          \`firstName\` VARCHAR(255),
          \`HTTPStatus\` INT,
          \`email-address\` VARCHAR(255)
        );
      `;
      const schema = parseSQL(specialSql, { dialect: 'mysql', dbName: 'test' });

      const tsCode = GeneratorFactory.createGenerator(
        'typescript'
      ).generateTable(schema.tables[0]);
      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        schema.tables[0]
      );

      expect(tsCode).toContain('interface UserProfiles');
      expect(tsCode).toContain('firstName?: string');
      expect(tsCode).toContain('httpStatus?: number');
      expect(tsCode).toContain('emailAddress?: string');

      expect(gormCode).toContain('type UserProfiles struct');
      expect(gormCode).toContain('FirstName string');
      expect(gormCode).toContain('HttpStatus int');
      expect(gormCode).toContain('EmailAddress string');
    });

    it('should distinguish default literals from SQL expressions', () => {
      const sql = `
        CREATE TABLE defaults (
          id INT PRIMARY KEY NOT NULL,
          title VARCHAR(50) NOT NULL DEFAULT 'foo(bar)',
          created_at DATETIME DEFAULT NOW(),
          amount INT DEFAULT (1 + 2)
        );
      `;
      const schema = parseSQL(sql, { dialect: 'mysql', dbName: 'test' });

      expect(schema.tables[0].columns[1].defaultExpression).toBe(false);
      expect(schema.tables[0].columns[2].defaultExpression).toBe(true);
      expect(schema.tables[0].columns[2].default).toBe('NOW()');
      expect(schema.tables[0].columns[3].default).toBe('(1 + 2)');

      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        schema.tables[0]
      );
      expect(gormCode).toContain("default:'foo(bar)'");
      expect(gormCode).toContain('default:NOW()');
      expect(gormCode).toContain('default:(1 + 2)');
    });

    it('should handle tables with foreign keys', () => {
      const fkSql = `
        CREATE TABLE orders (
          id INT PRIMARY KEY,
          user_id INT,
          FOREIGN KEY (user_id) REFERENCES users(id)
        );
      `;
      const schema = parseSQL(fkSql, { dialect: 'mysql', dbName: 'test' });
      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateDatabase(schema);
      expect(code).toContain('interface Orders');
    });

    it('should handle multiple input tables', () => {
      const multiSql = `
        CREATE TABLE a (id INT PRIMARY KEY);
        CREATE TABLE b (id INT PRIMARY KEY);
      `;
      const schema = parseSQL(multiSql, { dialect: 'mysql', dbName: 'test' });
      expect(schema.tables).toHaveLength(2);
      const generator = GeneratorFactory.createGenerator('typescript');
      const code = generator.generateDatabase(schema);
      expect(code).toContain('interface A');
      expect(code).toContain('interface B');
    });
  });

  describe('Enum Type Generation', () => {
    it('should generate correct code for enum types', () => {
      const enumSql = `
        CREATE TABLE posts (
          id INT PRIMARY KEY,
          status ENUM('draft', 'published', 'archived') COMMENT 'Post status'
        );
      `;

      const enumSchema = parseSQL(enumSql, {
        dialect: 'mysql',
        dbName: 'test_db',
      });

      const tsGenerator = GeneratorFactory.createGenerator('typescript');
      const tsCode = tsGenerator.generateDatabase(enumSchema);
      expect(tsCode).toContain("status?: 'draft' | 'published' | 'archived'");

      const gormGenerator = GeneratorFactory.createGenerator('gorm');
      const gormCode = gormGenerator.generateDatabase(enumSchema);
      expect(gormCode).toContain('Status string');
    });
  });

  describe('Type Mappings', () => {
    const typeSql = `
      CREATE TABLE mappings (
        id INT PRIMARY KEY,
        c_bigint BIGINT,
        c_float FLOAT,
        c_decimal DECIMAL(10,2),
        c_varchar VARCHAR(255),
        c_text TEXT,
        c_boolean BOOLEAN,
        c_date DATE,
        c_datetime DATETIME,
        c_json JSON,
        c_enum ENUM('x')
      );
    `;
    const schema = parseSQL(typeSql, { dialect: 'mysql', dbName: 'test' });

    it('should map types correctly for TypeScript', () => {
      const gen = GeneratorFactory.createGenerator('typescript');
      const code = gen.generateDatabase(schema);
      expect(code).toContain('cBigint?: number');
      expect(code).toContain('cVarchar?: string');
      expect(code).toContain('cBoolean?: boolean');
      expect(code).toContain('cDate?: Date');
      expect(code).toContain('cJson?: unknown');
    });

    it('should map types correctly for Go', () => {
      const gen = GeneratorFactory.createGenerator('go');
      const code = gen.generateDatabase(schema);
      expect(code).toContain('CBigint int64');
      expect(code).toContain('CVarchar string');
      expect(code).toContain('CBoolean bool');
      expect(code).toContain('CDate time.Time');
      expect(code).toContain('CJson interface{}');
    });

    it('should map types correctly for GORM', () => {
      const gen = GeneratorFactory.createGenerator('gorm');
      const code = gen.generateDatabase(schema);
      expect(code).toContain('CBigint int64');
      expect(code).toContain('CVarchar string');
      expect(code).toContain('CBoolean bool');
      expect(code).toContain('CDate time.Time');
    });

    it('should map types correctly for XORM', () => {
      const gen = GeneratorFactory.createGenerator('xorm');
      const code = gen.generateDatabase(schema);
      expect(code).toContain('CBigint int64');
      expect(code).toContain('CVarchar string');
      expect(code).toContain('CBoolean bool');
      expect(code).toContain('CDate time.Time');
    });
  });

  describe('Generator metadata and escaping', () => {
    it('should emit autoIncrement tags from AUTO_INCREMENT columns', () => {
      const sql = `
        CREATE TABLE users (
          id INT PRIMARY KEY NOT NULL AUTO_INCREMENT,
          name VARCHAR(20) NOT NULL
        );
      `;
      const schema = parseSQL(sql, { dialect: 'mysql', dbName: 'test' });

      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        schema.tables[0]
      );
      const xormCode = GeneratorFactory.createGenerator('xorm').generateTable(
        schema.tables[0]
      );

      expect(gormCode).toContain('autoIncrement');
      expect(xormCode).toContain('autoincr');
    });

    it('should escape quotes and backslashes in generated strings', () => {
      const sql = `
        CREATE TABLE posts (
          id INT PRIMARY KEY NOT NULL,
          title VARCHAR(50) NOT NULL DEFAULT 'it''s',
          status ENUM('it''s', 'ok')
        );
      `;
      const schema = parseSQL(sql, { dialect: 'mysql', dbName: 'test' });

      const tsCode = GeneratorFactory.createGenerator(
        'typescript'
      ).generateTable(schema.tables[0]);
      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        schema.tables[0]
      );

      expect(tsCode).toContain("status?: 'it\\'s' | 'ok'");
      expect(gormCode).toContain("default:'it''s'");
    });

    it('should sanitize GORM separators and quote XORM comments', () => {
      const sql = `
        CREATE TABLE notes (
          id INT PRIMARY KEY NOT NULL,
          title VARCHAR(50) NOT NULL DEFAULT 'a;b' COMMENT 'x;y it''s'
        );
      `;
      const schema = parseSQL(sql, { dialect: 'mysql', dbName: 'test' });

      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        schema.tables[0]
      );
      const xormCode = GeneratorFactory.createGenerator('xorm').generateTable(
        schema.tables[0]
      );

      expect(gormCode).toContain("default:'a,b'");
      expect(gormCode).toContain("comment:x,y it's");
      expect(xormCode).toContain("comment('x;y it’s')");
    });

    it('should quote non-simple XORM column names', () => {
      const sql = 'CREATE TABLE notes (`full name` VARCHAR(50));';
      const schema = parseSQL(sql, { dialect: 'mysql', dbName: 'test' });

      const xormCode = GeneratorFactory.createGenerator('xorm').generateTable(
        schema.tables[0]
      );
      expect(xormCode).toContain("'full name' varchar(50)");
    });

    it('should deduplicate normalized field and type names', () => {
      const sql = `
        CREATE TABLE \`user-profiles\` (
          user_id INT,
          userId INT,
          UserID INT
        );
        CREATE TABLE \`userProfiles\` (
          id INT
        );
      `;
      const schema = parseSQL(sql, { dialect: 'mysql', dbName: 'test' });

      const tsCode =
        GeneratorFactory.createGenerator('typescript').generateDatabase(schema);
      expect(tsCode).toContain('export interface UserProfiles {');
      expect(tsCode).toContain('export interface UserProfiles2 {');
      expect(tsCode).toContain('userId?: number');
      expect(tsCode).toContain('userId2?: number');
      expect(tsCode).toContain('userId3?: number');

      const gormCode =
        GeneratorFactory.createGenerator('gorm').generateDatabase(schema);
      expect(gormCode).toContain('type UserProfiles struct');
      expect(gormCode).toContain('type UserProfiles2 struct');
      expect(gormCode).toContain('func (UserProfiles) TableName() string');
      expect(gormCode).toContain('return "user-profiles"');
      expect(gormCode).toContain('func (UserProfiles2) TableName() string');
      expect(gormCode).toContain('return "userProfiles"');
    });

    it('should generate tags for char and uuid types', () => {
      const sql = `
        CREATE TABLE entities (
          id INT PRIMARY KEY NOT NULL,
          code CHAR(5),
          uid UUID
        );
      `;
      const schema = parseSQL(sql, { dialect: 'postgres', dbName: 'test' });

      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        schema.tables[0]
      );
      expect(gormCode).toContain('Code string');
      expect(gormCode).toContain('type:char(5)');
      expect(gormCode).toContain('Uid string');
      expect(gormCode).toContain('type:uuid');
    });

    it('should generate TypeScript and Go array types', () => {
      const sql = `
        CREATE TABLE posts (
          id INT PRIMARY KEY NOT NULL,
          tags TEXT[],
          nums INT[]
        );
      `;
      const schema = parseSQL(sql, { dialect: 'postgres', dbName: 'test' });

      const tsCode = GeneratorFactory.createGenerator(
        'typescript'
      ).generateTable(schema.tables[0]);
      expect(tsCode).toContain('tags?: string[]');
      expect(tsCode).toContain('nums?: number[]');

      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        schema.tables[0]
      );
      expect(gormCode).toContain('Tags []string');
      expect(gormCode).toContain('type:text[]');
      expect(gormCode).toContain('Nums []int');
      expect(gormCode).toContain('type:int[]');
    });

    it('should parse complex default expressions', () => {
      const sql = `
        CREATE TABLE defaults (
          id INT PRIMARY KEY NOT NULL,
          a INT DEFAULT 1 + 2 * 3,
          b INT DEFAULT (1 + 2) * 3
        );
      `;
      const schema = parseSQL(sql, { dialect: 'mysql', dbName: 'test' });

      expect(schema.tables[0].columns[1].default).toBe('1 + 2 * 3');
      expect(schema.tables[0].columns[2].default).toBe('(1 + 2) * 3');
    });

    it('should format defaults for manually constructed schemas', () => {
      const table = {
        name: 'events',
        columns: [
          {
            name: 'ts',
            type: { kind: 'datetime' },
            nullable: true,
            primaryKey: false,
            unique: false,
            default: 'CURRENT_TIMESTAMP',
          },
          {
            name: 'now_flag',
            type: { kind: 'datetime' },
            nullable: true,
            primaryKey: false,
            unique: false,
            default: 'now()',
          },
          {
            name: 'computed',
            type: { kind: 'int' },
            nullable: true,
            primaryKey: false,
            unique: false,
            default: '(1)',
          },
          {
            name: 'fn',
            type: { kind: 'varchar' },
            nullable: true,
            primaryKey: false,
            unique: false,
            default: 'foo(bar)',
          },
          {
            name: 'today',
            type: { kind: 'date' },
            nullable: true,
            primaryKey: false,
            unique: false,
            default: 'CURRENT_DATE',
          },
          {
            name: 'label',
            type: { kind: 'varchar' },
            nullable: true,
            primaryKey: false,
            unique: false,
            default: "it's",
          },
          {
            name: 'empty',
            type: { kind: 'text' },
            nullable: true,
            primaryKey: false,
            unique: false,
            default: '',
          },
          {
            name: 'no_default',
            type: { kind: 'int' },
            nullable: true,
            primaryKey: false,
            unique: false,
            default: null,
          },
        ],
        primaryKeys: [],
        indexes: [],
      };

      const code = GeneratorFactory.createGenerator('gorm').generateTable(
        table as any
      );
      expect(code).toContain('default:CURRENT_TIMESTAMP');
      expect(code).toContain('default:now()');
      expect(code).toContain('default:(1)');
      expect(code).toContain('default:foo(bar)');
      expect(code).toContain('default:CURRENT_DATE');
      expect(code).toContain("default:'it''s'");
      expect(code).toContain("default:''");
      expect(code).toContain(
        'NoDefault int `gorm:"column:no_default;type:int" json:"no_default"`'
      );
    });

    it('should fall back for empty and punctuation-only identifiers', () => {
      const table = {
        name: '___',
        columns: [
          {
            name: '---',
            type: { kind: 'int' },
            nullable: true,
            primaryKey: false,
            unique: false,
          },
        ],
        primaryKeys: [],
        indexes: [],
      };

      const tsCode = GeneratorFactory.createGenerator(
        'typescript'
      ).generateTable(table as any);
      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        table as any
      );

      expect(tsCode).toContain('export interface Table');
      expect(tsCode).toContain('field?: number');
      expect(gormCode).toContain('type Table struct');
      expect(gormCode).toContain('Field int');

      const digitSql =
        'CREATE TABLE `123table` (`456col` INT PRIMARY KEY NOT NULL)';
      const digitSchema = parseSQL(digitSql, {
        dialect: 'mysql',
        dbName: 'test',
      });
      const digitTs = GeneratorFactory.createGenerator(
        'typescript'
      ).generateTable(digitSchema.tables[0]);
      expect(digitTs).toContain('export interface _123table');
      expect(digitTs).toContain('_456col: number');
    });

    it('should escape quotes in table and column names', () => {
      const sql = 'CREATE TABLE `user"data` (`col name` VARCHAR(20))';
      const schema = parseSQL(sql, { dialect: 'mysql', dbName: 'test' });
      const gormCode = GeneratorFactory.createGenerator('gorm').generateTable(
        schema.tables[0]
      );

      expect(gormCode).toContain('func (UserData) TableName() string');
      expect(gormCode).toContain('return "user\\"data"');
      expect(gormCode).toContain('column:col name');
      expect(gormCode).toContain('json:"col name"');
    });

    it('should format multiple imports in per-table files', () => {
      class MultiImportGenerator extends BaseGenerator {
        generateDatabase() {
          return '';
        }
        generateTable() {
          return 'body\n';
        }
        generateColumn() {
          return '';
        }
        mapSQLType() {
          return 'string';
        }
        protected getTableImports() {
          return ['time', 'fmt'];
        }
      }

      const code = new MultiImportGenerator().generateTableFile(
        dbSchema.tables[0],
        'models'
      );
      expect(code).toContain('package models');
      expect(code).toContain('import (\n\t"time"\n\t"fmt"\n)');
      expect(code).toContain('body');
    });
  });
});
