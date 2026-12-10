import { defineConfig } from 'vite';
import { resolve } from 'path';

const baseDir = new URL('.', import.meta.url).pathname;

export default defineConfig({
  cacheDir: '../../../node_modules/.vite/libs/features/orders',
  resolve: {
    alias: {
      '@stores/domain': resolve(baseDir, '../../../libs/domain/src/index.ts'),
      '@stores/data-access': resolve(baseDir, '../../../libs/data-access/src/index.ts'),
      '@stores/ui': resolve(baseDir, '../../../libs/ui/src/index.ts'),
      '@stores/features/tenant': resolve(baseDir, '../../../libs/features/tenant/src/index.ts'),
      '@stores/features/catalog': resolve(baseDir, '../../../libs/features/catalog/src/index.ts'),
      '@stores/features/orders': resolve(baseDir, '../../../libs/features/orders/src/index.ts'),
      '@stores/features/dispatch': resolve(baseDir, '../../../libs/features/dispatch/src/index.ts'),
      '@stores/features/marketing': resolve(baseDir, '../../../libs/features/marketing/src/index.ts'),
      '@stores/features/superadmin': resolve(baseDir, '../../../libs/features/superadmin/src/index.ts'),
      '@stores/shared/shell': resolve(baseDir, '../../../libs/shared/shell/src/index.ts')
    }
  },
  test: {
    globals: true,
    environment: 'jsdom',
    root: baseDir,
    include: ['src/**/*.{test,spec}.ts'],
    setupFiles: [resolve(baseDir, '../../data-access/src/test-setup.ts')]
  }
});
