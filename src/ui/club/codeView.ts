import { EditorState, Compartment, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, highlightActiveLine, keymap, lineNumbers, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { java } from '@codemirror/lang-java';
import { bracketMatching, codeFolding, foldedRanges, foldEffect, HighlightStyle, indentUnit, syntaxHighlighting, unfoldEffect } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { numberAt } from '../../club/numbers';

/* The code panel: read it, tap a line to have it explained, edit it when a step asks
   for that. The set-up lines at the top start folded, with their real line numbers kept, because
   error messages use those numbers. */

export interface LineTag { line: number; text: string; kind: 'yes' | 'no' | 'later' }

const hasAny = (line: string, of: string | string[]): boolean => [of].flat().some((x) => line.includes(x));

export interface CodeView {
  element: HTMLElement;
  getCode(): string;
  setCode(code: string, editable: boolean): void;
  /** Lights the line that is running. */
  running(line: number | null): void;
  error(line: number | null): void;
  /** Moves past the folded set-up when the box has got small, so the lines to change are the ones in view. */
  toWork(): void;
  /** Small words at the ends of lines: what an if answered, or what an untaught line is for. */
  tags(list: readonly LineTag[]): void;
  lineText(n: number): string;
  focus(): void;
  destroy(): void;
}

const mark = StateEffect.define<{ kind: 'running' | 'error'; line: number | null }>();
interface Marks { running: number | null; error: number | null; set: DecorationSet }
const marks = StateField.define<Marks>({
  create: () => ({ running: null, error: null, set: Decoration.none }),
  update(old, tr) {
    let { running, error } = old;
    let changed = tr.docChanged;
    for (const e of tr.effects) if (e.is(mark)) { if (e.value.kind === 'running') running = e.value.line; else error = e.value.line; changed = true; }
    if (!changed) return old;
    // Typing anywhere means the run they were looking at is out of date.
    if (tr.docChanged) running = null;
    const lines = [[error, 'cm-line-error'], [running, 'cm-line-running']] as const;
    const at = lines.filter(([n]) => n !== null && n >= 1 && n <= tr.state.doc.lines).map(([n, c]) => Decoration.line({ class: c }).range(tr.state.doc.line(n!).from));
    return { running, error, set: Decoration.set(at, true) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.set),
});

class Tag extends WidgetType {
  constructor(private readonly tag: LineTag) { super(); }
  override eq(other: Tag): boolean { return other.tag.text === this.tag.text && other.tag.kind === this.tag.kind; }
  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = `code-tag is-${this.tag.kind}`;
    span.textContent = this.tag.text;
    return span;
  }
}
const setTags = StateEffect.define<readonly LineTag[]>();
const tagField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(old, tr) {
    for (const e of tr.effects) if (e.is(setTags)) {
      const { doc } = tr.state;
      return Decoration.set(e.value.filter((x) => x.line >= 1 && x.line <= doc.lines).flatMap((x) => {
        const line = doc.line(x.line);
        const word = Decoration.widget({ widget: new Tag(x), side: 1 }).range(line.to);
        return x.kind === 'later' ? [word] : [Decoration.line({ class: `cm-line-${x.kind}` }).range(line.from), word];
      }), true);
    }
    return tr.docChanged ? old.map(tr.changes) : old;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/* A long line wraps, and the rest of it sits in from where the line began, so its number and its
   yes or no are never off the edge. The spaces in front stay with the first word (.cm-in), and
   are narrower on a phone. */
const indents = (view: EditorView): DecorationSet => Decoration.set(view.visibleRanges.flatMap(({ from, to }) => {
  const out = [];
  for (let at = from; at <= to;) {
    const line = view.state.doc.lineAt(at);
    const n = /^ */.exec(line.text)![0].length;
    out.push(Decoration.line({ attributes: { style: `--in:${n}` } }).range(line.from));
    if (n) out.push(Decoration.mark({ class: 'cm-in' }).range(line.from, line.from + n));
    at = line.to + 1;
  }
  return out;
}), true);
const hang = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = indents(view); }
  update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged) this.decorations = indents(u.view); }
}, { decorations: (v) => v.decorations });

/* A click or a tap on a number picks up all of it, so what is typed next replaces it. A second click on
   the same number puts the cursor where it landed, as usual. */
