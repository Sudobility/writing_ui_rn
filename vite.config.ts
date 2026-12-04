import { defineConfig } from 'vite';
import { resolve } from 'path';
import dts from 'vite-plugin-dts';

// Single-entry library: one barrel (`@sudobility/characterbuilder_ui_rn`). The
// components use React Native's `StyleSheet` + the library's own color seam (NOT
// NativeWind `className`), so there is no NativeWind jsx-runtime interop to
// configure; the standard automatic JSX runtime is correct.
export default defineConfig({
  plugins: [
    dts({
      insertTypesEntry: true,
    }),
  ],
  build: {
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) =>
        `${entryName}.${format === 'es' ? 'esm' : format}.js`,
    },
    rollupOptions: {
      external: [
        'react',
        /^react\/jsx-(dev-)?runtime$/,
        'react-native',
        '@shopify/react-native-skia',
        'react-native-gesture-handler',
        'react-native-reanimated',
        'react-native-worklets',
        'react-native-safe-area-context',
        'react-native-svg',
        /^react-native-heroicons(\/.*)?$/,
        'i18next',
        'react-i18next',
        // The whole @sudobility family stays external — consumers provide them.
        /^@sudobility\/.*/,
        // Font/image assets are resolved by Metro from `src` (the `react-native`
        // entry); the dist build must not try to bundle them, so leave the
        // require()s untouched.
        /\.(ttf|otf|woff2?|png|jpe?g|gif|webp)$/,
      ],
      output: {
        exports: 'named',
        globals: {
          react: 'React',
          'react-native': 'ReactNative',
        },
      },
    },
    sourcemap: true,
    minify: false,
  },
});
