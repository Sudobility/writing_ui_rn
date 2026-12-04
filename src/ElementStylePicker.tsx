import { useMemo } from 'react';
import {
  ScrollView,
  Text,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { resolveStyle } from '@sudobility/writing_core';
import { wuiDebug } from './debug';
import type { ScriptEditorHost } from './host';
import { getSelectionStore, useEditorSelection } from './selection-store';

export interface ElementStylePickerProps {
  host: ScriptEditorHost;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0 },
  content: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
    flexDirection: 'row',
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  chipActive: { backgroundColor: '#111827', borderColor: '#111827' },
  chipDisabled: { opacity: 0.4 },
  label: { fontSize: 12, color: '#334155' },
  labelActive: { color: '#ffffff' },
});

/** A style's column (§16): 1 or 2 in AV / BBC templates; 0 otherwise. */
function columnOf(
  template: ReturnType<ScriptEditorHost['model']['template']>,
  styleId: string
): 0 | 1 | 2 {
  try {
    return resolveStyle(template, styleId as never).column;
  } catch {
    return 0;
  }
}

/** Lists the template's styles, shows the current element's style and applies a choice to the selected element(s). */
export function ElementStylePicker({
  host,
  disabled,
  style,
}: ElementStylePickerProps) {
  const selection = useEditorSelection(host);
  const model = host.model;
  const template = model.template();
  const pickable = template.styles.filter(
    s => (s.role as string) !== 'root' && s.id !== template.defaults.root
  );

  const ids = useMemo(() => {
    if (!selection) return [];
    const a = model.indexOf(selection.anchor.elementId as never);
    const b = model.indexOf(selection.head.elementId as never);
    if (a < 0 || b < 0) return [];
    return model
      .elements({ from: Math.min(a, b), to: Math.max(a, b) + 1 })
      .map(e => e.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, model, model.elementCount()]);

  const current = new Set(ids.map(id => String(model.element(id)?.style)));
  const value = current.size === 1 ? [...current][0] : '';
  const inert = disabled || ids.length === 0;

  const apply = (styleId: string) => {
    wuiDebug('picker-change', { styleId, ids: ids.map(String) });
    if (!styleId || ids.length === 0) return;
    const store = getSelectionStore(host);
    // Through the editor when one is mounted, so a parenthetical gets (and loses) its parentheses and the caret is
    // put between them; on its own otherwise.
    store.focusEditor?.();
    if (!store.applyStyle?.(styleId))
      host.execute(
        [{ id: 'element.setStyle', params: { elements: ids, style: styleId } }],
        { kind: 'local-command' }
      );
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.bar, style]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps='always'
    >
      {pickable.map(s => {
        const active = value === String(s.id);
        const col = columnOf(template, String(s.id));
        return (
          <Pressable
            key={String(s.id)}
            disabled={inert}
            onPress={() => apply(String(s.id))}
            style={[
              styles.chip,
              active ? styles.chipActive : null,
              inert ? styles.chipDisabled : null,
            ]}
            accessibilityLabel={`Set style ${s.name}`}
          >
            <Text style={[styles.label, active ? styles.labelActive : null]}>
              {s.name}
              {col ? ` · col ${col}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
