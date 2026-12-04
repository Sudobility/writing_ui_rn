/** @type {import('jest').Config} */
module.exports = {
  preset: 'react-native',
  setupFiles: [
    './jest.globals.cjs',
    './jest.mocks.cjs',
    'react-native-gesture-handler/jestSetup',
  ],
  setupFilesAfterEnv: ['./jest.setup.cjs'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  testMatch: [
    '<rootDir>/src/**/*.test.{ts,tsx}',
    '<rootDir>/src/**/__tests__/**/*.test.{ts,tsx}',
  ],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  transformIgnorePatterns: [
    // Bun stores deps in node_modules/.bun/<pkg>@<ver>/node_modules/<pkg>/, so
    // the usual pattern misses them. Every ESM-only dep the library's own code
    // or tests can reach must be named.
    'node_modules/(?!(\\.bun/[^/]+/node_modules/)?(react-native|react-native-macos|@react-native|@react-native-community|@react-navigation|react-native-reanimated|react-native-worklets|react-native-svg|react-native-heroicons|react-native-gesture-handler|react-native-safe-area-context|@testing-library|@sudobility|i18next|react-i18next)/)',
  ],
  transform: {
    // The board `require`s its bundled fonts; treat them as assets, the way the
    // React Native preset already treats images.
    '^.+\\.(ttf|otf)$': require.resolve(
      'react-native/jest/assetFileTransformer.js'
    ),
  },
  moduleNameMapper: {
    '^@sudobility/writing_ui_rn$': '<rootDir>/src/index.ts',
    // writing_core / writing_formats expose only an `import` condition, which
    // Jest's CommonJS resolver does not assert; point at the built file directly.
    '^@sudobility/writing_core$':
      '<rootDir>/node_modules/@sudobility/writing_core/dist/index.js',
    '^@sudobility/writing_formats$':
      '<rootDir>/node_modules/@sudobility/writing_formats/dist/index.js',
  },
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/index.ts',
  ],
};
