import {
  registerBuiltinCommands,
  type BatchResult,
  type CommandInvocation,
  type DocumentModel,
  type ElementView,
  type WireDocPos,
} from '@sudobility/writing_core';
import { plainToYIndex } from './dom-positions';
import { wuiDebug } from './debug';
import { classifyPastedText, styleForRole } from './paste-classify';
import {
  collectSelection,
  styleFor,
  toHtml,
  toPlainText,
  type ClipElement,
  type ClipPayload,
} from './clipboard';
import { nextStyle } from './style-cycle';
import { EMPTY_PARENS, beforeClosingParen, styleChange } from './parenthetical';
import type { PlainPos, ScriptEditorHost } from './host';

registerBuiltinCommands();

/** A selection in model coordinates. The ScriptEditor maps its `<TextInput>` selection to and from this. */
export interface InputSelection {
  anchor: PlainPos;
  head: PlainPos;
}

/** Serialized clipboard flavours for the three carriers (plain text, HTML with embedded JSON, custom MIME JSON). */
export interface ClipboardWrite {
  plain: string;
  html: string;
  custom: string;
}

export interface InputEnv {
  host: () => ScriptEditorHost;
  readOnly: () => boolean;
  /** The current selection in model coordinates, or null. */
  selection: () => InputSelection | null;
  /** Where the caret goes once React has re-rendered from the model. `null` clears it. */
  setCaret: (anchor: PlainPos | null, head?: PlainPos) => void;
  /** An element's type was changed from the keyboard (Tab, Cmd/Ctrl+number): the editor shows the type at the caret. */
  typeChanged?: (elementId: string) => void;
}

type Order = { from: PlainPos; to: PlainPos; collapsed: boolean };

let gestureCounter = 0;
const newGroup = () => `g${++gestureCounter}`;

const embedAts = (view: ElementView | undefined): number[] =>
  view ? view.text.embeds.map(e => e.at) : [];
const plainLen = (view: ElementView | undefined): number =>
  view?.text.plain.length ?? 0;

/**
 * Turns native editor gestures (typing, Enter, Tab, delete, paste, marks, undo/redo) into `writing_core`
 * commands — the native mirror of writing_ui's input controller. The command-building logic is identical to the
 * web editor; only the event sourcing differs: the ScriptEditor feeds it a model-coordinate selection and calls
 * these methods from `<TextInput>` events, and the caret is handed to `env.setCaret` for after the re-render.
 */
