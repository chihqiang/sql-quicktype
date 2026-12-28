# sql-quicktype

[![npm version](https://img.shields.io/npm/v/sql-quicktype.svg)](https://www.npmjs.com/package/sql-quicktype)
[![npm downloads](https://img.shields.io/npm/dm/sql-quicktype.svg)](https://www.npmjs.com/package/sql-quicktype)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

将原始 SQL DDL 转换为结构化、类型化的数据库 Schema 中间表示（IR），并基于 IR 生成 TypeScript、Go、GORM、XORM 类型定义。

## 目录

- [功能特性](#功能特性)
- [环境要求](#环境要求)
- [安装](#安装)
- [快速开始](#快速开始)
- [CLI 使用](#cli-使用)
- [编程 API](#编程-api)
- [数据库 Schema IR](#数据库-schema-ir)
- [SQL 类型映射](#sql-类型映射)
- [生成示例](#生成示例)
- [浏览器演示](#浏览器演示)
- [开发](#开发)
- [贡献](#贡献)
- [许可证](#许可证)

## 功能特性

- **SQL 解析器**：支持 MySQL、PostgreSQL、SQLite、SQL Server 等方言的 `CREATE TABLE` DDL 语句
- **多语言代码生成**：支持 TypeScript、Go、GORM、XORM 类型定义
- **结构化 IR**：解析结果为 `DatabaseSchema`，包含表、列、主键、索引、外键、注释和类型元数据
- **注释保留**：保留表和列的注释，并写入生成代码
- **类型属性**：保留整型显示宽度、浮点数精度与小数位数、无符号标记、自增标记、枚举值等信息
- **默认值处理**：支持常量、字符串默认值及 `CURRENT_TIMESTAMP` 等 SQL 表达式
- **自定义类型解析器**：通过 `TypeResolver` 扩展或覆盖默认的 SQL 类型映射
- **严格模式**：`strictMode` 开启后，遇到未识别的类型会抛出错误（默认回退为 `text`）
- **同步生成 API**：`parseSQL`、`generateCode` 和生成器均为同步调用
- **CLI 工具**：
  - `sql` 命令：从 SQL 字符串生成代码，支持单文件（`single`）或每表一文件（`multi`）
  - `db` 命令：连接 MySQL，读取 `SHOW CREATE TABLE`，基于连接池并发查询并生成每个表的代码
- **默认命名空间**：CLI 为 Go/GORM/XORM 自动使用默认包名 `models`
- **GORM 表名映射**：为每个模型生成 `TableName()`，避免 GORM 自动复数化导致表名不匹配
- **浏览器端可用**：提供 IIFE 全局构建产物，可直接在页面中解析和生成代码

## 环境要求

- Node.js >= 20
- npm、pnpm 或 yarn

## 安装

作为依赖安装：

```bash
npm install sql-quicktype
```

全局安装 CLI：

```bash
npm install -g sql-quicktype
sql-quicktype --help
```

或者直接通过 `npx` 使用：

```bash
npx sql-quicktype --help
```

## 快速开始

```bash
npx sql-quicktype sql \
  -s "CREATE TABLE users (id INT PRIMARY KEY NOT NULL, name VARCHAR(255) NOT NULL);" \
  -l typescript \
  -o ./output
```

默认生成 `./output/models.ts`：

```typescript
// Database: my_database
// Dialect: mysql

// users table structure
export interface Users {
  id: number
  name: string
}
```

## CLI 使用

### sql 命令

从 SQL 字符串解析并生成代码。

```bash
# 生成 TypeScript 代码（默认语言为 typescript）
sql-quicktype sql -s "CREATE TABLE users (id INT PRIMARY KEY NOT NULL, name VARCHAR(255) NOT NULL);" -o ./output

# 生成 GORM 代码
sql-quicktype sql -s "CREATE TABLE users (id INT PRIMARY KEY NOT NULL, name VARCHAR(255) NOT NULL);" -l gorm -o ./output

# 生成 XORM 代码
sql-quicktype sql -s "CREATE TABLE users (id INT PRIMARY KEY NOT NULL, name VARCHAR(255) NOT NULL);" -l xorm -o ./output

# 生成 Go 代码
sql-quicktype sql -s "CREATE TABLE users (id INT PRIMARY KEY NOT NULL, name VARCHAR(255) NOT NULL);" -l go -o ./output

# 每个表生成单独的文件
sql-quicktype sql -s "CREATE TABLE users (id INT PRIMARY KEY NOT NULL); CREATE TABLE posts (id INT PRIMARY KEY NOT NULL);" -l typescript -m multi -o ./output
```

选项：

| 选项 | 简写 | 说明 | 默认值 |
|------|------|------|--------|
| `--sql` | `-s` | SQL 字符串（必需） | - |
| `--output` | `-o` | 输出目录（不存在时自动创建） | `./output` |
| `--language` | `-l` | 目标语言（`go` / `gorm` / `typescript` / `xorm`） | `typescript` |
| `--mode` | `-m` | 输出模式（`single` / `multi`） | `single` |
| `--namespace` | `-n` | 命名空间/包名（Go/GORM/XORM 默认 `models`，TypeScript 忽略） | - |
| `--dialect` | `-x` | SQL 方言（`mysql` / `postgres` / `sqlite` / `sqlserver`） | `mysql` |
| `--db-name` | - | 写入生成代码头部的数据库名称 | `my_database` |
| `--tinyint1-as-int` | - | 将 `tinyint(1)` 映射为整数而非布尔值 | `false` |

输出文件名规则：

- `single` 模式：所有表输出到单个文件，TypeScript 为 `models.ts`，Go/GORM/XORM 为 `models.go`
- `multi` 模式：每个表一个文件，文件名为表名小写加扩展名，例如 `users.ts`、`posts.go`

### db 命令

连接 MySQL 数据库，读取每个表的 `SHOW CREATE TABLE` 并生成代码。每个表始终生成单独的文件（等价于 `multi` 模式）。

```bash
sql-quicktype db \
  -h localhost -P 3306 -u root -p password \
  -d app_db -l gorm -o ./models --db-name app_db
```

连接选项：

| 选项 | 简写 | 说明 | 默认值 |
|------|------|------|--------|
| `--host` | `-h` | MySQL 主机 | `127.0.0.1` |
| `--port` | `-P` | MySQL 端口 | `3306` |
| `--user` | `-u` | MySQL 用户名 | `root` |
| `--password` | `-p` | MySQL 密码 | 空字符串 |
| `--database` | `-d` | MySQL 数据库名 | `test` |
| `--concurrency` | - | 并发查询连接数（正整数） | `5` |

`db` 命令同样支持通用生成选项：`--output`、`--language`、`--namespace`、`--dialect`、`--db-name`、`--tinyint1-as-int`。

说明：

- 当前仅支持 MySQL 连接；表结构通过 MySQL 的 `SHOW CREATE TABLE` 读取。
- 多表并行处理，单个表失败不会中断其他表，最后输出成功/失败统计并关闭连接；并发数可通过 `--concurrency` 调整。
- `--db-name` 用于生成代码中的数据库名称；`db` 命令未指定时默认使用 `-d/--database` 的值（`sql` 命令默认 `my_database`）。

### 支持的方言

`parseSQL` 的 `dialect` 选项和 CLI 的 `--dialect` 支持：

| 传入值 | 说明 |
|--------|------|
| `mysql` | MySQL（默认） |
| `postgres` / `postgresql` | PostgreSQL |
| `sqlite` | SQLite |
| `sqlserver` / `mssql` / `transactsql` | SQL Server |

## 编程 API

### generateCode

最简单的一站式函数：解析 SQL 并生成完整代码字符串。

```typescript
import { generateCode } from 'sql-quicktype';

const sql = `
  CREATE TABLE users (
    id INT PRIMARY KEY NOT NULL,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`;

const tsCode = generateCode(sql, {
  language: 'typescript',
  namespace: 'models',
  dialect: 'mysql',
  dbName: 'my_database',
});

const gormCode = generateCode(sql, {
  language: 'gorm',
  namespace: 'models',
});
```

选项：

| 选项 | 类型 | 说明 | 默认值 |
|------|------|------|--------|
| `language` | `'go' \| 'typescript' \| 'gorm' \| 'xorm'` | 目标语言（必需） | - |
| `namespace` | `string` | 命名空间/包名；省略时不输出 `package` 语句 | - |
| `dialect` | `string` | SQL 方言 | `mysql` |
| `dbName` | `string` | 数据库名称 | `my_database` |
| `tinyint1AsInt` | `boolean` | 将 `tinyint(1)` 映射为整数 | `false` |

返回值是同步生成的完整代码字符串，始终包含全部表并保留注释。如需每表一个文件，可使用 CLI 的 `multi` 模式，或使用 `GeneratorFactory` 的 `generateTableFile`。

### 解析 SQL

```typescript
import { parseSQL } from 'sql-quicktype';

const dbSchema = parseSQL(sql, {
  dialect: 'mysql',
  dbName: 'my_database',
});

console.log(dbSchema.tables[0].name); // users
console.log(dbSchema.tables[0].columns[0]);
```

`parseSQL(sql, options?)` 参数：

| 选项 | 类型 | 说明 | 默认值 |
|------|------|------|--------|
| `dialect` | `string` | SQL 方言；传入选项对象时必填 | `mysql` |
| `dbName` | `string` | 数据库名称，写入 `DatabaseSchema.name` | `db` |
| `strictMode` | `boolean` | 遇到未识别类型时抛出错误，否则回退为 `text` | `false` |
| `ignoreComments` | `boolean` | 忽略表和列注释 | `false` |
| `parseForeignKeys` | `boolean` | 解析表级外键约束 | `true` |
| `parseIndexes` | `boolean` | 解析唯一约束和索引 | `true` |
| `tinyint1AsBool` | `boolean` | 将 `tinyint(1)` 映射为布尔值 | `true` |
| `typeResolvers` | `TypeResolver[]` | 自定义类型解析器数组 | `[]` |

返回 `DatabaseSchema` 对象；SQL 为空、无法解析或缺少表名时抛出错误。

从文件读取 SQL：

```typescript
import { readFileSync } from 'node:fs';
import { parseSQL } from 'sql-quicktype';

const sql = readFileSync('./schema.sql', 'utf-8');
const dbSchema = parseSQL(sql, { dialect: 'mysql', dbName: 'my_database' });
```

### 使用生成器

```typescript
import { parseSQL, GeneratorFactory } from 'sql-quicktype';

const dbSchema = parseSQL(sql, { dialect: 'mysql', dbName: 'my_database' });

// 生成整个数据库的代码
const generator = GeneratorFactory.createGenerator('typescript');
const code = generator.generateDatabase(dbSchema);

// 生成单个表的代码（不包含 package/import 头部）
const tableCode = generator.generateTable(dbSchema.tables[0]);

// 生成单个表的完整文件（包含 package 和需要的 import）
const fileContent = generator.generateTableFile(dbSchema.tables[0], 'models');
```

支持的语言：`typescript`、`go`、`gorm`、`xorm`。

`GeneratorFactory.createGenerator(language, options)` 选项：

| 选项 | 类型 | 说明 | 默认值 |
|------|------|------|--------|
| `language` | `Language` | 目标语言（可选，工厂已通过第一个参数指定） | - |
| `generateComments` | `boolean` | 是否在列定义后输出行内注释 | `true` |
| `namespace` | `string` | 命名空间/包名；Go/GORM/XORM 输出 `package <namespace>` | - |

生成器实例方法：

- `generateDatabase(database)`：生成整个 `DatabaseSchema` 的代码，Go 系语言会自动补充 `import "time"`
- `generateTable(table)`：生成单个表的类型定义，不包含 `package` 和 `import`
- `generateTableFile(table, namespace?)`：生成单个表的完整文件，包含可选的 `package` 和 `import "time"`
- `generateColumn(column)`：生成单列定义
- `mapSQLType(type)`：将 `SQLType` 映射为目标语言类型

### 自定义类型解析器

`TypeResolver` 会按数组顺序在默认解析器之前尝试，返回 `null` 时交给下一个/默认解析器处理。

```typescript
import { parseSQL } from 'sql-quicktype';
import type { TypeResolver } from 'sql-quicktype';

class CustomTypeResolver implements TypeResolver {
  resolve(def: {
    dataType: string;
    length?: number | number[];
    scale?: number;
    unsigned?: boolean;
    generated?: boolean;
  }) {
    if (def.dataType.toLowerCase() === 'decimal') {
      return {
        kind: 'decimal' as const,
        precision: 19,
        scale: 4,
      };
    }

    // 返回 null，继续交给默认解析器
    return null;
  }
}

const dbSchema = parseSQL(sql, {
  dialect: 'mysql',
  dbName: 'my_database',
  typeResolvers: [new CustomTypeResolver()],
});
```

### 直接使用 SQLParser

`SQLParser` 也作为公共类导出，负责将规范化后的表结构转换为 `DatabaseSchema`，并应用解析选项和自定义类型解析器。具体解析器通过 `DialectParserAdapter` 适配层隔离，当前默认使用 `node-sql-parser`；`parseSQL` 已封装了 SQL 预处理、AST 解析和错误处理，日常使用推荐直接调用 `parseSQL`。

## 数据库 Schema IR

`parseSQL` 返回的核心结构：

```typescript
interface DatabaseSchema {
  name: string;
  dialect: string;
  tables: TableSchema[];
  tablesMap?: Record<string, TableSchema>;
  charset?: string;
  collation?: string;
  comment?: string;
  metadata?: Record<string, unknown>;
}

interface TableSchema {
  name: string;
  comment?: string;
  schema?: string;
  primaryKeys?: string[];
  autoIncrement?: boolean;
  columns: ColumnSchema[];
  foreignKeys?: TableForeignKey[];
  indexes?: TableIndex[];
}

interface ColumnSchema {
  name: string;
  type: SQLType;
  nullable: boolean;
  primaryKey: boolean;
  unique: boolean;
  default?: string | null;
  defaultExpression?: boolean;
  comment?: string;
  unsigned?: boolean;
  generated?: boolean;
  autoIncrement?: boolean;
}
```

`SQLType` 是联合类型，`kind` 取值为：`int`、`bigint`、`float`、`decimal`、`char`、`varchar`、`text`、`boolean`、`date`、`datetime`、`json`、`enum`、`uuid`、`array`。其中：

- `int` / `bigint` 可包含 `length`（显示宽度）
- `float` / `decimal` 可包含 `precision` 和 `scale`
- `char` / `varchar` 可包含 `length`
- `enum` 包含 `values: string[]`
- `array` 包含 `element: SQLType`（可嵌套）

## SQL 类型映射

| SQL 类型 | IR `kind` | TypeScript | Go / GORM / XORM | 说明 |
|----------|-----------|------------|------------------|------|
| `INT` / `INTEGER` / `SMALLINT` / `MEDIUMINT` / `YEAR` / `SERIAL` / `SMALLSERIAL` | `int` | `number` | `int` | 整数 |
| `TINYINT` | `int` | `number` | `int` | 长度非 1 时 |
| `TINYINT(1)` | `boolean` | `boolean` | `bool` | 默认按布尔值处理；关闭 `tinyint1AsBool` / 开启 `--tinyint1-as-int` 后按整数处理 |
| `BIGINT` / `BIGSERIAL` | `bigint` | `number` | `int64` | 大整数 |
| `FLOAT` / `DOUBLE` / `DOUBLE PRECISION` | `float` | `number` | `float64` | 浮点数 |
| `DECIMAL` / `NUMERIC` / `MONEY` | `decimal` | `number` | `float64` | 定点数，精度/小数位保留在 IR 和 GORM/XORM 标签中 |
| `CHAR` / `NCHAR` / `CHARACTER` | `char` | `string` | `string` | 定长字符串，长度保留在 IR 和 GORM/XORM 标签中 |
| `VARCHAR` / `NVARCHAR` / `CHARACTER VARYING` | `varchar` | `string` | `string` | 可变长度字符串 |
| `TEXT` / `LONGTEXT` / `TINYTEXT` / `MEDIUMTEXT` / `NTEXT` / `BLOB` / `TINYBLOB` / `MEDIUMBLOB` / `LONGBLOB` / `BYTEA` / `BINARY` / `VARBINARY` / `TIME` / `INTERVAL` / `SET` | `text` | `string` | `string` | 文本/二进制/集合等字符串类型 |
| `BOOLEAN` / `BOOL` | `boolean` | `boolean` | `bool` | 布尔值 |
| `BIT` | `boolean` / `int` | `boolean` / `number` | `bool` / `int` | 默认或长度为 1 时按布尔值，其他长度按整数 |
| `DATE` | `date` | `Date` | `time.Time` | 日期 |
| `DATETIME` / `TIMESTAMP` / `TIMESTAMPTZ` / `DATETIME2` / `SMALLDATETIME` | `datetime` | `Date` | `time.Time` | 日期时间 |
| `JSON` / `JSONB` | `json` | `unknown` | `interface{}` | JSON 数据 |
| `UUID` / `UNIQUEIDENTIFIER` | `uuid` | `string` | `string` | UUID 类型 |
| `ENUM` | `enum` | `'值1' \| '值2'` | `string` | 类型字面量联合 / 字符串 |
| `类型[]`（如 `INT[]`、`TEXT[]`） | `array` | `number[]` / `string[]` | `[]int` / `[]string` | 数组类型，元素类型递归映射 |
| 未识别类型 | `text` | `string` | `string` | `strictMode: true` 时抛出错误 |

生成规则补充：

- **TypeScript**：接口名为表名 PascalCase，字段名为 camelCase，可空列带 `?`；带注释的列会在行尾生成 `// 注释`
- **Go**：结构体名为 PascalCase，字段名为 PascalCase（如 `id` → `Id`、`created_at` → `CreatedAt`），标签为 `` `json:"列名" db:"列名"` ``
- 标识符按 `_`、`-`、空格和 camelCase 边界拆分并清理非法字符（如 `user-profiles` → `UserProfiles`、`HTTPStatus` → `HttpStatus` / `httpStatus`）；以数字开头的名称自动加 `_` 前缀；同表归一化后的重名字段会自动追加序号（如 `userId2`），同类名接口/结构体追加序号（如 `UserProfiles2`）
- **GORM**：在 Go 结构体基础上生成 `gorm:"column:...;type:...;primaryKey;unique;not null;default:...;autoIncrement;comment:..." json:"..."` 标签（`autoIncrement` 由列的自增标记决定，标签值中的 `;` 会替换为 `,` 以免破坏标签结构），并为每个表生成 `TableName()` 返回原始表名
- **XORM**：生成 `xorm:"列名 类型 pk unique notnull default(...) autoincr comment('...')" json:"列名"` 标签（`autoincr` 由列的自增标记决定；注释用单引号包裹，特殊列名也会被引号包裹）
- 主键列（包括表级 `PRIMARY KEY`）按 SQL 语义解析为不可空；复合 `UNIQUE` 约束只记录在 `indexes` 中，不会把组成列标记为单列唯一
- PostgreSQL 的 `SERIAL` / `BIGSERIAL` / `SMALLSERIAL` 会自动标记 `autoIncrement: true`；未命名索引会自动生成 `idx_<列名>` 形式的名称
- 使用 `generateDatabase` 或 `generateTableFile` 时，Go 系语言会在存在 `date` / `datetime` 列时自动引入 `time` 包
- 表级外键和索引不会直接体现在当前四类类型定义的输出中，但会保留在 IR 的 `foreignKeys` / `indexes` 中

## 生成示例

### 示例 1：TypeScript

输入：

```sql
CREATE TABLE users (
  id INT PRIMARY KEY NOT NULL,
  name VARCHAR(255) NOT NULL COMMENT '用户名',
  email VARCHAR(255) UNIQUE COMMENT '用户邮箱',
  age INT COMMENT '用户年龄',
  is_active BOOLEAN DEFAULT TRUE COMMENT '是否激活',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间'
) COMMENT '用户表';
```

`generateCode(sql, { language: 'typescript', dbName: 'my_database' })` 输出：

```typescript
// Database: my_database
// Dialect: mysql

// users table structure
export interface Users {
  id: number
  name: string; // 用户名
  email?: string; // 用户邮箱
  age?: number; // 用户年龄
  isActive?: boolean; // 是否激活
  createdAt?: Date; // 创建时间
}
```

### 示例 2：GORM

输入：

```sql
CREATE TABLE users (
  id INT PRIMARY KEY NOT NULL,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE
);
```

`generateCode(sql, { language: 'gorm', namespace: 'models' })` 输出：

```go
// Database: my_database
// Dialect: mysql

package models

// users table structure
type Users struct {
  Id int `gorm:"column:id;type:int;primaryKey;not null" json:"id"`
  Name string `gorm:"column:name;type:varchar(255);not null" json:"name"`
  Email string `gorm:"column:email;type:varchar(255);unique" json:"email"`
}

func (Users) TableName() string {
  return "users"
}
```

### 示例 3：XORM

输入同上，`generateCode(sql, { language: 'xorm', namespace: 'models' })` 输出：

```go
// Database: my_database
// Dialect: mysql

package models

// users table structure
type Users struct {
  Id int `xorm:"id int pk notnull" json:"id"`
  Name string `xorm:"name varchar(255) notnull" json:"name"`
  Email string `xorm:"email varchar(255) unique" json:"email"`
}
```

### 示例 4：Go

输入同上，`generateCode(sql, { language: 'go', namespace: 'models' })` 输出：

```go
// Database: my_database
// Dialect: mysql

package models

// users table structure
type Users struct {
  Id int `json:"id" db:"id"`
  Name string `json:"name" db:"name"`
  Email string `json:"email" db:"email"`
}
```

## 浏览器演示

仓库根目录提供了基于浏览器界面的演示页面 `index.html`，支持解析 SQL 并生成 TypeScript、GORM、Go、XORM 代码：

```bash
npm install
npm run dev
# 打开 http://localhost:5173/
```

也可以先构建再通过静态服务器打开 `index.html`：

```bash
npm install
npm run build
# 然后打开 index.html（或通过任意静态服务器访问）
```

页面使用构建产物 `dist/index.global.js`，全局对象为 `sqlQuicktype`。发布到 npm 后也可通过 CDN 引入：

```html
<script src="https://cdn.jsdelivr.net/npm/sql-quicktype@latest/dist/index.global.js"></script>
<script>
  const code = sqlQuicktype.generateCode(sql, { language: 'typescript' });
</script>
```

如果页面只需要单一方言，可以使用按方言拆分的较小构建（约 240–340KB）：

- `dist/index.mysql.global.js`
- `dist/index.postgres.global.js`
- `dist/index.sqlite.global.js`
- `dist/index.sqlserver.global.js`

```html
<script src="https://cdn.jsdelivr.net/npm/sql-quicktype@latest/dist/index.postgres.global.js"></script>
<script>
  const code = sqlQuicktype.generateCode(sql, {
    language: 'typescript',
    dialect: 'postgres',
  });
</script>
```

## 开发

```bash
# 安装依赖
npm install

# 启动浏览器演示服务（http://localhost:5173，同时监听构建）
npm run dev

# 仅监听库构建
npm run dev:lib

# 运行测试（Vitest）
npm test
npm run test:watch
npm run test:coverage

# 类型检查
npm run typecheck

# 格式化
npm run format
npm run format:check

# 构建：库（CJS/ESM/d.ts）、CLI 和浏览器 IIFE 产物
npm run build
```

构建产物位于 `dist/`：

- `dist/index.js` / `dist/index.mjs` / `dist/index.d.ts`：Node 库入口
- `dist/cli.js`：CLI 可执行文件
- `dist/index.global.js`：包含全部方言的浏览器全局脚本（`sqlQuicktype`）
- `dist/index.{mysql,postgres,sqlite,sqlserver}.global.js`：按方言拆分的浏览器全局脚本

## 贡献

欢迎提交 [Issue](https://github.com/chihqiang/sql-quicktype/issues) 和 [Pull Request](https://github.com/chihqiang/sql-quicktype/pulls)。提交前请确保 `npm run format:check`、`npm run typecheck` 和 `npm test` 通过。

## 许可证

[Apache-2.0](https://github.com/chihqiang/sql-quicktype/blob/main/LICENSE)
