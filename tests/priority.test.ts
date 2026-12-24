import { describe, expect, it } from 'vitest';
import {
  calculatePriority,
  DEFAULT_PRIORITY_FILTERS,
  matchesPriorityFilter,
  parseTaskInput,
  sortTasksByPriority,
  type PriorityFilter,
  type PriorityTask,
} from '../src/lib/priority';

describe('calculatePriority — full 1..10 table', () => {
  it('scores Incidente / Solicitação (base 9) as 10, 9, 8', () => {
    expect(calculatePriority('incidente_solicitacao', 1).score).toBe(10);
    expect(calculatePriority('incidente_solicitacao', 2).score).toBe(10);
    expect(calculatePriority('incidente_solicitacao', 3).score).toBe(9);
    expect(calculatePriority('incidente_solicitacao', 5).score).toBe(9);
    expect(calculatePriority('incidente_solicitacao', 6).score).toBe(8);
    expect(calculatePriority('incidente_solicitacao', 12).score).toBe(8);
  });

  it('scores Tarefa / Dev (base 7) as 8, 7, 6', () => {
    expect(calculatePriority('tarefa_dev', 2).score).toBe(8);
    expect(calculatePriority('tarefa_dev', 4).score).toBe(7);
    expect(calculatePriority('tarefa_dev', 6).score).toBe(6);
  });

  it('scores OCR (base 5) as 6, 5, 4', () => {
    expect(calculatePriority('ocr', 1).score).toBe(6);
    expect(calculatePriority('ocr', 2).score).toBe(6);
    expect(calculatePriority('ocr', 3).score).toBe(5);
    expect(calculatePriority('ocr', 5).score).toBe(5);
    expect(calculatePriority('ocr', 6).score).toBe(4);
  });

  it('scores Trabalho 2 Oracle APEX (base 2) as 3, 2, 1', () => {
    expect(calculatePriority('apex', 1).score).toBe(3);
    expect(calculatePriority('apex', 4).score).toBe(2);
    expect(calculatePriority('apex', 8).score).toBe(1);
  });

  it('keeps RDM / Reunião outside the 1..10 numeric scale', () => {
    const res = calculatePriority('agendado', 2);
    expect(res.score).toBeNull();
    expect(res.base).toBeNull();
  });
});

describe('parseTaskInput — code and @label detection', () => {
  it('detects OCR012 as ocr and extracts @labels without touching emails', () => {
    const res = parseTaskInput('OCR012 Validar nota @fiscal @lote_1');
    expect(res.code).toBe('OCR012');
    expect(res.detectedCategory).toBe('ocr');
    expect(res.extractedLabels).toEqual(['fiscal', 'lote_1']);
    expect(res.cleanTitle).toBe('OCR012 Validar nota');
  });

  it('detects INP23 as incidente_solicitacao and keeps detectedInpSubtype null (current parser contract)', () => {
    const res1 = parseTaskInput('INP23');
    expect(res1.code).toBe('INP23');
    expect(res1.detectedCategory).toBe('incidente_solicitacao');
    expect(res1.detectedInpSubtype).toBeNull();

    const res2 = parseTaskInput('INP23 Incidente no login');
    expect(res2.detectedCategory).toBe('incidente_solicitacao');
    expect(res2.detectedInpSubtype).toBeNull();

    const res3 = parseTaskInput('INP-44 Solicitação de acesso');
    expect(res3.code).toBe('INP44');
    expect(res3.detectedInpSubtype).toBeNull();
  });

  it('detects RDM34 as agendado', () => {
    const res = parseTaskInput('RDM34 Deploy produção');
    expect(res.code).toBe('RDM34');
    expect(res.detectedCategory).toBe('agendado');
  });
});

describe('matchesPriorityFilter', () => {
  const sampleOcr6: PriorityTask = {
    id: 'a',
    title: 'OCR012',
    code: 'OCR012',
    category: 'ocr',
    taskCount: 2, // score 6
    labels: ['fiscal'],
    completed: false,
    createdAt: '2026-11-26T10:00:00Z',
  };

  const sampleInp10: PriorityTask = {
    id: 'b',
    title: 'INP23',
    code: 'INP23',
    category: 'incidente_solicitacao',
    taskCount: 1, // score 10
    labels: ['urgente'],
    completed: false,
    createdAt: '2026-11-26T10:00:00Z',
  };

  const sampleRdm: PriorityTask = {
    id: 'c',
    title: 'RDM34',
    code: 'RDM34',
    category: 'agendado',
    taskCount: 1,
    labels: [],
    completed: false,
    createdAt: '2026-11-26T10:00:00Z',
  };

  it('matches preset priority levels and custom filter criteria', () => {
    const criticalFilter = DEFAULT_PRIORITY_FILTERS.find((f) => f.id === 'preset-critical')!;
    const fixedFilter: PriorityFilter = {
      id: 'preset-fixed',
      name: 'Horário Fixo',
      color: 'gray',
      scores: [],
      includeFixed: true,
      categories: [],
      labelNames: [],
    };

    expect(matchesPriorityFilter(sampleInp10, criticalFilter)).toBe(true);
    expect(matchesPriorityFilter(sampleOcr6, criticalFilter)).toBe(false);
    expect(matchesPriorityFilter(sampleRdm, fixedFilter)).toBe(true);
    expect(matchesPriorityFilter(sampleInp10, fixedFilter)).toBe(false);

    const customFilter: PriorityFilter = {
      id: 'custom-1',
      name: 'OCR P6 Fiscal',
      color: 'blue',
      scores: [6],
      includeFixed: false,
      categories: ['ocr'],
      labelNames: ['fiscal'],
    };

    expect(matchesPriorityFilter(sampleOcr6, customFilter)).toBe(true);
    expect(matchesPriorityFilter(sampleInp10, customFilter)).toBe(false);
  });
});

describe('sortTasksByPriority', () => {
  it('orders active tasks by fixed-time, then descending score, then smaller count, then completed last', () => {
    const tasks: PriorityTask[] = [
      {
        id: '1',
        title: 'APEX tela',
        code: null,
        category: 'apex',
        taskCount: 2,
        labels: [],
        completed: false,
        createdAt: '2026-11-26T10:00:00Z',
      },
      {
        id: '2',
        title: 'OCR012',
        code: 'OCR012',
        category: 'ocr',
        taskCount: 2, // score 6
        labels: [],
        completed: false,
        createdAt: '2026-11-26T10:01:00Z',
      },
      {
        id: '3',
        title: 'Dev grande',
        code: null,
        category: 'tarefa_dev',
        taskCount: 7, // score 6
        labels: [],
        completed: false,
        createdAt: '2026-11-26T09:00:00Z',
      },
      {
        id: '4',
        title: 'INP23',
        code: 'INP23',
        category: 'incidente_solicitacao',
        taskCount: 1, // score 10
        labels: [],
        completed: true,
        createdAt: '2026-11-26T08:00:00Z',
      },
    ];

    const sorted = sortTasksByPriority(tasks);
    expect(sorted.map((t) => t.id)).toEqual(['2', '3', '1', '4']);
  });
});
