// `ScriptEditorHost` and its companion types now live in `@sudobility/writing_core`: the host is an
// interface over the core document model (not the editor UI), so both `writing_ui` and
// `screenwriter_lib` can depend on it without depending on the editor UI package.
//
// This module is kept as a re-export so `writing_ui`'s own modules and its public barrel can continue to
// import these from `./host` unchanged.
export type {
  ScriptEditorHost,
  HostExecuteOptions,
  RemoteCursorInfo,
  EditorCursor,
  PlainPos,
  Unsubscribe,
} from '@sudobility/writing_core';
