import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { ScriptEditorHost } from './host';
import { defaultSpellingPolicy } from './spelling';
import {
  appendScene,
  moveScene,
  setHeadingText,
  setSynopsis,
} from './structure-ops';
import { useScenes } from './useScenes';

export interface IndexCardsProps {
  host: ScriptEditorHost;
  /** Cards per row, 1..9 (default 4). */
  cardsAcross?: number;
  /** Tap the body of a card (not its editable fields) to open its scene. */
  onOpenScene?(elementId: string): void;
  style?: StyleProp<ViewStyle>;
}

const clampAcross = (n: number | undefined) =>
  Math.min(9, Math.max(1, Math.round(n ?? 4)));

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  barLabel: { fontSize: 12, color: '#4b5563' },
  stepBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#f1f5f9',
    borderRadius: 4,
  },
  stepText: { fontSize: 14, color: '#334155' },
  count: { fontSize: 12, color: '#9ca3af', flex: 1 },
  addBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#111827',
    borderRadius: 6,
  },
  addText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 6 },
  cardWrap: { padding: 6 },
  card: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderTopWidth: 3,
    borderTopColor: '#cbd5e1',
    borderRadius: 6,
    backgroundColor: '#fff',
    padding: 8,
    minHeight: 120,
  },
  cardOmitted: { opacity: 0.55 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  num: { fontSize: 11, color: '#9ca3af', flex: 1 },
  omitTag: { fontSize: 10, color: '#b91c1c', fontWeight: '700' },
  moveBtn: { paddingHorizontal: 4 },
  moveText: { fontSize: 13, color: '#6b7280' },
  heading: {
    fontSize: 13,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 4,
  },
  synopsis: { fontSize: 12, color: '#4b5563' },
  empty: { color: '#9ca3af', fontStyle: 'italic' },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
    marginBottom: 4,
    fontSize: 12,
    color: '#111827',
  },
});

interface CardProps {
  id: string;
  label: string;
  heading: string;
  headingSpellCheck: boolean;
  synopsis: string;
  omitted: boolean;
  color: string | null;
  autoEdit: boolean;
  canPrev: boolean;
  canNext: boolean;
  widthPct: DimensionValue;
  onOpen(id: string): void;
  onHeading(id: string, value: string): void;
  onSynopsis(id: string, value: string): void;
  onAutoEditDone(id: string): void;
  onMove(id: string, dir: 'prev' | 'next'): void;
}

const Card = memo(function Card(p: CardProps) {
  const [field, setField] = useState<'heading' | 'synopsis' | null>(
    p.autoEdit ? 'heading' : null
  );
  const [draft, setDraft] = useState(p.autoEdit ? p.heading : '');
  const begin = (f: 'heading' | 'synopsis') => {
    setDraft(f === 'heading' ? p.heading : p.synopsis);
    setField(f);
  };
  const commit = () => {
    const f = field;
    setField(null);
    if (p.autoEdit) p.onAutoEditDone(p.id);
    if (f === 'heading' && draft !== p.heading) p.onHeading(p.id, draft);
    if (f === 'synopsis' && draft !== p.synopsis) p.onSynopsis(p.id, draft);
  };
  return (
    <View style={[styles.cardWrap, { width: p.widthPct }]}>
      <Pressable
        style={[
          styles.card,
          p.omitted ? styles.cardOmitted : null,
          p.color ? { borderTopColor: p.color } : null,
        ]}
        onPress={() => p.onOpen(p.id)}
      >
        <View style={styles.top}>
          <Text style={styles.num}>{p.label}</Text>
          {p.omitted ? <Text style={styles.omitTag}>OMITTED</Text> : null}
          <Pressable
            disabled={!p.canPrev}
            style={styles.moveBtn}
            onPress={() => p.onMove(p.id, 'prev')}
            accessibilityLabel='Move scene earlier'
          >
            <Text
              style={[styles.moveText, !p.canPrev ? { opacity: 0.3 } : null]}
            >
              ◀
            </Text>
          </Pressable>
          <Pressable
            disabled={!p.canNext}
            style={styles.moveBtn}
            onPress={() => p.onMove(p.id, 'next')}
            accessibilityLabel='Move scene later'
          >
            <Text
              style={[styles.moveText, !p.canNext ? { opacity: 0.3 } : null]}
            >
              ▶
            </Text>
          </Pressable>
        </View>
        {field === 'heading' ? (
          <TextInput
            style={styles.input}
            accessibilityLabel='Scene heading'
            autoFocus
            spellCheck={p.headingSpellCheck}
            value={draft}
            onChangeText={setDraft}
            onBlur={commit}
            onSubmitEditing={commit}
          />
        ) : (
          <Pressable onPress={() => begin('heading')}>
            <Text style={styles.heading} numberOfLines={2}>
              {p.heading || '(untitled scene)'}
            </Text>
          </Pressable>
        )}
        {field === 'synopsis' ? (
          <TextInput
            style={[styles.input, { minHeight: 64 }]}
            accessibilityLabel='Synopsis'
            autoFocus
            multiline
            value={draft}
            onChangeText={setDraft}
            onBlur={commit}
          />
        ) : (
          <Pressable onPress={() => begin('synopsis')}>
            <Text style={[styles.synopsis, p.synopsis ? null : styles.empty]}>
              {p.synopsis || 'Add synopsis'}
            </Text>
          </Pressable>
        )}
      </Pressable>
    </View>
  );
});

