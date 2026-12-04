import { memo } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  type NativeSyntheticEvent,
  type TextInputKeyPressEventData,
  type TextInputSelectionChangeEventData,
} from 'react-native';
import {
  elementRevisionMarks,
  type DocumentModel,
} from '@sudobility/writing_core';
import { blockLayoutStyle, blockTextStyle, firstLineIndent } from './geometry';
import { defaultSpellingPolicy, type SpellingPolicy } from './spelling';

export interface ElementBlockProps {
  model: DocumentModel;
  id: string;
  /** `(textVersion, attrsVersion, template epoch)`: the block re-renders only when this changes. */
  vkey: string;
  linesPerInch: number;
  pxPerIn: number;
  readOnly: boolean;
  placeholder?: string;
  /** Auto scene number shown in the left gutter when scene numbering is on (heading elements only). */
  sceneNum?: string | null;
  /** The continued mark shown after this cue ("(CONT'D)"), when the same character speaks again; shown, not stored. */
  contd?: string | null;
  /** This element (or scene heading) carries at least one open comment: tints the block subtly. */
  hasNote?: boolean;
  spellCheck?: boolean;
  spellingPolicy?: SpellingPolicy;
  /** A requested caret/selection for this block (controlled), applied once after a command; null otherwise. */
  caret?: { start: number; end: number } | null;
  /** Register this block's TextInput so the editor can focus it and place the caret after a command. */
  registerInput: (id: string, node: TextInput | null) => void;
  onChangeText: (id: string, text: string) => void;
  onSelectionChange: (id: string, sel: { start: number; end: number }) => void;
  onKeyPress: (id: string, key: string) => void;
  onFocus: (id: string) => void;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  gutter: { width: 44, paddingRight: 6 },
  gutterText: { fontSize: 10, color: '#9ca3af', textAlign: 'right' },
  body: { flex: 1 },
  input: { padding: 0, margin: 0 },
  hasNote: { backgroundColor: 'rgba(255, 196, 0, 0.10)' },
});

/**
 * One screenplay element as a controlled `<TextInput>` in its resolved block style. Inline run marks (bold,
 * italic, …) are applied through commands and shown in the read-only PageView; while editing, a block shows its
 * base style only — the robust cross-platform (iOS/Android/macOS/Windows) compromise for an editable field.
 */
function ElementBlockImpl(props: ElementBlockProps) {
  const {
    model,
    id,
    linesPerInch,
    pxPerIn,
    readOnly,
    placeholder,
    sceneNum,
    contd,
    hasNote = false,
    spellCheck = true,
    spellingPolicy = defaultSpellingPolicy,
  } = props;
  const view = model.element(id as never);
  if (!view) return null;
  const rs = model.resolveStyle(view.id);
  const plain = view.text.plain;
  const empty = plain.length === 0;
  const omitted = view.omit !== null || view.sceneOmit !== null;

  // Revision bar (Edit view): the colour of the highest set marking this element, when revision display is on.
  const revState = model.revisionState();
  let revColor: string | null = null;
  if (revState.display !== 'none') {
    let best = -1;
    for (const m of elementRevisionMarks(view)) {
      const at = revState.sets.findIndex(x => x.id === m.setId);
      if (at > best) best = at;
    }
    if (best >= 0) revColor = revState.sets[best]!.textColor;
  }

  const textStyle = blockTextStyle(rs, linesPerInch, pxPerIn);
  const indent = firstLineIndent(rs, pxPerIn);
  const checkSpelling =
    spellCheck && !readOnly && spellingPolicy.script(rs.role);

  return (
    <View
      style={[
        styles.row,
        blockLayoutStyle(rs, linesPerInch, pxPerIn),
        hasNote ? styles.hasNote : null,
        revColor
          ? { borderLeftWidth: 3, borderLeftColor: revColor, paddingLeft: 4 }
          : null,
      ]}
    >
      {sceneNum ? (
        <View style={styles.gutter}>
          <Text style={styles.gutterText}>{sceneNum}</Text>
        </View>
      ) : null}
      <View style={styles.body}>
        <TextInput
          ref={node => props.registerInput(id, node)}
          style={[
            styles.input,
            textStyle,
            indent ? { paddingLeft: indent } : null,
            omitted
              ? { textDecorationLine: 'line-through', opacity: 0.6 }
              : null,
          ]}
          value={plain}
          selection={props.caret ?? undefined}
          editable={!readOnly}
          multiline
          scrollEnabled={false}
          placeholder={empty ? placeholder : undefined}
          placeholderTextColor='#9ca3af'
          spellCheck={checkSpelling}
          autoCorrect={checkSpelling}
          autoCapitalize='none'
          keyboardType='default'
          onChangeText={t => props.onChangeText(id, t)}
          onFocus={() => props.onFocus(id)}
          onSelectionChange={(
            e: NativeSyntheticEvent<TextInputSelectionChangeEventData>
          ) => props.onSelectionChange(id, e.nativeEvent.selection)}
          onKeyPress={(e: NativeSyntheticEvent<TextInputKeyPressEventData>) =>
            props.onKeyPress(id, e.nativeEvent.key)
          }
        />
        {contd && !empty ? (
          <Text style={[textStyle, { opacity: 0.7 }]}> {contd}</Text>
        ) : null}
      </View>
    </View>
  );
}

export const ElementBlock = memo(ElementBlockImpl, (a, b) => {
  return (
    a.id === b.id &&
    a.model === b.model &&
    a.vkey === b.vkey &&
    a.linesPerInch === b.linesPerInch &&
    a.pxPerIn === b.pxPerIn &&
    a.readOnly === b.readOnly &&
    a.placeholder === b.placeholder &&
    a.sceneNum === b.sceneNum &&
    a.contd === b.contd &&
    a.hasNote === b.hasNote &&
    a.caret === b.caret &&
    a.spellCheck === b.spellCheck &&
    a.spellingPolicy === b.spellingPolicy &&
    a.registerInput === b.registerInput &&
    a.onChangeText === b.onChangeText &&
    a.onSelectionChange === b.onSelectionChange &&
    a.onKeyPress === b.onKeyPress &&
    a.onFocus === b.onFocus
  );
});
