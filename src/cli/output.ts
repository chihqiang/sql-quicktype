import { Command } from 'commander';
import { parseSQL } from '../parser';
import { GeneratorFactory } from '../generator';
import type { BaseGenerator, Options } from '../generator';
import * as fs from 'fs';
import * as path from 'path';
import {
  LANGUAGES,
  MODES,
  Language,
  Mode,
  LANGUAGE_EXTENSIONS,
  LANGUAGES_REQUIRING_NAMESPACE,
  DEFAULT_NAMESPACE,
} from '../types';

export type { Language, Mode };

export interface GenerateOptions {
  output: string;
  language: Language;
  mode: Mode;
  namespace?: string;
  dialect: string;
  dbName: string;
  tinyint1AsInt?: boolean;
}

export function addCommonGenerateOptions(
  command: Command,
  settings: { dbNameDefault?: string | null } = {}
) {
  const dbNameDefault =
    settings.dbNameDefault === undefined
      ? 'my_database'
      : settings.dbNameDefault;

  command
    .option('-o, --output <dir>', 'Output directory', './output')
    .option(
      '-l, --language <lang>',
      'Target language (go, gorm, typescript, xorm)',
      'typescript'
    )
    .option(
      '-n, --namespace <namespace>',
      `Namespace/package name (default: ${DEFAULT_NAMESPACE} for go/gorm/xorm)`
    )
    .option(
      '-x, --dialect <dialect>',
      'SQL dialect (mysql, postgres, sqlite, sqlserver)',
      'mysql'
    );

  if (dbNameDefault === null) {
    command.option('--db-name <name>', 'Database name');
  } else {
    command.option('--db-name <name>', 'Database name', dbNameDefault);
  }

  return command.option(
    '--tinyint1-as-int',
    'Map tinyint(1) columns to int instead of bool',
    false
  );
}

export interface GeneratorContext {
  generator: BaseGenerator;
  needsNamespace: boolean;
  namespace?: string;
  fileExtension: string;
}

export function createGeneratorContext(
  options: GenerateOptions
): GeneratorContext {
  if (!LANGUAGES.includes(options.language)) {
    throw new Error(
      `Invalid language: ${options.language}. Valid options: ${LANGUAGES.join(', ')}`
    );
  }

  const needsNamespace = LANGUAGES_REQUIRING_NAMESPACE.includes(
    options.language
  );
  const namespace = needsNamespace
    ? options.namespace || DEFAULT_NAMESPACE
    : options.namespace;

  const generatorOptions: Options = {
    language: options.language,
    namespace,
    generateComments: true,
  };

  const generator = GeneratorFactory.createGenerator(
    options.language,
    generatorOptions
  );

  return {
    generator,
    needsNamespace,
    namespace,
    fileExtension: LANGUAGE_EXTENSIONS[options.language],
  };
}

export interface GenerateExecutionOptions {
  quiet?: boolean;
  context?: GeneratorContext;
}

export async function generateCodeToFiles(
  sql: string,
  options: GenerateOptions,
  executionOptions: GenerateExecutionOptions = {}
) {
  const log = executionOptions.quiet ? () => {} : console.log;
  if (!MODES.includes(options.mode)) {
    throw new Error(
      `Invalid mode: ${options.mode}. Valid options: ${MODES.join(', ')}`
    );
  }

  const { generator, needsNamespace, namespace, fileExtension } =
    executionOptions.context ?? createGeneratorContext(options);

  const dbSchema = parseSQL(sql, {
    dialect: options.dialect,
    dbName: options.dbName,
    tinyint1AsBool: !options.tinyint1AsInt,
  });
  log(`Parsed ${dbSchema.tables.length} table(s)`);

  const outputDir = path.resolve(options.output);
  await fs.promises.mkdir(outputDir, { recursive: true });

  if (options.mode === 'single') {
    const content = generator.generateDatabase(dbSchema);
    const outputFile = path.join(outputDir, `models${fileExtension}`);
    await fs.promises.writeFile(outputFile, content, 'utf-8');
    log(`Generated: ${outputFile}`);
  } else {
    for (const table of dbSchema.tables) {
      const fileName = `${table.name.toLowerCase()}${fileExtension}`;
      const outputFile = path.join(outputDir, fileName);
      const content = generator.generateTableFile(
        table,
        needsNamespace ? namespace : undefined
      );

      await fs.promises.writeFile(outputFile, content, 'utf-8');
      log(`Generated: ${outputFile}`);
    }
  }

  log('Done!');
}
