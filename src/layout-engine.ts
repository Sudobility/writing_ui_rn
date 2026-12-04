/**
 * The layout engine behind a dynamic `import()`. `writing_core`'s `layoutDocument` drags in ~10 MB of
 * generated font metrics; nothing but the page view needs it, so `useLayout` loads this module lazily and the
 * app's initial bundle stays small. Import this file only through `import('./layout-engine')`.
 */
// `layoutDocument` (the VALUE) comes from the `/engine` subpath, NOT the writing_core root barrel: that is what
// keeps the ~10 MB font tables out of every eager consumer of the root. Pulling it here, inside the module that is
// only ever reached via `import('./layout-engine')`, is what makes those tables load lazily with the page view.
export { layoutDocument } from '@sudobility/writing_core/engine';
export type { DocLayout, DocPage, DocLine } from '@sudobility/writing_core';