const pickNumbers = ViewPlugin.fromClass(class {
  /** The number the last click was on. Typing, leaving the code or new code forgets it. */
  private last: number | null = null;
  private down = { x: 0, y: 0, touch: false };
  private later = 0;
  constructor(private readonly view: EditorView) {}
  update(u: ViewUpdate) { if (u.docChanged || (u.focusChanged && !u.view.hasFocus)) this.forget(); }
  destroy() { this.forget(); }
  /** A minus goes in front of a picked number, and a mark like ) or ; goes after it. Anything else replaces it. */
  typed(text: string): boolean {
    const { state } = this.view, { from, to } = state.selection.main;
    if (this.last !== from || from === to || !/^[-);,\s*/+}<>=&|]/.test(text) || /^-./.test(text)) return false;
    const minus = text === '-', at = minus ? from : to, already = minus && state.sliceDoc(from, from + 1) === '-';
    this.view.dispatch({ changes: already ? [] : { from: at, insert: text }, selection: minus ? { anchor: from + 1, head: to + (already ? 0 : 1) } : { anchor: to + text.length }, userEvent: 'input.type' });
    return true;
  }
  private forget() { this.last = null; clearTimeout(this.later); }
  press(e: PointerEvent) { this.down = { x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' }; clearTimeout(this.later); }
  click(e: MouseEvent) {
    const { view } = this, { state } = view;
    // A drag is choosing its own stretch of code, and three clicks choose a line.
    if (state.readOnly || e.detail > 2 || e.shiftKey || Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6) return;
    const at = view.posAtCoords({ x: e.clientX, y: e.clientY });
    const line = at === null ? null : state.doc.lineAt(at), found = line && numberAt(line.text, at! - line.from);
    if (!line || !found) { this.last = null; return; }
    const anchor = line.from + found.from, head = line.from + found.to, start = view.coordsAtPos(anchor, 1), end = view.coordsAtPos(head, -1);
    // The empty space after a line belongs to the end of the line, not to a number there.
    const near = this.down.touch ? 14 : 5;
    if (start && end && start.top === end.top && (e.clientX < start.left - near || e.clientX > end.right + near)) { this.last = null; return; }
    // A phone can leave the number picked on the second tap, so the cursor is put down here.
    if (this.last === anchor && e.detail < 2) { if (!state.selection.main.empty) view.dispatch({ selection: { anchor: at! }, userEvent: 'select.pointer' }); return; }
    this.last = anchor;
    const pick = () => view.dispatch({ selection: { anchor, head }, userEvent: 'select.pointer' });
    pick();
    // Some phones put their own cursor down a moment after the tap.
    if (this.down.touch) this.later = window.setTimeout(() => { const { main } = view.state.selection; if (main.empty && main.head >= anchor && main.head <= head) pick(); }, 300);
  }
}, { eventHandlers: { pointerdown(e) { this.press(e); }, click(e) { this.click(e); } },
  provide: (plugin) => EditorView.inputHandler.of((view, _from, _to, text) => view.plugin(plugin)?.typed(text) ?? false) });

const colors = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.annotation, t.meta], color: 'var(--code-word)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--code-number)', fontWeight: '650' },
  { tag: [t.string, t.character], color: 'var(--code-string)' },
  { tag: [t.typeName, t.className], color: 'var(--code-type)' },
  { tag: t.comment, color: 'var(--code-note)', fontStyle: 'italic' },
]);

const look = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--code)', color: 'var(--code-text)', fontSize: 'var(--t-code)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6', overflow: 'auto' },
  '.cm-content': { padding: '8px 0', caretColor: 'var(--code-text)' },
  '.cm-line': { '--by': 'calc((var(--in, 0) * var(--space, 1) + 4 * var(--space, 1)) * 1ch)', padding: '0 var(--line-end, 16px) 0 calc(10px + var(--by))', textIndent: 'calc(-1 * var(--by))' },
  '.cm-in': { whiteSpace: 'pre', fontSize: 'calc(100% * var(--space, 1))' },
  '.code-fold, .code-tag': { textIndent: '0' },
  '.cm-gutters': { backgroundColor: 'var(--code)', color: 'var(--code-gutter)', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: 'var(--gutter, 42px)', padding: '0 var(--gutter-pad, 8px)' },
  '.cm-activeLine': { backgroundColor: 'var(--inset)' },
  '.cm-cursor': { borderLeftWidth: '2px', borderLeftColor: 'var(--code-text)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--code-type) 26%, transparent)' },
  '.cm-line.cm-line-running': { backgroundColor: 'var(--flare)', color: 'var(--on-flare)' },
  '.cm-line.cm-line-running *': { color: 'var(--on-flare)' },
  '.cm-line.cm-line-error': { boxShadow: 'inset 4px 0 0 var(--confused)', backgroundColor: 'color-mix(in srgb, var(--confused) 14%, transparent)' },
});

