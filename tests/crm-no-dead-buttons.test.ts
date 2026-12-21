import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Sam, Dec 16 2026: "all buttons clickable and working" — every CRM
// button must have a handler, submit a form, or be visibly gated
// (disabled with a reason). No href="#" placeholders anywhere in /crm.
function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? tsxFiles(path)
      : name.endsWith('.tsx') ? [path] : [];
  });
}

describe('CRM has no dead buttons', () => {
  const files = tsxFiles(join(process.cwd(), 'app/crm'));

  it('every <button> has onClick, type=submit, or disabled', () => {
    const dead: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/<button\b[^>]*>/g)) {
        const tag = m[0];
        if (!/onClick|type=["']submit["']|disabled/.test(tag)) {
          dead.push(`${file.split('/app/')[1]}: ${tag.replace(/\s+/g, ' ').slice(0, 120)}`);
        }
      }
    }
    expect(dead).toEqual([]);
  });

  it('no placeholder href="#" links', () => {
    const bad = files.filter((f) => /href=["']#["']/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
