// @sudobility/writing_ui_rn — public barrel.
//
// React Native mirror of @sudobility/writing_ui. Editor logic lives in @sudobility/writing_core (+
// writing_formats), both pure compute and RN-safe; this package is presentation + input sourcing only.
//
// The modules below are shared byte-for-byte with the web editor (no DOM), so web and native agree on
// selection, scenes, structure, styles, cue completion, spelling policy and pagination.

export type {
  ScriptEditorHost,
  HostExecuteOptions,
  RemoteCursorInfo,
  EditorCursor,
  PlainPos,
  Unsubscribe,
} from './host';
export {
  useEditorSelection,
  getSelectionStore,
  type EditorSelection,
} from './selection-store';
export {
  useLayout,
  loadLayoutEngine,
  type UseLayoutResult,
  type UseLayoutOptions,
  type LayoutStatus,
} from './useLayout';
export { useScenes } from './useScenes';
export { ensureStructureCommands, setSynopsis } from './structure-ops';
export { defaultSpellingPolicy, type SpellingPolicy } from './spelling';
export { cycleStyles, nextStyle } from './style-cycle';
export { knownCueNames, matchCueNames } from './cue-names';
/** Plain-offset <-> Y.Text-index conversion for building `text.*` command ranges (find/replace, etc.). */
export { plainToYIndex, yIndexToPlain } from './dom-positions';
export {
  emuToIn,
  pageGeometry,
  rnFontFamily,
  blockLayoutStyle,
  blockTextStyle,
  firstLineIndent,
  runTextStyle,
  styleFor,
  DEFAULT_PX_PER_IN,
  type PageGeometry,
} from './geometry';

export { WUI_MIME, type ClipElement, type ClipPayload } from './clipboard';
export { ScriptEditor, type ScriptEditorProps } from './ScriptEditor';
export { ElementBlock, type ElementBlockProps } from './ElementBlock';
export { PageView, type PageViewProps } from './PageView';
export {
  ElementStylePicker,
  type ElementStylePickerProps,
} from './ElementStylePicker';
export { Navigator, type NavigatorProps } from './Navigator';
export { IndexCards, type IndexCardsProps } from './IndexCards';

// Deferred internal overlays (the editor works without them; v1 enhancements to add later):
//   CueComplete (cue autocomplete), TypeHint (type bubble), RemoteCursors (collab carets),
//   CommentsGutter / SceneThumbnailGutter (right-margin markers). These need caret/element geometry
//   measurement (onLayout/measure) rather than the web's getBoundingClientRect.
//     (these consume the already-ported input controller, selection store, geometry and layout)
