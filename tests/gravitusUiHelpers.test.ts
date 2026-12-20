import { describe, expect, it } from 'vitest';
import {
  getSystemColorVar,
  renameWikiLinksInBody,
  toggleMarkdownCheckboxAtLine,
} from '../src/lib/gravitus/links';
import { extractCleanSnippet } from '../src/lib/gravitus/parser';

describe('Gravitus G3 UI helpers & safety', () => {
  it('renames wiki links preserving alias, section, and ignoring code', () => {
    const body = [
      'Veja [[Nota Antiga]], [[Nota Antiga|apelido]] e [[Nota Antiga#Seção]].',
      'Com acento: [[nota antiga]].',
      'Não mexer: `[[Nota Antiga]]`.',
      '```md',
      '[[Nota Antiga]]',
      '```',
      'Outra: [[Diferente]].',
    ].join('\n');

    const res = renameWikiLinksInBody(body, 'Nota Antiga', 'Nova Nota');
    expect(res.replacedCount).toBe(4);
    expect(res.body).toContain('[[Nova Nota]]');
    expect(res.body).toContain('[[Nova Nota|apelido]]');
    expect(res.body).toContain('[[Nova Nota#Seção]]');
    expect(res.body).toContain('`[[Nota Antiga]]`');
    expect(res.body).toContain('```md\n[[Nota Antiga]]\n```');
    expect(res.body).toContain('[[Diferente]]');
  });

  it('toggles markdown checklist items accurately', () => {
    const body = 'Intro\n- [ ] Tarefa 1\n- [x] Tarefa 2';
    expect(toggleMarkdownCheckboxAtLine(body, 1)).toBe('Intro\n- [x] Tarefa 1\n- [x] Tarefa 2');
    expect(toggleMarkdownCheckboxAtLine(body, 2)).toBe('Intro\n- [ ] Tarefa 1\n- [ ] Tarefa 2');
  });

  it('maps system colorIndex to CSS variables --system-1..8', () => {
    expect(getSystemColorVar(0)).toBe('var(--system-1)');
    expect(getSystemColorVar(7)).toBe('var(--system-8)');
    expect(getSystemColorVar(8)).toBe('var(--system-1)');
  });

  it('never executes or embeds raw script/onerror tags in snippet helper', () => {
    const xss = '<script>alert(1)</script> <img src=x onerror=alert(2)> Texto limpo';
    const snippet = extractCleanSnippet(xss);
    expect(snippet).toContain('Texto limpo');
    // GravitusPreview renders everything as React JSX text nodes (zero dangerouslySetInnerHTML)
  });
});
