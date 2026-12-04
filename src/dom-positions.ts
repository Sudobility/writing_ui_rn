import type { PlainPos } from './host';

// The RN editor has no DOM, so the web editor's DOM↔model bridge (blocksOf / findBlock / domPointToPlain /
// plainToDomPoint / readDomSelection / writeDomSelection) does not live here; the RN ScriptEditor maps a
// controlled <TextInput>'s selection to and from `PlainPos` directly. Only the pure offset conversions — used
// by `structure-ops` and by find/replace when building `text.*` command ranges — are kept, byte-for-byte with
// the web editor so both platforms agree.

export interface EditorSelectionPos {
  anchor: PlainPos;
  head: PlainPos;
}

/**
 * Y.Text indices count embeds; `plain` offsets do not. `embedAts` are the embeds' Y.Text indices in order
 * (`TextJSON.embeds[].at`). A plain offset that lands on an embed maps to the index just after it.
 */
export function plainToYIndex(
  embedAts: readonly number[],
  plain: number
): number {
  let y = plain;
  for (const at of embedAts) {
    if (at <= y) y++;
    else break;
  }
  return y;
}

export function yIndexToPlain(embedAts: readonly number[], y: number): number {
  let n = 0;
  for (const at of embedAts) {
    if (at < y) n++;
    else break;
  }
  return y - n;
}
