import { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { SceneView } from '@sudobility/writing_core';
import type { ScriptEditorHost } from './host';
import { useEditorSelection } from './selection-store';
import { moveScene, setSceneOmitted, setSynopsis } from './structure-ops';
import { useScenes } from './useScenes';

export interface NavigatorProps {
  host: ScriptEditorHost;
  /** Called with the scene heading's element id when a row is tapped. */
  onJumpTo?(elementId: string): void;
  /** The element the caret is in; its scene is highlighted. Defaults to the mounted editor's selection. */
  activeElementId?: string | null;
  style?: StyleProp<ViewStyle>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  empty: { padding: 16, color: '#6b7280' },
  row: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  rowActive: { backgroundColor: '#eef2ff' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  num: { fontSize: 11, color: '#9ca3af', minWidth: 22 },
  heading: { flex: 1, fontSize: 13, fontWeight: '600', color: '#111827' },
  omittedTag: { fontSize: 10, color: '#b91c1c', fontWeight: '700' },
  omittedRow: { opacity: 0.55 },
  btn: { paddingHorizontal: 6, paddingVertical: 2 },
  btnText: { fontSize: 14, color: '#6b7280' },
  synopsis: { marginTop: 2, fontSize: 12, color: '#4b5563' },
  synopsisEmpty: { color: '#9ca3af', fontStyle: 'italic' },
  synopsisInput: {
    marginTop: 2,
    fontSize: 12,
    color: '#111827',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
});

interface RowProps {
  id: string;
  label: string;
  heading: string;
  synopsis: string;
  omitted: boolean;
  color: string | null;
  active: boolean;
  canUp: boolean;
  canDown: boolean;
  onJump(id: string): void;
  onSynopsis(id: string, value: string): void;
  onToggleOmit(id: string, omitted: boolean): void;
  onMove(id: string, dir: 'up' | 'down'): void;
}

const Row = memo(function Row(p: RowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const start = () => {
    setDraft(p.synopsis);
    setEditing(true);
  };
  const commit = () => {
    setEditing(false);
    if (draft !== p.synopsis) p.onSynopsis(p.id, draft);
  };
  return (
    <Pressable
      onPress={() => p.onJump(p.id)}
      style={[
        styles.row,
        p.active ? styles.rowActive : null,
        p.omitted ? styles.omittedRow : null,
        p.color ? { borderLeftColor: p.color } : null,
      ]}
    >
      <View style={styles.head}>
        <Text style={styles.num}>{p.label}</Text>
        <Text style={styles.heading} numberOfLines={1}>
          {p.heading || '(untitled scene)'}
        </Text>
        {p.omitted ? <Text style={styles.omittedTag}>OMITTED</Text> : null}
        <Pressable
          disabled={!p.canUp}
          style={styles.btn}
          onPress={() => p.onMove(p.id, 'up')}
          accessibilityLabel='Move scene up'
        >
          <Text style={[styles.btnText, !p.canUp ? { opacity: 0.3 } : null]}>
            ↑
          </Text>
        </Pressable>
        <Pressable
          disabled={!p.canDown}
          style={styles.btn}
          onPress={() => p.onMove(p.id, 'down')}
          accessibilityLabel='Move scene down'
        >
          <Text style={[styles.btnText, !p.canDown ? { opacity: 0.3 } : null]}>
            ↓
          </Text>
        </Pressable>
        <Pressable
          style={styles.btn}
          onPress={() => p.onToggleOmit(p.id, p.omitted)}
          accessibilityLabel={p.omitted ? 'Restore scene' : 'Omit scene'}
        >
          <Text style={styles.btnText}>{p.omitted ? '⟲' : '⋯'}</Text>
        </Pressable>
      </View>
      {editing ? (
        <TextInput
          style={styles.synopsisInput}
          accessibilityLabel='Synopsis'
          autoFocus
          value={draft}
          onChangeText={setDraft}
          onBlur={commit}
          onSubmitEditing={commit}
        />
      ) : (
        <Pressable onPress={start}>
          <Text
            style={[styles.synopsis, p.synopsis ? null : styles.synopsisEmpty]}
          >
            {p.synopsis || 'Add synopsis'}
          </Text>
        </Pressable>
      )}
    </Pressable>
  );
});

/**
 * Scrollable scene list: number, heading, synopsis; tap to jump, tap a synopsis to edit, omit/restore, and move a
 * scene up/down. (The web editor reorders by drag; RN uses move buttons — same `moveScene` command.)
 */
export function Navigator({
  host,
  onJumpTo,
  activeElementId,
  style,
}: NavigatorProps) {
  const scenes = useScenes(host);
  const selection = useEditorSelection(host);
  const activeEl =
    activeElementId !== undefined
      ? activeElementId
      : (selection?.head.elementId ?? null);
  const activeId = useMemo(
    () =>
      activeEl ? (host.model.sceneOf(activeEl as never)?.id ?? null) : null,
    // `scenes` ticks when the document's scenes change; the body reads host.model imperatively.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [host, activeEl, scenes]
  );

  const hostRef = useRef(host);
  hostRef.current = host;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;

  const onJump = useCallback((id: string) => onJumpTo?.(id), [onJumpTo]);
  const onSynopsis = useCallback(
    (id: string, v: string) => void setSynopsis(hostRef.current, id, v),
    []
  );
  const onToggleOmit = useCallback(
    (id: string, omitted: boolean) =>
      setSceneOmitted(hostRef.current, id, !omitted),
    []
  );
  const onMove = useCallback((id: string, dir: 'up' | 'down') => {
    const list = scenesRef.current;
    const i = list.findIndex(s => s.id === id);
    if (i < 0) return;
    if (dir === 'up' && i > 0)
      moveScene(hostRef.current, id, { before: list[i - 1]!.id });
    else if (dir === 'down' && i + 1 < list.length)
      moveScene(hostRef.current, id, { after: list[i + 1]!.id });
  }, []);

  return (
    <ScrollView
      style={[styles.root, style]}
      accessibilityLabel='Scene navigator'
    >
      {scenes.length === 0 ? (
        <Text style={styles.empty}>No scenes yet.</Text>
      ) : (
        scenes.map((s: SceneView, i) => (
          <Row
            key={s.id}
            id={s.id}
            label={s.number ?? (s.index >= 0 ? String(s.index + 1) : '')}
            heading={s.headingText}
            synopsis={s.synopsis.plain}
            omitted={s.omitted}
            color={s.color}
            active={s.id === activeId}
            canUp={i > 0}
            canDown={i + 1 < scenes.length}
            onJump={onJump}
            onSynopsis={onSynopsis}
            onToggleOmit={onToggleOmit}
            onMove={onMove}
          />
        ))
      )}
    </ScrollView>
  );
}
