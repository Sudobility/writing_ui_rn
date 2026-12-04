import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  ScrollView,
  View,
  StyleSheet,
  TextInput,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  assignNumbers,
  contextPass,
  formatNumberLabel,
  resolveStyle,
} from '@sudobility/writing_core';
import { ElementBlock } from './ElementBlock';
import { DEFAULT_PX_PER_IN, pageGeometry } from './geometry';
import type { PlainPos, ScriptEditorHost } from './host';
import { createInputController, type InputSelection } from './input';
import { getSelectionStore } from './selection-store';
import { defaultSpellingPolicy, type SpellingPolicy } from './spelling';

export interface ScriptEditorProps {
  host: ScriptEditorHost;
  readOnly?: boolean;
  spellCheck?: boolean;
  spellingPolicy?: SpellingPolicy;
  /** Shown in an empty document. */
  placeholder?: string;
  /** Put the caret here (and focus) when this prop is set/changes: used when switching in from the page view. */
  initialCaret?: PlainPos | null;
  /** Inches→dp scale for the whole view (zoom). Default 96. */
  pxPerIn?: number;
  style?: StyleProp<ViewStyle>;
}

type Caret = { id: string; start: number; end: number };

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingVertical: 12, alignSelf: 'center' },
});

/**
 * Native speed-view script editor — the mirror of writing_ui's ScriptEditor. Each element is a controlled
 * `<TextInput>`; a text change is diffed against the model and turned into a `writing_core` command, Enter splits
 * the element, Backspace at offset 0 joins it with the previous, Tab cycles its type. The model is the single
 * source of truth; after each command the caret is restored by focusing the target block and setting its
 * selection (see geometry/input for the shared logic with the web editor).
 */
