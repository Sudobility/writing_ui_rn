import {
  EMU_PER_INCH,
  type DocumentModel,
  type ElementId,
  type ResolvedStyle,
} from '@sudobility/writing_core';
import type { TextStyle, ViewStyle } from 'react-native';

/** EMU (914 400 per inch) to inches. */
export const emuToIn = (emu: number): number => emu / EMU_PER_INCH;

/**
 * Density-independent pixels per inch. React Native has no physical unit, so the editor maps the template's real
 * inches to dp through this scale (the web editor uses CSS `in` directly; 96 keeps 12 pt ≈ 16 dp, matching it).
 * The ScriptEditor / PageView pass their current zoom so the same geometry drives both the speed view and pages.
 */
export const DEFAULT_PX_PER_IN = 96;

const MONO_FAMILIES = new Set(['courier-screenplay', 'courier-new', 'mono']);

/**
 * The React Native font family for a template family. Unlike CSS, RN takes a single family name (no fallback
 * list) and the app must have linked it; the screenplay mono face is the bundled "Courier Prime". Unknown
 * families fall back to the platform default by returning undefined.
 */
export function rnFontFamily(family: string): string | undefined {
  if (MONO_FAMILIES.has(family)) return 'Courier Prime';
  if (
    family === 'times' ||
    family === 'serif' ||
    family === 'cambria' ||
    family === 'georgia'
  ) {
    return family === 'georgia'
      ? 'Georgia'
      : family === 'cambria'
        ? 'Cambria'
        : 'Times New Roman';
  }
  if (family === 'arial' || family === 'sans') return 'Helvetica';
  if (family === 'calibri') return 'Calibri';
  return undefined;
}

export interface PageGeometry {
  /** Text column width in inches (page width minus left and right margins). */
  textWidthIn: number;
  linesPerInch: number;
}

export function pageGeometry(model: DocumentModel): PageGeometry {
  const { page } = model.template();
  return {
    textWidthIn: emuToIn(page.width - page.margins.left - page.margins.right),
    linesPerInch: page.linesPerInch,
  };
}

const decorationLine = (
  underline: boolean,
  strike: boolean
): TextStyle['textDecorationLine'] =>
  underline && strike
    ? 'underline line-through'
    : underline
      ? 'underline'
      : strike
        ? 'line-through'
        : 'none';

/** The container (margins, spacing) for one block, in dp at `pxPerIn`. First-line indent is returned separately. */
export function blockLayoutStyle(
  rs: ResolvedStyle,
  linesPerInch: number,
  pxPerIn = DEFAULT_PX_PER_IN
): ViewStyle {
  const lineIn = 1 / linesPerInch;
  return {
    marginLeft: emuToIn(rs.indentLeft) * pxPerIn,
    marginRight: emuToIn(rs.indentRight) * pxPerIn,
    marginTop: rs.spaceBefore * lineIn * pxPerIn,
  };
}

/** First-line indent in dp (RN `<Text>` has no `text-indent`; ElementBlock renders a leading spacer of this width). */
export function firstLineIndent(
  rs: ResolvedStyle,
  pxPerIn = DEFAULT_PX_PER_IN
): number {
  return emuToIn(rs.indentFirstLine) * pxPerIn;
}

/** The text appearance (font, size, line height, decoration, transform) for one resolved style, in dp at `pxPerIn`. */
export function blockTextStyle(
  rs: ResolvedStyle,
  linesPerInch: number,
  pxPerIn = DEFAULT_PX_PER_IN
): TextStyle {
  const lineIn = 1 / linesPerInch;
  const style: TextStyle = {
    textAlign: rs.align as TextStyle['textAlign'],
    lineHeight: rs.lineSpacing * lineIn * pxPerIn,
    // 1 in = 72 pt; convert the template's point size to dp through the same scale as every other length.
    fontSize: (rs.font.size / 72) * pxPerIn,
    fontWeight: rs.font.bold ? 'bold' : 'normal',
    fontStyle: rs.font.italic ? 'italic' : 'normal',
    textDecorationLine: decorationLine(!!rs.font.underline, !!rs.font.strike),
    color: rs.font.color,
  };
  const family = rnFontFamily(rs.font.family);
  if (family) style.fontFamily = family;
  if (rs.allCaps) style.textTransform = 'uppercase';
  if (rs.font.smallCaps) style.fontVariant = ['small-caps'];
  if (rs.direction && rs.direction !== 'auto')
    style.writingDirection = rs.direction as TextStyle['writingDirection'];
  return style;
}

export function styleFor(model: DocumentModel, id: string): ResolvedStyle {
  return model.resolveStyle(id as ElementId);
}

/** RN text style for one text run's marks (`b`, `i`, `u`, `s`, `sc`, `fc`, `hl`); `va` super/sub is handled by the block. */
export function runTextStyle(
  attrs: Record<string, unknown>
): TextStyle | undefined {
  const s: TextStyle = {};
  let any = false;
  if (attrs.b === true) ((s.fontWeight = 'bold'), (any = true));
  if (attrs.i === true) ((s.fontStyle = 'italic'), (any = true));
  const underline = !!attrs.u;
  const strike = attrs.s === true;
  if (underline || strike)
    ((s.textDecorationLine = decorationLine(underline, strike)), (any = true));
  if (attrs.sc === true) ((s.fontVariant = ['small-caps']), (any = true));
  if (typeof attrs.fc === 'string') ((s.color = attrs.fc), (any = true));
  if (typeof attrs.hl === 'string')
    ((s.backgroundColor = attrs.hl), (any = true));
  // A range note's span carries an `n:<noteId>` anchor mark: tint the commented text (a writer's explicit `hl`
  // wins, applied above). The gutter marker and Comments panel own the thread itself.
  if (
    typeof attrs.hl !== 'string' &&
    Object.keys(attrs).some(k => k.startsWith('n:'))
  ) {
    ((s.backgroundColor = 'rgba(255, 196, 0, 0.28)'), (any = true));
  }
  return any ? s : undefined;
}
