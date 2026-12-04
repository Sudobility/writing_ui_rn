// Jest mocks — runs before modules are loaded (setupFiles).

// SVG's Fabric components need native codegen, which Jest's React Native
// environment does not provide. The Windows board scene is the only consumer.
jest.mock('react-native-svg', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: View, Svg: View, Path: View };
});

// The Windows canvas recorder is an optional peer, absent in this test env.
jest.mock(
  '@sudobility/windows_canvas_rn',
  () => ({ createRecorder: () => ({}), CanvasPicture: class {} }),
  { virtual: true }
);

// Worklets needs its native module; the board only uses `runOnJS` to hop a tap
// back to JS, which in Jest is already where it runs.
jest.mock('react-native-worklets', () => ({
  runOnJS: fn => fn,
}));