export function createInputController(env: InputEnv) {
  const model = (): DocumentModel => env.host().model;

  const toWire = (p: PlainPos): WireDocPos => ({
    elementId: p.elementId as never,
    offset: plainToYIndex(
      embedAts(model().element(p.elementId as never)),
      p.offset
    ),
  });
  const range = (from: PlainPos, to: PlainPos) => ({
    anchor: toWire(from),
    head: toWire(to),
  });

  function order(sel: InputSelection): Order {
    const m = model();
    const ia = m.indexOf(sel.anchor.elementId as never);
    const ib = m.indexOf(sel.head.elementId as never);
    const anchorFirst =
      ia < ib || (ia === ib && sel.anchor.offset <= sel.head.offset);
    const [from, to] = anchorFirst
      ? [sel.anchor, sel.head]
      : [sel.head, sel.anchor];
    return {
      from,
      to,
      collapsed: from.elementId === to.elementId && from.offset === to.offset,
    };
  }

  function exec(
    cmds: CommandInvocation[],
    kind: 'local-typing' | 'local-command',
    groupKey?: string
  ): BatchResult {
    wuiDebug('exec', { cmds: cmds.map(c => c.id), kind });
    return env
      .host()
      .execute(cmds, { kind, ...(groupKey ? { groupKey } : {}) });
  }

  /** Current selection, creating the first element when the document is empty. */
  function selection(): InputSelection | null {
    if (model().elementCount() === 0) {
      const t = model().template();
      const res = exec(
        [{ id: 'element.insert', params: { style: t.defaults.firstElement } }],
        'local-command'
      );
      const id = res.ok ? res.effects.inserted[0] : undefined;
      if (!id) return null;
      const p = { elementId: id, offset: 0 };
      return { anchor: p, head: p };
    }
    return env.selection();
  }

  /** Where the caret lands after `text.deleteRange`/`replaceRange` over `from..to`. */
  function survivor(from: PlainPos, to: PlainPos): PlainPos | null {
    const m = model();
    if (m.element(from.elementId as never))
      return { elementId: from.elementId, offset: from.offset };
    if (m.element(to.elementId as never))
      return { elementId: to.elementId, offset: 0 };
    return null;
  }

  function deleteSelection(
    o: Order,
    group: string
  ): PlainPos | null | undefined {
    const res = exec(
      [{ id: 'text.deleteRange', params: { range: range(o.from, o.to) } }],
      'local-command',
      group
    );
    if (!res.ok) return undefined;
    return survivor(o.from, o.to);
  }

  function insertText(
    text: string,
    kind: 'local-typing' | 'local-command' = 'local-typing'
  ): void {
    if (!text) return;
    const sel = selection();
    if (!sel) return;
    const o = order(sel);
    let res: BatchResult;
    if (o.collapsed)
      res = exec(
        [{ id: 'text.insert', params: { at: toWire(o.from), text } }],
        kind
      );
    else
      res = exec(
        [
          {
            id: 'text.replaceRange',
            params: { range: range(o.from, o.to), text },
          },
        ],
        'local-command'
      );
    if (!res.ok) return;
    const base =
      o.collapsed || model().element(o.from.elementId as never)
        ? o.from
        : { elementId: o.to.elementId, offset: 0 };
    env.setCaret({
      elementId: base.elementId,
      offset: base.offset + text.length,
    });
  }

  /** Replace an explicit model range with text (used by the ScriptEditor's `onChangeText` diff). */
  function replaceRange(
    from: PlainPos,
    to: PlainPos,
    text: string,
    kind: 'local-typing' | 'local-command' = 'local-typing'
  ): void {
    const collapsed =
      from.elementId === to.elementId && from.offset === to.offset;
    let res: BatchResult;
    if (collapsed && text)
      res = exec(
        [{ id: 'text.insert', params: { at: toWire(from), text } }],
        kind
      );
    else if (collapsed) return;
    else
      res = exec(
        [{ id: 'text.replaceRange', params: { range: range(from, to), text } }],
        text ? kind : 'local-command'
      );
    if (!res.ok) return;
    env.setCaret({
      elementId: from.elementId,
      offset: from.offset + text.length,
    });
  }

  function enter(): void {
    const sel = selection();
    if (!sel) return;
    const o = order(sel);
    const group = newGroup();
    let at = o.from;
    if (!o.collapsed) {
      const s = deleteSelection(o, group);
      if (s === undefined) return;
      if (s === null) return env.setCaret(null);
      at = s;
    }
    // Inside "(quietly|)": Enter finishes the parenthetical, it does not cut its closing parenthesis off.
    if (beforeClosingParen(model(), at))
      at = { elementId: at.elementId, offset: at.offset + 1 };
    const res = exec(
      [{ id: 'element.split', params: { at: toWire(at) } }],
      'local-command',
      group
    );
    if (!res.ok) return void (o.collapsed || env.setCaret(at));
    const r = res.results[0];
    const head = r && r.ok ? r.selection?.head : undefined;
    if (!head) return env.setCaret(at);
    // A new line that the template made a parenthetical starts with its pair of parentheses too.
    const made = model().element(head.elementId as never);
    if (made && made.role === 'parenthetical' && made.text.plain === '') {
      const ins = exec(
        [
          {
            id: 'text.insert',
            params: {
              at: toWire({ elementId: head.elementId, offset: 0 }),
              text: EMPTY_PARENS,
            },
          },
        ],
        'local-command',
        group
      );
      if (ins.ok) return env.setCaret({ elementId: head.elementId, offset: 1 });
    }
    env.setCaret({ elementId: head.elementId, offset: 0 });
  }

  function deleteBackward(unit: 'char' | 'grapheme' | 'word'): void {
    const sel = selection();
    if (!sel) return;
    const o = order(sel);
    const group = newGroup();
    if (!o.collapsed) {
      const s = deleteSelection(o, group);
      if (s !== undefined) env.setCaret(s);
      return;
    }
    const m = model();
    const view = m.element(o.from.elementId as never);
    const prev = m.previous(o.from.elementId as never);
    const oldLen = plainLen(view);
    const prevLen = plainLen(prev);
    const res = exec(
      [{ id: 'text.deleteBackward', params: { at: toWire(o.from), unit } }],
      'local-typing'
    );
    if (!res.ok) return;
    if (res.effects.removed.includes(o.from.elementId)) {
      if (prev) env.setCaret({ elementId: prev.id, offset: prevLen });
      return;
    }
    if (o.from.offset === 0) return env.setCaret(o.from);
    const newLen = plainLen(model().element(o.from.elementId as never));
    env.setCaret({
      elementId: o.from.elementId,
      offset: Math.max(0, o.from.offset - (oldLen - newLen)),
    });
  }

  function deleteForward(unit: 'char' | 'grapheme' | 'word'): void {
    const sel = selection();
    if (!sel) return;
    const o = order(sel);
    if (!o.collapsed) {
      const s = deleteSelection(o, newGroup());
      if (s !== undefined) env.setCaret(s);
      return;
    }
    const res = exec(
      [{ id: 'text.deleteForward', params: { at: toWire(o.from), unit } }],
      'local-typing'
    );
    if (res.ok) env.setCaret(o.from);
  }

  /** Cmd+Backspace / Cmd+Delete: delete to the start/end of the element. */
  function deleteToEdge(dir: 'backward' | 'forward'): void {
    const sel = selection();
    if (!sel) return;
    const o = order(sel);
    if (!o.collapsed) return void deleteSelectionAndCaret(o);
    const len = plainLen(model().element(o.from.elementId as never));
    const edge =
      dir === 'backward'
        ? { elementId: o.from.elementId, offset: 0 }
        : { elementId: o.from.elementId, offset: len };
    const [a, b] = dir === 'backward' ? [edge, o.from] : [o.from, edge];
    if (a.offset === b.offset)
      return dir === 'backward'
        ? deleteBackward('char')
        : deleteForward('char');
    const res = exec(
      [{ id: 'text.deleteRange', params: { range: range(a, b) } }],
      'local-command'
    );
    if (res.ok) env.setCaret(a);
  }

  function deleteSelectionAndCaret(o: Order): void {
    const s = deleteSelection(o, newGroup());
    if (s !== undefined) env.setCaret(s);
  }

  function paste(text: string, typed?: readonly ClipElement[]): void {
    const lines = text.split(/\r\n|\r|\n/).filter(l => l.length > 0);
    if (lines.length === 0) return;
    // Text copied from the editor inside one element is just text: it takes the type of where it lands.
    const roles = typed ? [] : classifyPastedText(text);
    const sel = selection();
    if (!sel) return;
    const o = order(sel);
    const group = newGroup();
    let at = o.from;
    if (!o.collapsed) {
      const s = deleteSelection(o, group);
      if (s === undefined) return;
      if (s === null) return;
      at = s;
    }
    // Pasting into a line that already has text adds to that line: it keeps its type.
    const intoText = plainLen(model().element(at.elementId as never)) > 0;
    const createdIds: string[] = [];
    for (const [i, line] of lines.entries()) {
      const r = exec(
        [{ id: 'text.insert', params: { at: toWire(at), text: line } }],
        'local-command',
        group
      );
      if (!r.ok) break;
      createdIds.push(at.elementId);
      at = { elementId: at.elementId, offset: at.offset + line.length };
      if (i < lines.length - 1) {
        const s = exec(
          [{ id: 'element.split', params: { at: toWire(at) } }],
          'local-command',
          group
        );
        if (!s.ok) break;
        const first = s.results[0];
        const head = first && first.ok ? first.selection?.head : undefined;
        if (head) at = { elementId: head.elementId, offset: 0 };
      }
    }
    // Tag each pasted line with a screenplay role (scene heading, character, dialogue, action, ...; see
    // paste-classify.ts) and assign the current template's matching style, overriding whatever style the
    // split's own template-flow logic (`enterAction`) picked for it.
    const styles = model().template().styles;
    for (const [i, id] of createdIds.entries()) {
      const role = roles[i];
      if (!role || (i === 0 && intoText)) continue;
      const style = styleForRole(styles, role);
      exec(
        [
          {
            id: 'element.setStyle',
            params: { elements: [id], style: style.id },
          },
        ],
        'local-command',
        group
      );
    }
    env.setCaret(at);
  }

  /**
   * Paste elements copied from the editor, each with its own type. One element (a word, a phrase, a line) is text:
   * it goes in at the caret and takes the type of where it lands. Several are elements: they are never joined to
   * the text around the caret, which is split off into elements of its own and keeps its type.
   */
  function pasteElements(payload: ClipPayload): void {
    const els = payload.elements.filter(
      (e, i, all) => e.text.length > 0 || (i > 0 && i < all.length - 1)
    );
    if (els.length === 0) return;
    if (els.length === 1)
      return paste(els[0]!.text.replace(/\r\n|\r|\n/g, ' '), [els[0]!]);
    const sel = selection();
    if (!sel) return;
    const o = order(sel);
    const group = newGroup();
    let at = o.from;
    if (!o.collapsed) {
      const s = deleteSelection(o, group);
      if (s === undefined || s === null) return;
      at = s;
    }
    const split = (p: PlainPos): PlainPos | null => {
      const r = exec(
        [{ id: 'element.split', params: { at: toWire(p) } }],
        'local-command',
        group
      );
      const first = r.ok ? r.results[0] : undefined;
      const head = first && first.ok ? first.selection?.head : undefined;
      return head ? { elementId: head.elementId, offset: 0 } : null;
    };
    const setStyleCmd = (id: string, style: string) =>
      exec(
        [{ id: 'element.setStyle', params: { elements: [id], style } }],
        'local-command',
        group
      );

    const origin = model().element(at.elementId as never);
    if (!origin) return;
    const originStyle = String(origin.style);
    const textAfter = at.offset < plainLen(origin);
    if (at.offset > 0) {
      const next = split(at); // the text before the caret stays where it is, in its own element
      if (!next) return;
      setStyleCmd(at.elementId, originStyle);
      at = next;
    }
    const styles = model().template().styles;
    let end = at;
    for (const [i, el] of els.entries()) {
      const text = el.text.replace(/\r\n|\r|\n/g, ' ');
      if (
        text &&
        !exec(
          [{ id: 'text.insert', params: { at: toWire(at), text } }],
          'local-command',
          group
        ).ok
      )
        break;
      const id = at.elementId;
      end = { elementId: id, offset: text.length };
      const last = i === els.length - 1;
      if (!last || textAfter) {
        const next = split(end);
        if (!next) break;
        at = next;
      }
      // After the split: the split's own flow may have restyled the element it left behind.
      setStyleCmd(id, String(styleFor(styles, el).id));
    }
    if (textAfter) setStyleCmd(at.elementId, originStyle); // what stood after the caret keeps its type
    env.setCaret(end);
  }

  /** What the selection holds, serialized for the clipboard (plain text, HTML carrier, custom JSON), or null. */
  function copySelection(): ClipboardWrite | null {
    const sel = env.selection();
    if (!sel) return null;
    const o = order(sel);
    if (o.collapsed) return null;
    const m = model();
    const elements: ClipElement[] = collectSelection(m, o.from, o.to);
    if (elements.length === 0) return null;
    const caps = new Map<string, boolean>();
    const ids = m.elements({
      from: m.indexOf(o.from.elementId as never),
      to: m.indexOf(o.to.elementId as never) + 1,
    });
    for (const v of ids)
      if (!caps.has(String(v.style)))
        caps.set(String(v.style), m.resolveStyle(v.id).allCaps);
    const payload: ClipPayload = { v: 1, elements };
    const plain = toPlainText(
      elements,
      style => caps.get(style) === true,
      m.meta().language
    );
    return {
      plain,
      html: toHtml(payload, plain),
      custom: JSON.stringify(payload),
    };
  }

  /** Copy, then (unless read-only) delete the selection — for a Cut gesture. Returns the serialized flavours. */
  function cutSelection(): ClipboardWrite | null {
    const out = copySelection();
    if (env.readOnly()) return out;
    const sel = env.selection();
    if (out && sel) deleteSelectionAndCaret(order(sel));
    return out;
  }

  /**
   * Take a name from the list of characters: what was typed of the cue becomes the name, in capitals (a cue is shown
   * in capitals, and stored the way it is shown). `advance` goes on to the next line, as Enter does after a cue.
   */
  function completeCue(name: string, advance: boolean): void {
    const sel = env.selection();
    if (!sel) return;
    const m = model();
    const view = m.element(sel.head.elementId as never);
    if (!view) return;
    const id = sel.head.elementId;
    const text = name.toLocaleUpperCase(m.meta().language);
    const group = newGroup();
    const res = exec(
      [
        {
          id: 'text.replaceRange',
          params: {
            range: range(
              { elementId: id, offset: 0 },
              { elementId: id, offset: plainLen(view) }
            ),
            text,
          },
        },
      ],
      'local-command',
      group
    );
    if (!res.ok) return;
    const end = { elementId: id, offset: text.length };
    if (!advance) return env.setCaret(end);
    const split = exec(
      [{ id: 'element.split', params: { at: toWire(end) } }],
      'local-command',
      group
    );
    const first = split.ok ? split.results[0] : undefined;
    const head = first && first.ok ? first.selection?.head : undefined;
    env.setCaret(head ? { elementId: head.elementId, offset: 0 } : end);
  }

  function toggleMark(mark: 'b' | 'i' | 'u'): void {
    const sel = env.selection();
    if (!sel) return;
    const o = order(sel);
    if (o.collapsed) return; // no pending-mark state yet
    const res = exec(
      [{ id: 'mark.toggle', params: { range: range(o.from, o.to), mark } }],
      'local-command'
    );
    if (res.ok) env.setCaret(sel.anchor, sel.head);
  }

  /** Undo/redo, then put the caret where the edit happened (the model does not report a caret). */
  function history(kind: 'undo' | 'redo'): void {
    const before = env.selection();
    const m0 = model();
    const view = before
      ? m0.element(before.head.elementId as never)
      : undefined;
    const oldText = view?.text.plain ?? '';
    const prev = before
      ? m0.previous(before.head.elementId as never)
      : undefined;
    const prevLen = plainLen(prev);
    const ok = kind === 'undo' ? env.host().undo() : env.host().redo();
    if (!ok || !before) return;
    const m = model();
    const now = m.element(before.head.elementId as never);
    if (!now) {
      if (prev && m.element(prev.id))
        env.setCaret({
          elementId: prev.id,
          offset: Math.min(prevLen, plainLen(m.element(prev.id))),
        });
      else env.setCaret(null);
      return;
    }
    const n = now.text.plain;
    let p = 0;
    while (p < oldText.length && p < n.length && oldText[p] === n[p]) p++;
    let s = 0;
    while (
      s < oldText.length - p &&
      s < n.length - p &&
      oldText[oldText.length - 1 - s] === n[n.length - 1 - s]
    )
      s++;
    const c = before.head.offset;
    let next: number;
    // Before the changed region: unchanged. Inside or at its edges: the end of the changed region (after the
    // re-inserted text on undo of a delete or redo of typing). After it: shifted by the length change.
    if (c < p) next = c;
    else if (c <= oldText.length - s) next = n.length - s;
    else next = c + (n.length - oldText.length);
    env.setCaret({
      elementId: now.id,
      offset: Math.max(0, Math.min(next, n.length)),
    });
  }

  /**
   * Tab / Shift+Tab: the element at the caret (every element of a selection) becomes the next / previous type in the
   * cycle (`style-cycle.ts`), whatever it holds and wherever the caret is in it. The text and the caret stay.
   */
  function tab(direction: 'forward' | 'back'): void {
    const sel = env.selection();
    if (!sel) return;
    const m = model();
    const o = order(sel);
    const head = m.element(sel.head.elementId as never);
    if (!head) return;
    const style = nextStyle(m.template(), String(head.style), direction);
    if (!style) return;
    const ids = m
      .elements({
        from: m.indexOf(o.from.elementId as never),
        to: m.indexOf(o.to.elementId as never) + 1,
      })
      .map(e => e.id);
    if (ids.length === 0) return;
    if (!setStyle(ids.map(String), String(style.id), sel)) return;
    env.typeChanged?.(sel.head.elementId);
  }

  /** Set the type of elements (see `parenthetical.ts` for what comes with it) and put the caret back, or where the change put it. */
  function setStyle(
    ids: string[],
    styleId: string,
    sel: InputSelection
  ): boolean {
    const change = styleChange(model(), ids, styleId);
    if (!exec(change.commands, 'local-command', newGroup()).ok) return false;
    const moved = change.carets.get(sel.head.elementId);
    if (moved) env.setCaret(moved);
    else env.setCaret(sel.anchor, sel.head);
    return true;
  }

  /** The type menu: the same as choosing the type from the keyboard. Returns false when there is no selection to apply it to. */
  function applyStyle(
    styleId: string,
    selectionOverride?: InputSelection | null
  ): boolean {
    const sel = selectionOverride ?? env.selection();
    if (!sel) return false;
    const m = model();
    const o = order(sel);
    const ids = m
      .elements({
        from: m.indexOf(o.from.elementId as never),
        to: m.indexOf(o.to.elementId as never) + 1,
      })
      .map(e => String(e.id));
    if (ids.length === 0 || !setStyle(ids, styleId, sel)) return false;
    env.typeChanged?.(sel.head.elementId);
    return true;
  }

  function styleShortcut(digit: number): boolean {
    const sel = env.selection();
    if (!sel) return false;
    const m = model();
    const style = m.template().styles.find(s => s.shortcut === digit);
    if (!style) return false;
    const o = order(sel);
    const from = m.indexOf(o.from.elementId as never);
    const to = m.indexOf(o.to.elementId as never);
    const ids = m.elements({ from, to: to + 1 }).map(e => e.id);
    if (ids.length === 0) return true;
    if (setStyle(ids.map(String), String(style.id), sel))
      env.typeChanged?.(sel.head.elementId);
    return true;
  }

  function insertSoftReturn(): void {
    const sel = selection();
    if (!sel) return;
    const o = order(sel);
    if (!o.collapsed) return;
    const res = exec(
      [{ id: 'text.insertSoftReturn', params: { at: toWire(o.from) } }],
      'local-typing'
    );
    if (res.ok)
      env.setCaret({ elementId: o.from.elementId, offset: o.from.offset + 1 });
  }

  return {
    insertText,
    replaceRange,
    enter,
    insertSoftReturn,
    deleteBackward,
    deleteForward,
    deleteToEdge,
    paste,
    pasteElements,
    copySelection,
    cutSelection,
    completeCue,
    toggleMark,
    history,
    tab,
    applyStyle,
    styleShortcut,
  };
}

export type InputController = ReturnType<typeof createInputController>;
