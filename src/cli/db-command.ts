/**
 * generate-from-db.ts
 *
 * This file contains the command for generating code from a database connection.
 * It defines the 'generate-from-db' CLI command that connects to a MySQL database
 * using individual connection parameters and generates code based on the database schema.
 */

import { Command } from 'commander';
import {
  createGeneratorContext,
  generateCodeToFiles,
  addCommonGenerateOptions,
} from './output';
import mysql, { RowDataPacket } from 'mysql2/promise';

const DB_CONNECTION_LIMIT = 5;

export function dbCommand(program: Command) {
  const command = program
    .command('db')
    .description('Generate code from database connection')
    .option('-h, --host <host>', 'MySQL database host', '127.0.0.1')
    .option(
      '-P, --port <port>',
      'MySQL database port',
      (value) => parseInt(value),
      3306
    )
    .option('-u, --user <user>', 'MySQL database username', 'root')
    .option('-p, --password <password>', 'MySQL database password', '')
    .option('-d, --database <database>', 'MySQL database name', 'test')
    .option(
      '--concurrency <count>',
      'Number of concurrent database queries',
      (value) => parseInt(value, 10),
      DB_CONNECTION_LIMIT
    );

  addCommonGenerateOptions(command, { dbNameDefault: null });

  command.action(async (options) => {
    let pool: mysql.Pool | null = null;

    try {
      const concurrency = options.concurrency;
      if (!Number.isInteger(concurrency) || concurrency < 1) {
        throw new Error(
          `Invalid concurrency: ${options.concurrency}. Expected a positive integer`
        );
      }

      const connectionOptions = {
        host: options.host,
        port: options.port,
        user: options.user,
        password: options.password,
        database: options.database,
      };

      console.log(
        `Connecting to ${connectionOptions.host}:${connectionOptions.port}/${connectionOptions.database}`
      );
      pool = mysql.createPool({
        ...connectionOptions,
        connectionLimit: concurrency,
        waitForConnections: true,
      });
      await pool.execute('SELECT 1');
      console.log('Connected to database successfully');

      const [tablesResult] = await pool.execute('SHOW TABLES');
      const rows = tablesResult as RowDataPacket[];
      const tables = rows.map((row) => Object.values(row)[0] as string);
      console.log(`Found ${tables.length} tables: ${tables.join(', ')}`);

      const baseGenerateOptions = {
        output: options.output,
        language: options.language,
        mode: 'multi' as const,
        namespace: options.namespace,
        dialect: options.dialect,
        dbName: options.dbName || options.database,
        tinyint1AsInt: options.tinyint1AsInt,
      };
      const context = createGeneratorContext(baseGenerateOptions);

      const results = await Promise.allSettled(
        tables.map(async (tableName) => {
          console.log(`Processing table: ${tableName}`);
          const escapedTableName = tableName.replace(/`/g, '``');
          const [result] = await pool!.execute(
            `SHOW CREATE TABLE \`${escapedTableName}\``
          );
          const resultRows = result as RowDataPacket[];
          const createTableSql = resultRows[0]?.['Create Table'] as
            string | undefined;

          if (!createTableSql) {
            throw new Error(`Failed to get CREATE TABLE for '${tableName}'`);
          }

          await generateCodeToFiles(createTableSql, baseGenerateOptions, {
            quiet: true,
            context,
          });
        })
      );

      let successCount = 0;
      const failedTables: string[] = [];
      for (let i = 0; i < results.length; i++) {
        if (results[i].status === 'fulfilled') {
          successCount++;
        } else {
          failedTables.push(tables[i]);
          console.error(
            `Failed to process table '${tables[i]}':`,
            (results[i] as PromiseRejectedResult).reason?.message ||
              'Unknown error'
          );
        }
      }

      console.log(
        `\nSummary: ${successCount} tables succeeded, ${failedTables.length} tables failed`
      );
      if (failedTables.length > 0) {
        console.log(`Failed tables: ${failedTables.join(', ')}`);
        process.exitCode = 1;
      }
    } catch (error) {
      console.error('Error:', error);
      process.exitCode = 1;
    } finally {
      if (pool) {
        try {
          await pool.end();
        } catch (error) {
          console.error('Error closing database connection:', error);
        }
      }
    }
  });
}