export function createCodeView(options: {
  onLine: (line: number) => void;
  onChange: (code: string) => void;
  onRun: () => void;
  /** Where the folded part ends: the lines above the first one containing this. */
  foldAbove: string | string[];
  /** Folds a second stretch too: from the line after the last one containing `after`, up to and with the one containing `to`. */
  foldMore?: { after: string | string[]; to: string; text: string };
  /** Long lines run off the side and scroll, instead of wrapping. */
  whole?: boolean;
  label: string;
}): CodeView {
  const element = document.createElement('div');
  element.className = 'code';
  const lock = new Compartment();
  let quiet = false;

  const folded = (view: EditorView, onclick: (e: Event) => void): HTMLElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'code-fold';
    const range = setup(view.state), more = moreSetup(view.state);
    button.textContent = range ? `Show set-up, lines 1 to ${view.state.doc.lineAt(range.to).number}` : 'Show more lines';
    // Which of the two this is only shows once it is on the page.
    if (more) requestAnimationFrame(() => { if (button.isConnected && view.posAtDOM(button) >= more.from) button.textContent = `${options.foldMore!.text}, lines ${view.state.doc.lineAt(more.from).number} to ${view.state.doc.lineAt(more.to).number}`; });
    button.addEventListener('click', onclick);
    return button;
  };

  const setup = (state: EditorState): { from: number; to: number } | null => {
    for (let n = 2; n <= state.doc.lines; n++) {
      if (hasAny(state.doc.line(n).text, options.foldAbove)) return { from: 0, to: state.doc.line(n - 1).to };
    }
    return null;
  };

  const moreSetup = (state: EditorState): { from: number; to: number } | null => {
    const { foldMore } = options;
    if (!foldMore) return null;
    let from = 0;
    for (let n = 1; n <= state.doc.lines; n++) {
      const line = state.doc.line(n);
      if (hasAny(line.text, foldMore.after)) from = n + 1;
      if (from && n > from && line.text.includes(foldMore.to)) return { from: state.doc.line(from).from, to: line.to };
    }
    return null;
  };

  const view = new EditorView({
    parent: element,
    state: EditorState.create({
      extensions: [
        lineNumbers(), history(), bracketMatching(), highlightActiveLine(), indentUnit.of('    '), java(), syntaxHighlighting(colors), look, marks, tagField, hang, pickNumbers, ...(options.whole ? [] : [EditorView.lineWrapping]),
        codeFolding({ placeholderDOM: folded }),
        keymap.of([{ key: 'Mod-Enter', run: () => { options.onRun(); return true; } }, ...defaultKeymap, ...historyKeymap]),
        lock.of([]),
        // Tab is left alone, so the keyboard can always get out of the code.
        EditorView.contentAttributes.of({ 'aria-label': options.label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
        EditorView.updateListener.of((u) => {
          if (quiet) return;
          if (u.docChanged) options.onChange(u.state.doc.toString());
          if (u.docChanged || u.selectionSet) options.onLine(u.state.doc.lineAt(u.state.selection.main.head).number);
        }),
      ],
    }),
  });

  const show = (line: number) => {
    const at = view.state.doc.line(line);
    const hidden: { from: number; to: number }[] = [];
    foldedRanges(view.state).between(at.from, at.to, (from, to) => { hidden.push({ from, to }); });
    view.dispatch({ effects: [...hidden.map((r) => unfoldEffect.of(r)), EditorView.scrollIntoView(at.from, { y: 'nearest', yMargin: 40 })] });
  };

  return {
    element,
    getCode: () => view.state.doc.toString(),
    setCode(code, editable) {
      quiet = true;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code }, effects: [lock.reconfigure(editable ? [] : EditorState.readOnly.of(true)), mark.of({ kind: 'running', line: null }), mark.of({ kind: 'error', line: null })] });
      element.classList.toggle('is-editable', editable);
      const range = setup(view.state);
      const more = moreSetup(view.state);
      if (range) view.dispatch({ effects: [range, more].filter((r) => r !== null).map((r) => foldEffect.of(r)), selection: { anchor: Math.min(view.state.doc.length, range.to + 1) } });
      // Only the code box: scrollIntoView would move the whole page on a phone.
      view.scrollDOM.scrollTop = 0;
      // A long program opens where the work is, if that is below the edge of the box.
      const todo = editable ? code.indexOf('// TODO') : -1;
      if (todo >= 0) requestAnimationFrame(() => {
        if (!element.isConnected || view.state.doc.toString() !== code) return;
        const at = view.lineBlockAt(todo), high = view.scrollDOM.clientHeight;
        if (at.bottom + 40 > high) view.scrollDOM.scrollTop = at.top - high * 0.4;
      });
      quiet = false;
    },
    running(line) {
      if (view.state.field(marks).running === line) return;
      view.dispatch({ effects: mark.of({ kind: 'running', line }) });
      if (line && line <= view.state.doc.lines) {
        // Set-up lines run too, but unfolding them would push the interesting ones away.
        const range = setup(view.state);
        if (!range || view.state.doc.line(line).from > range.to) show(line);
      }
    },
    error(line) {
      view.dispatch({ effects: mark.of({ kind: 'error', line }) });
      if (line && line <= view.state.doc.lines) show(line);
    },
    toWork() {
      const range = setup(view.state), box = view.scrollDOM;
      if (!range || box.scrollHeight <= box.clientHeight + 4) return;
      const at = view.lineBlockAt(Math.min(view.state.doc.length, range.to + 1)).top;
      // Somebody who has scrolled further down stays where they are.
      if (box.scrollTop < at) box.scrollTop = at;
    },
    tags: (list) => view.dispatch({ effects: setTags.of(list) }),
    lineText: (n) => (n >= 1 && n <= view.state.doc.lines ? view.state.doc.line(n).text : ''),
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
