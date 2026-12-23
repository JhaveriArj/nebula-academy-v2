import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/* The Go deeper pages have an older style sheet of their own. A class name used in both sheets once
   put a page-sized black box over a lesson, so only names that are meant to be shared may repeat. */
const classes = (file: string) => new Set([...readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([a-zA-Z][\w-]*)(?=[^{}]*\{)/g)].map((m) => m[1]!));

it('the old and new style sheets share no class names by accident', () => {
  const old = classes('src/ui/legacy.css');
  const shared = [...classes('src/ui/app.css')].filter((c) => old.has(c) && !c.startsWith('is-')).sort();
  // The other two are what src/ui/markdown.ts writes, on old and new pages alike.
  expect(shared).toEqual(['btn', 'code-block', 'md-table-wrap']);
});
