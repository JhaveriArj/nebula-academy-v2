import { EditorState, Compartment, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, highlightActiveLine, keymap, lineNumbers, type DecorationSet } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { java } from '@codemirror/lang-java';
import { bracketMatching, codeFolding, foldedRanges, foldEffect, HighlightStyle, indentUnit, syntaxHighlighting, unfoldEffect } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

/* The Club Path's code panel: read it, tap a line to have it explained, edit it when a step asks
   for that. The set-up lines at the top start folded, with their real line numbers kept, because
   error messages use those numbers. */

export interface CodeView {
  element: HTMLElement;
  getCode(): string;
  setCode(code: string, editable: boolean): void;
  /** Lights the line that is running. */
  running(line: number | null): void;
  error(line: number | null): void;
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
  '.cm-line': { padding: '0 16px 0 10px' },
  '.cm-gutters': { backgroundColor: 'var(--code)', color: 'var(--code-gutter)', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '42px', padding: '0 8px 0 10px' },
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
  foldAbove: string;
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
    const range = setup(view.state);
    button.textContent = range ? `Show set-up, lines 1 to ${view.state.doc.lineAt(range.to).number}` : 'Show more lines';
    button.addEventListener('click', onclick);
    return button;
  };

  const setup = (state: EditorState): { from: number; to: number } | null => {
    for (let n = 2; n <= state.doc.lines; n++) {
      if (state.doc.line(n).text.includes(options.foldAbove)) return { from: 0, to: state.doc.line(n - 1).to };
    }
    return null;
  };

  const view = new EditorView({
    parent: element,
    state: EditorState.create({
      extensions: [
        lineNumbers(), history(), bracketMatching(), highlightActiveLine(), indentUnit.of('    '), java(), syntaxHighlighting(colors), look, marks,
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
      if (range) view.dispatch({ effects: foldEffect.of(range), selection: { anchor: Math.min(view.state.doc.length, range.to + 1) } });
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
    lineText: (n) => (n >= 1 && n <= view.state.doc.lines ? view.state.doc.line(n).text : ''),
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
