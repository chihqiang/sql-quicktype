import { resolve } from 'path';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

const external = ['commander', 'mysql2', /^node-sql-parser(\/.*)?$/];

const browserParsers = [
  'mysql',
  'postgresql',
  'sqlite',
  'transactsql',
] as const;

const browserDialects: Record<string, string> = {
  mysql: 'mysql',
  postgres: 'postgresql',
  sqlite: 'sqlite',
  sqlserver: 'transactsql',
};

function createDialectStubPlugin(includedParser: string) {
  const excluded = new Set(
    browserParsers
      .filter((parser) => parser !== includedParser)
      .map((parser) => `node-sql-parser/build/${parser}.js`)
  );

  return {
    name: 'browser-dialect-stub',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (excluded.has(id)) {
        return `\0stub:${id}`;
      }
      return null;
    },
    load(id: string) {
      if (id.startsWith('\0stub:')) {
        return 'export default {};';
      }
      return null;
    },
  };
}

export default defineConfig(({ mode }) => {
  if (mode === 'cli') {
    return {
      build: {
        lib: {
          entry: resolve(__dirname, 'src/cli.ts'),
          formats: ['cjs'],
          fileName: () => 'cli.js',
        },
        rollupOptions: {
          external: [...external, 'mysql2/promise', 'fs', 'path', 'os'],
          output: {
            banner: '#!/usr/bin/env node',
          },
        },
        outDir: 'dist',
        emptyOutDir: false,
      },
    };
  }

  if (mode === 'iife' || mode.startsWith('iife-')) {
    const dialectKey = mode === 'iife' ? undefined : mode.slice('iife-'.length);
    const includedParser = dialectKey ? browserDialects[dialectKey] : undefined;
    const fileName = includedParser
      ? `index.${dialectKey}.global.js`
      : 'index.global.js';

    return {
      build: {
        lib: {
          entry: resolve(__dirname, 'src/index.ts'),
          formats: ['iife'],
          name: 'sqlQuicktype',
          fileName: () => fileName,
        },
        rollupOptions: {
          external: ['commander', 'mysql2'],
        },
        outDir: 'dist',
        emptyOutDir: false,
        minify: true,
      },
      plugins: includedParser ? [createDialectStubPlugin(includedParser)] : [],
    };
  }

  return {
    build: {
      lib: {
        entry: resolve(__dirname, 'src/index.ts'),
        formats: ['es', 'cjs'],
        fileName: (format) => `index.${format === 'es' ? 'mjs' : 'js'}`,
      },
      rollupOptions: { external },
      outDir: 'dist',
      emptyOutDir: false,
    },
    plugins: [
      dts({
        rollupTypes: true,
        include: ['src/**/*.ts'],
        exclude: ['src/cli/**', 'src/cli.ts'],
      }),
    ],
    test: {
      globals: true,
      environment: 'node',
      include: ['__tests__/**/*.test.ts'],
      exclude: ['node_modules', 'dist'],
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        reporter: ['text', 'lcov'],
        reportsDirectory: 'coverage',
      },
    },
  };
});
