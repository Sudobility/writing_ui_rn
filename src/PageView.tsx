import { memo, useCallback } from 'react';
import {
  ScrollView,
  View,
  Text,
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import type {
  DocDecoration,
  DocLine,
  DocPage,
  GlyphRun,
} from '@sudobility/writing_core';
import { DEFAULT_PX_PER_IN, emuToIn } from './geometry';
import type { ScriptEditorHost } from './host';
import { useLayout, type UseLayoutResult } from './useLayout';

export interface PageViewProps {
  host: ScriptEditorHost;
  /** A line was tapped: the element it belongs to and the best-guess plain-text offset in it. */
  onRequestEdit?(elementId: string, offset: number): void;
  /** An already-running layout (so the app can share one with its page counter). Omit and the view runs its own. */
  layout?: UseLayoutResult;
  /** EMU→dp scale (zoom). Default 96 dp/in. */
  pxPerIn?: number;
  style?: StyleProp<ViewStyle>;
}

const FAMILY_RN: Record<string, string | undefined> = {
  'courier-prime': 'Courier Prime',
  carlito: 'Carlito',
  caladea: 'Caladea',
  gelasio: 'Gelasio',
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#e5e7eb' },
  content: { alignItems: 'center', paddingVertical: 16 },
  sheet: {
    backgroundColor: '#ffffff',
    marginBottom: 16,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  band: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 6 },
  line: { position: 'absolute' },
  run: { position: 'absolute', top: 0 },
  note: { padding: 16, color: '#6b7280' },
});

function runStyle(run: GlyphRun, lineX: number, pxPerIn: number): TextStyle {
  const [family = '', style = ''] = run.faceId.split(':');
  const underline = run.style.underline !== 'none';
  const strike = run.style.strike;
  const st: TextStyle = {
    position: 'absolute',
    left: emuToIn(run.x - lineX) * pxPerIn,
    top: 0,
    fontSize: emuToIn(run.sizeEmu) * pxPerIn,
    fontWeight: /bold/.test(style) || run.synthBold ? 'bold' : 'normal',
    fontStyle: /italic/.test(style) || run.synthItalic ? 'italic' : 'normal',
    textDecorationLine:
      underline && strike
        ? 'underline line-through'
        : underline
          ? 'underline'
          : strike
            ? 'line-through'
            : 'none',
  };
  const fam = FAMILY_RN[family];
  if (fam) st.fontFamily = fam;
  if (run.style.color && run.style.color !== '#000000')
    st.color = run.style.color;
  if (run.style.background) st.backgroundColor = run.style.background;
  return st;
}

const QUARTER_IN_EMU = 914400 / 4;

function lineBox(line: DocLine | DocDecoration, pxPerIn: number): ViewStyle {
  return {
    left: emuToIn(line.x) * pxPerIn,
    top: emuToIn(line.y) * pxPerIn,
    width: emuToIn(Math.max(line.width, QUARTER_IN_EMU)) * pxPerIn,
    height: emuToIn(line.pitch) * pxPerIn,
  };
}

function Runs({
  runs,
  x,
  pxPerIn,
}: {
  runs: readonly GlyphRun[];
  x: number;
  pxPerIn: number;
}) {
  return (
    <>
      {runs.map((r, i) => (
        <Text key={i} style={runStyle(r, x, pxPerIn)} numberOfLines={1}>
          {r.text}
        </Text>
      ))}
    </>
  );
}

const Line = memo(function Line({
  line,
  pxPerIn,
  onRequestEdit,
}: {
  line: DocLine;
  pxPerIn: number;
  onRequestEdit?: (id: string, offset: number) => void;
}) {
  const chars = line.runs.reduce((n, r) => n + r.text.length, 0);
  const last = line.runs[line.runs.length - 1];
  const extentIn = last ? emuToIn(last.x + last.width - line.x) : 0;
  const onPress = useCallback(
    (e: GestureResponderEvent) => {
      if (!onRequestEdit) return;
      const px = e.nativeEvent.locationX;
      const perChar = chars > 0 ? (extentIn * pxPerIn) / chars : 0;
      const col = perChar > 0 ? Math.round(px / perChar) : 0;
      onRequestEdit(
        line.elementId,
        line.sourceStart +
          Math.max(0, Math.min(line.sourceEnd - line.sourceStart, col))
      );
    },
    [onRequestEdit, chars, extentIn, pxPerIn, line]
  );
  return (
    <Pressable style={[styles.line, lineBox(line, pxPerIn)]} onPress={onPress}>
      <Runs runs={line.runs} x={line.x} pxPerIn={pxPerIn} />
      {line.revisionMark ? (
        <Text
          style={{
            position: 'absolute',
            left: emuToIn(line.revisionMark.x - line.x) * pxPerIn,
            color: line.revisionMark.color,
          }}
        >
          {line.revisionMark.text}
        </Text>
      ) : null}
    </Pressable>
  );
});

