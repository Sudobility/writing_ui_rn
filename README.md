# @sudobility/writing_ui_rn

React Native editor components for **ViaInk** — the native mirror of
[`@sudobility/writing_ui`](https://github.com/Sudobility/writing_ui) (the web screenplay editor).

All editor *logic* lives in [`@sudobility/writing_core`](https://github.com/Sudobility/writing_core)
(document model, commands, layout/pagination, selection) and `@sudobility/writing_formats` — both are
pure compute and run unchanged on React Native. This package is **presentation only**: RN `<View>`/`<Text>`
block rendering plus a controlled `<TextInput>` input layer that translates native text and selection
events into `writing_core` commands. The document model stays the single source of truth.

## Architecture

- **Block model.** Each screenplay element renders as a styled RN block; the paginated page view is
  rendered read-only from `writing_core`'s layout engine.
- **Controlled input.** A `<TextInput>` captures typing, IME composition and selection; the input layer
  diffs `onChangeText` (reusing `writing_core`'s prefix/suffix diff) and maps `onSelectionChange` to model
  offsets, dispatching `writing_core` commands (insert, enter, delete, paste, style, mark, tab, history).
- **No DOM.** The web editor's `contentEditable`/`beforeinput`/caret-geometry code is replaced with RN
  equivalents (`onChangeText`/`onSelectionChange`/`onLayout`/`measure`); the command-building and
  selection modules are shared verbatim with the web editor via `writing_core`.
- **Fonts.** Courier Prime TTFs ship in `assets/` (12pt ≈ 0.1in/char drives caret and column math) and are
  linked by the consuming app.

## Scripts

```sh
bun run typecheck   # tsc --noEmit
bun run test:unit   # jest (react-native preset)
bun run build       # tsc + vite (ESM/CJS) + fix-esm-imports
bun run verify      # format:check + typecheck + lint + test:unit + build
```

## Consumers

[`@sudobility/screenwriter_ui_rn`](https://github.com/Sudobility/screenwriter_ui_rn) composes these
components into the ViaInk screens; the app shells live in `screenwriter_app_rn`.
