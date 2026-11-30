// Build time only (the data loaders import it): highlight code with the site's Shiki
// themes, and wrap it in the markup of a VitePress code block, so a block that a
// component shows looks and copies like every code block in the Markdown.
import { codeToHtml } from 'shiki';
import { darkTheme, lightTheme } from '../shiki-themes';

// A value as TypeScript: an object of scalars on one line, anything larger on several.
export function literal(value: unknown, indent = ''): string {
  if (typeof value === 'string') return `'${value}'`;
  if (typeof value !== 'object' || value === null) return String(value);
  const inner = indent + '  ';
  if (Array.isArray(value)) return `[\n${value.map((v) => inner + literal(v, inner)).join(',\n')},\n${indent}]`;
  const entries = Object.entries(value);
  const flat = entries.every(([, v]) => typeof v !== 'object' || v === null);
  if (flat && entries.length <= 2) return `{ ${entries.map(([k, v]) => `${k}: ${literal(v)}`).join(', ')} }`;
  return `{\n${entries.map(([k, v]) => `${inner}${k}: ${literal(v, inner)}`).join(',\n')},\n${indent}}`;
}

/**
 * A part of a snippet that belongs to a thread: one idea followed from the prose to the code.
 * `nth` marks only that occurrence of the text (0 is the first); without it, each occurrence.
 * `bug` marks the part where the agent's code is wrong.
 */
export interface Mark {
  text: string;
  thread: 1 | 2 | 3 | 4 | 5;
  nth?: number;
  bug?: boolean;
}

interface Decoration {
  start: number;
  end: number;
  properties: Record<string, string>;
}

/** The marks of a snippet as Shiki decorations. */
function decorations(code: string, marks: readonly Mark[]): Decoration[] {
  const out: Decoration[] = [];
  for (const mark of marks) {
    let at = code.indexOf(mark.text);
    let n = 0;
    if (at < 0) throw new Error(`the mark "${mark.text}" is not in the snippet`);
    while (at >= 0) {
      if (mark.nth === undefined || mark.nth === n) {
        out.push({
          start: at,
          end: at + mark.text.length,
          properties: { class: `uf-t uf-t${mark.thread}${mark.bug ? ' uf-t-bug' : ''}`, 'data-thread': String(mark.thread) },
        });
      }
      at = code.indexOf(mark.text, at + mark.text.length);
      n++;
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Options of a block: a class for some lines. */
export interface BlockOptions {
  /** A class for each line that has one, by its number (1 is the first line). */
  lineClass?: ReadonlyMap<number, string>;
}

// lang 'text' is terminal output: no colors but PASS and FAIL, like the gate lines in the Markdown.
export async function codeBlock(code: string, lang: 'yaml' | 'ts' | 'text', marks: readonly Mark[] = [], options: BlockOptions = {}): Promise<string> {
  const lineClass = options.lineClass;
  let html = await codeToHtml(code, {
    lang,
    themes: { light: lightTheme, dark: darkTheme },
    defaultColor: false,
    decorations: decorations(code, marks),
    transformers: [
      {
        pre(node) {
          this.addClassToHast(node, 'vp-code');
          node.properties.translate = 'no';
        },
        line(node, line) {
          const name = lineClass?.get(line);
          if (name) this.addClassToHast(node, name);
        },
      },
    ],
  });
  if (lang === 'text') html = html.replace(/\b(PASS|FAIL)\b/g, (word) => `<span class="uf-${word.toLowerCase()}">${word}</span>`);
  const name = lang === 'text' ? '' : lang;
  return (
    `<div class="language-${name} vp-adaptive-theme">` + `<button title="Copy Code" class="copy"></button><span class="lang">${name}</span>` + html + '</div>'
  );
}