const StaticLine = memo(function StaticLine({
  line,
  pxPerIn,
}: {
  line: DocLine;
  pxPerIn: number;
}) {
  return (
    <View style={[styles.line, lineBox(line, pxPerIn)]} pointerEvents='none'>
      <Runs runs={line.runs} x={line.x} pxPerIn={pxPerIn} />
    </View>
  );
});

const Deco = memo(function Deco({
  d,
  pxPerIn,
}: {
  d: DocDecoration;
  pxPerIn: number;
}) {
  return (
    <View style={[styles.line, lineBox(d, pxPerIn)]} pointerEvents='none'>
      <Runs runs={d.runs} x={d.x} pxPerIn={pxPerIn} />
    </View>
  );
});

const Sheet = memo(function Sheet({
  page,
  width,
  height,
  pxPerIn,
  onRequestEdit,
}: {
  page: DocPage;
  width: number;
  height: number;
  pxPerIn: number;
  onRequestEdit?: (id: string, offset: number) => void;
}) {
  const title = page.kind === 'title';
  return (
    <View
      style={[
        styles.sheet,
        { width: emuToIn(width) * pxPerIn, height: emuToIn(height) * pxPerIn },
      ]}
    >
      {page.pageColor ? (
        <View style={[styles.band, { backgroundColor: page.pageColor }]} />
      ) : null}
      {page.decorations.map((d, i) => (
        <Deco
          key={`${d.kind}:${d.slot}:${d.elementId ?? ''}:${i}`}
          d={d}
          pxPerIn={pxPerIn}
        />
      ))}
      {page.lines.map((l, i) =>
        title || l.kind !== 'text' ? (
          <StaticLine
            key={`${l.kind}:${l.elementId}:${l.lineIndexInElement}:${i}`}
            line={l}
            pxPerIn={pxPerIn}
          />
        ) : (
          <Line
            key={`${l.elementId}:${l.lineIndexInElement}:${i}`}
            line={l}
            pxPerIn={pxPerIn}
            onRequestEdit={onRequestEdit}
          />
        )
      )}
    </View>
  );
});

/** Read-only paginated view: the layout engine's pages drawn as white sheets, every line at the engine's x/y. */
export function PageView({
  host,
  onRequestEdit,
  layout,
  pxPerIn = DEFAULT_PX_PER_IN,
  style,
}: PageViewProps) {
  const own = useLayout(host, { enabled: !layout });
  const { layout: doc, status, error } = layout ?? own;

  return (
    <ScrollView
      style={[styles.root, style]}
      contentContainerStyle={styles.content}
    >
      {!doc && status !== 'error' ? (
        <Text style={styles.note}>Laying out pages…</Text>
      ) : null}
      {status === 'error' ? (
        <Text style={styles.note}>
          Could not lay out the document{error ? `: ${error.message}` : ''}
        </Text>
      ) : null}
      {doc?.titlePages.map(p => (
        <Sheet
          key={`title-${p.index}`}
          page={p}
          width={doc.pageSize.width}
          height={doc.pageSize.height}
          pxPerIn={pxPerIn}
          onRequestEdit={onRequestEdit}
        />
      ))}
      {doc?.pages.map(p => (
        <Sheet
          key={p.index}
          page={p}
          width={doc.pageSize.width}
          height={doc.pageSize.height}
          pxPerIn={pxPerIn}
          onRequestEdit={onRequestEdit}
        />
      ))}
    </ScrollView>
  );
}
