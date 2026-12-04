# writing_ui_rn

`@sudobility/writing_ui_rn` — React Native mirror of `@sudobility/writing_ui` (the ViaInk screenplay
editor). **Public** package under the Sudobility org. Presentation only: all editor logic stays in
`@sudobility/writing_core` (+ `writing_formats`), which are pure compute and RN-safe.

## Hard rules

- **No business logic here.** Document model, commands, layout/pagination, selection math, paste
  classification, spelling, structure ops — all live in `writing_core`/`writing_formats`. This package only
  renders and sources input events. If you reach for logic that isn't here, it belongs in `writing_core`.
- **No DOM.** No `document`, `window`, `contentEditable`, `beforeinput`, `getBoundingClientRect`,
  `DOMParser`. Use RN primitives (`View`/`Text`/`TextInput`) and RN measurement (`onLayout`/`measure`).
- **One copy of `yjs`/`lib0`.** Same constraint as the web app — the consuming app dedupes.

## Port map (from `writing_ui`)

- **Verbatim (DOM-free, re-export or copy):** host contract, `SelectionStore`/`useEditorSelection`,
  style-cycle, parenthetical, paste-classify, cue-names, structure-ops, spelling, `useScenes`, `useLayout`,
  `plainToYIndex`/`yIndexToPlain`, `emuToIn`/page geometry, and all of `input.ts`'s command-building
  functions. Most of these already live in `writing_core`; prefer importing over copying.
- **Rewritten for RN:** the DOM↔model bridge (DOM positions → `TextInput` selection mapping), `input.ts`
  event sourcing (`beforeinput`/`keydown`/composition/paste → `onChangeText` diff + `onSelectionChange` +
  `onKeyPress` + RN clipboard), caret/overlay geometry (→ `onLayout`/`measure`), and `geometry.ts`
  (CSS → RN `TextStyle`/`ViewStyle`). `clipboard.ts`'s `DOMParser` payload read needs a non-DOM parser.
- **Rebuilt RN components:** `ScriptEditor` (controlled `<TextInput>` per block), `ElementBlock`
  (`<Text>`/`<TextInput>`), `PageView`, `Navigator`, index cards, `ElementStylePicker`, overlays.

## Commands

`bun run typecheck` · `bun run test:unit` (jest, `react-native` preset) · `bun run build`
(tsc + vite ESM/CJS + `scripts/fix-esm-imports.mjs`) · `bun run verify` (all + lint + format).

Styling is RN `StyleSheet` (not NativeWind). Courier Prime TTFs ship in `assets/`.