export function ScriptEditor({
  host,
  readOnly = false,
  spellCheck = true,
  spellingPolicy = defaultSpellingPolicy,
  placeholder = 'Start writing…',
  initialCaret = null,
  pxPerIn = DEFAULT_PX_PER_IN,
  style,
}: ScriptEditorProps) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const hostRef = useRef(host);
  hostRef.current = host;
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;

  const epoch = useRef(0);
  // The current selection in model coordinates, in a ref so command handlers read the latest (as the web editor's
  // pendingSel does): onSelectionChange and setCaret both update it, and the input controller reads it.
  const selRef = useRef<Caret | null>(null);
  const inputsRef = useRef(new Map<string, TextInput>());
  const [caret, setCaret] = useState<Caret | null>(null);

  const requestCaret = useCallback(
    (anchor: PlainPos | null, head?: PlainPos) => {
      if (!anchor) {
        selRef.current = null;
        setCaret(null);
        return;
      }
      const h = head ?? anchor;
      selRef.current = {
        id: anchor.elementId,
        start: anchor.offset,
        end: h.offset,
      };
      setCaret({ id: anchor.elementId, start: anchor.offset, end: h.offset });
      bump();
    },
    []
  );

  const controller = useMemo(
    () =>
      createInputController({
        host: () => hostRef.current,
        readOnly: () => readOnlyRef.current,
        selection: (): InputSelection | null => {
          const s = selRef.current;
          return s
            ? {
                anchor: { elementId: s.id, offset: s.start },
                head: { elementId: s.id, offset: s.end },
              }
            : null;
        },
        setCaret: requestCaret,
      }),
    [requestCaret]
  );

  // Apply a requested caret once: focus the target block (its controlled `selection` prop places the caret this
  // render), then release control so the user can move freely again.
  useEffect(() => {
    if (!caret) return;
    inputsRef.current.get(caret.id)?.focus();
    const t = setTimeout(() => setCaret(null), 0);
    return () => clearTimeout(t);
  }, [caret]);

  // Model changes (remote edits, undo/redo from elsewhere): re-render from the read model.
  useEffect(() => {
    const unsub = host.subscribe(batch => {
      if (!batch || batch.changes.some(c => c.kind === 'template'))
        epoch.current++;
      bump();
    });
    return unsub;
  }, [host]);

  // Share the selection with siblings (style picker/toolbar) and expose focus/apply/reveal, as the web editor does.
  useEffect(() => {
    const store = getSelectionStore(host);
    store.focusEditor = () => {
      const s = selRef.current;
      if (s) inputsRef.current.get(s.id)?.focus();
    };
    store.applyStyle = styleId => controller.applyStyle(styleId);
    store.reveal = (anchor, head) => {
      requestCaret(anchor, head);
      store.set({ anchor, head });
    };
    return () => {
      store.focusEditor = null;
      store.applyStyle = null;
      store.reveal = null;
    };
  }, [host, controller, requestCaret]);

  // A caret requested from outside (e.g. switching in from the page view).
  useEffect(() => {
    if (initialCaret) requestCaret(initialCaret, initialCaret);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCaret]);

  const registerInput = useCallback((id: string, node: TextInput | null) => {
    if (node) inputsRef.current.set(id, node);
    else inputsRef.current.delete(id);
  }, []);

  const onChangeText = useCallback(
    (id: string, text: string) => {
      if (readOnlyRef.current) return;
      const view = hostRef.current.model.element(id as never);
      if (!view) {
        // Empty document: the placeholder block received the first keystrokes.
        if (text) controller.insertText(text);
        return;
      }
      const before = view.text.plain;
      if (text === before) return;
      let start = 0;
      while (
        start < before.length &&
        start < text.length &&
        before[start] === text[start]
      )
        start++;
      if (
        start > 0 &&
        /[\uDC00-\uDFFF]/.test(before[start] ?? text[start] ?? '')
      )
        start--;
      let suffix = 0;
      while (
        suffix < before.length - start &&
        suffix < text.length - start &&
        before[before.length - 1 - suffix] === text[text.length - 1 - suffix]
      )
        suffix++;
      if (suffix > 0 && /[\uDC00-\uDFFF]/.test(before[before.length - suffix]!))
        suffix--;
      const inserted = text.slice(start, text.length - suffix);
      const from: PlainPos = { elementId: id, offset: start };
      const to: PlainPos = { elementId: id, offset: before.length - suffix };
      // A return from the soft keyboard arrives as an inserted newline: apply any text before it, then split.
      if (inserted.includes('\n')) {
        const textPart = inserted.slice(0, inserted.indexOf('\n'));
        if (textPart)
          controller.replaceRange(from, to, textPart, 'local-command');
        else selRef.current = { id, start, end: before.length - suffix };
        controller.enter();
        return;
      }
      controller.replaceRange(from, to, inserted);
    },
    [controller]
  );

  const onSelectionChange = useCallback(
    (id: string, sel: { start: number; end: number }) => {
      selRef.current = { id, start: sel.start, end: sel.end };
      const store = getSelectionStore(hostRef.current);
      store.set({
        anchor: { elementId: id, offset: sel.start },
        head: { elementId: id, offset: sel.end },
      });
      hostRef.current.noteCaret?.(id);
    },
    []
  );

  const onKeyPress = useCallback(
    (id: string, key: string) => {
      if (readOnlyRef.current) return;
      if (key === 'Backspace') {
        // Backspace at the very start of a block leaves its text unchanged (so onChangeText never fires): it joins
        // this block with the previous one. Every other backspace is an ordinary text change handled there.
        const s = selRef.current;
        if (s && s.id === id && s.start === 0 && s.end === 0)
          controller.deleteBackward('char');
        return;
      }
      if (key === 'Tab') controller.tab('forward');
    },
    [controller]
  );

  const onFocus = useCallback((id: string) => {
    const s = selRef.current;
    if (!s || s.id !== id) selRef.current = { id, start: 0, end: 0 };
  }, []);

  const model = host.model;
  const geo = pageGeometry(model);
  const elements = model.elements();

  // Auto scene numbers for the left gutter, only while scene numbering is enabled in the template.
  const sceneNums = useMemo(() => {
    const out = new Map<string, string>();
    const t = model.template();
    if (!t.styles.some(st => st.id === t.sceneNumbering.styleId)) return out;
    if (!resolveStyle(t, t.sceneNumbering.styleId).numbering?.enabled)
      return out;
    for (const [id, a] of assignNumbers(model).labels) {
      if (model.element(id)?.role === 'sceneHeading' && a.label.custom !== '')
        out.set(String(id), formatNumberLabel(a.label));
    }
    return out;
    // `elements` ticks on edits; the body reads `model` imperatively.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, elements]);

  // "(CONT'D)" after a cue when the same character speaks again in the scene; shown, not stored.
  const contd = useMemo(() => {
    const out = new Set<string>();
    const t = model.template();
    if (!t.pagination.automaticContinueds.enabled || !t.continueds.cont)
      return out;
    try {
      for (const [id, c] of contextPass(model, t as never, assignNumbers(model))
        .contexts)
        if (c.autoContinued) out.add(String(id));
    } catch {
      // a template the layout cannot read: no marks, the editor still works
    }
    return out;
    // `elements` ticks on edits; the body reads `model` imperatively.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, elements]);
  const contdText = model.template().continueds.cont;

  // Open comments per element: drives the per-element tint.
  const commentCounts = useMemo(() => {
    const rangeHost = new Map<string, string>();
    for (const el of elements)
      for (const run of el.text.runs)
        for (const k of Object.keys(run.attrs))
          if (k.startsWith('n:')) rangeHost.set(k.slice(2), String(el.id));
    const counts = new Map<string, number>();
    for (const n of model.notes()) {
      if (n.status === 'rejected' || n.status === 'completed') continue;
      const elId =
        n.anchor.kind === 'element' || n.anchor.kind === 'scene'
          ? String(n.anchor.elementId)
          : n.anchor.kind === 'range'
            ? rangeHost.get(String(n.id))
            : undefined;
      if (elId) counts.set(elId, (counts.get(elId) ?? 0) + 1);
    }
    return counts;
  }, [model, elements]);

  const only = elements.length === 1;
  const revState = model.revisionState();
  const revKey = `${revState.display}:${revState.sets.length}`;
  const width = geo.textWidthIn * pxPerIn;

  return (
    <ScrollView
      style={[styles.container, style]}
      keyboardShouldPersistTaps='handled'
    >
      <View style={[styles.content, { width }]}>
        {elements.length === 0 ? (
          // Empty document: a bare input that creates the first element on the first keystroke (controller.insertText).
          <TextInput
            style={{
              padding: 0,
              fontSize: (12 / 72) * pxPerIn,
              fontFamily: 'Courier Prime',
            }}
            editable={!readOnly}
            multiline
            scrollEnabled={false}
            placeholder={placeholder}
            placeholderTextColor='#9ca3af'
            autoCapitalize='none'
            autoCorrect={false}
            onChangeText={t => onChangeText('__placeholder__', t)}
          />
        ) : (
          elements.map(v => {
            const id = String(v.id);
            return (
              <ElementBlock
                key={id}
                model={model}
                id={id}
                vkey={`${model.textVersion(v.id)}.${model.attrsVersion(v.id)}.${epoch.current}.${revKey}`}
                linesPerInch={geo.linesPerInch}
                pxPerIn={pxPerIn}
                readOnly={readOnly}
                spellCheck={spellCheck && !readOnly}
                spellingPolicy={spellingPolicy}
                sceneNum={sceneNums.get(id) ?? null}
                contd={contd.has(id) ? contdText : null}
                hasNote={commentCounts.has(id)}
                caret={
                  caret && caret.id === id
                    ? { start: caret.start, end: caret.end }
                    : null
                }
                {...(only ? { placeholder } : {})}
                registerInput={registerInput}
                onChangeText={onChangeText}
                onSelectionChange={onSelectionChange}
                onKeyPress={onKeyPress}
                onFocus={onFocus}
              />
            );
          })
        )}
      </View>
    </ScrollView>
  );
}