/** A grid of scene cards: number, heading, synopsis; inline edit, move earlier/later, "Add card" appends a scene. */
export function IndexCards({
  host,
  cardsAcross = 4,
  onOpenScene,
  style,
}: IndexCardsProps) {
  const scenes = useScenes(host);
  const [across, setAcross] = useState(() => clampAcross(cardsAcross));
  useEffect(() => setAcross(clampAcross(cardsAcross)), [cardsAcross]);
  const [autoEditId, setAutoEditId] = useState<string | null>(null);
  const hostRef = useRef(host);
  hostRef.current = host;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;

  const onOpen = useCallback((id: string) => onOpenScene?.(id), [onOpenScene]);
  const onHeading = useCallback(
    (id: string, v: string) => void setHeadingText(hostRef.current, id, v),
    []
  );
  const onSynopsis = useCallback(
    (id: string, v: string) => void setSynopsis(hostRef.current, id, v),
    []
  );
  const onAutoEditDone = useCallback(
    (id: string) => setAutoEditId(cur => (cur === id ? null : cur)),
    []
  );
  const onMove = useCallback((id: string, dir: 'prev' | 'next') => {
    const list = scenesRef.current;
    const i = list.findIndex(s => s.id === id);
    if (i < 0) return;
    if (dir === 'prev' && i > 0)
      moveScene(hostRef.current, id, { before: list[i - 1]!.id });
    else if (dir === 'next' && i + 1 < list.length)
      moveScene(hostRef.current, id, { after: list[i + 1]!.id });
  }, []);
  const add = () => {
    const id = appendScene(hostRef.current);
    if (id) setAutoEditId(id);
  };

  const widthPct: DimensionValue = `${100 / across}%`;

  return (
    <View style={[styles.root, style]} accessibilityLabel='Index cards'>
      <View style={styles.bar}>
        <Text style={styles.barLabel}>Cards across</Text>
        <Pressable
          style={styles.stepBtn}
          onPress={() => setAcross(n => clampAcross(n - 1))}
          accessibilityLabel='Fewer cards across'
        >
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Text style={styles.barLabel}>{across}</Text>
        <Pressable
          style={styles.stepBtn}
          onPress={() => setAcross(n => clampAcross(n + 1))}
          accessibilityLabel='More cards across'
        >
          <Text style={styles.stepText}>＋</Text>
        </Pressable>
        <Text style={styles.count}>
          {scenes.length} {scenes.length === 1 ? 'card' : 'cards'}
        </Text>
        <Pressable
          style={styles.addBtn}
          onPress={add}
          accessibilityLabel='Add card'
        >
          <Text style={styles.addText}>Add card</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.grid}>
        {scenes.map((s, i) => {
          const heading = host.model.element(s.id as never);
          const headingSpellCheck =
            !!heading &&
            defaultSpellingPolicy.script(
              host.model.resolveStyle(heading.id).role
            );
          return (
            <Card
              key={s.id}
              id={s.id}
              label={s.number ?? (s.index >= 0 ? String(s.index + 1) : '')}
              heading={s.headingText}
              headingSpellCheck={headingSpellCheck}
              synopsis={s.synopsis.plain}
              omitted={s.omitted}
              color={s.color}
              autoEdit={autoEditId === s.id}
              canPrev={i > 0}
              canNext={i + 1 < scenes.length}
              widthPct={widthPct}
              onOpen={onOpen}
              onHeading={onHeading}
              onSynopsis={onSynopsis}
              onAutoEditDone={onAutoEditDone}
              onMove={onMove}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}
