import { describe, expect, it } from 'vitest';
import { createMemoryMcpDriveClient } from '../api/_mcpDrive';
import { runMcpTool } from '../api/_mcpTools';

describe('Impluvium MCP Tools (13 tools + scope enforcement)', () => {
  it('lists and filters tasks, notes, projects, cycles, cronos, and finance summaries', async () => {
    const drive = createMemoryMcpDriveClient({
      'tasks.json': {
        items: [
          {
            id: 't1',
            title: 'Corrigir API',
            code: null,
            category: 'incidente_solicitacao',
            taskCount: 1,
            labels: ['Work'],
            completed: false,
            createdAt: '2026-12-24T10:00:00.000Z',
          },
          {
            id: 't2',
            title: 'Comprar café',
            code: null,
            category: 'pessoal',
            taskCount: 1,
            labels: ['Casa'],
            completed: true,
            createdAt: '2026-12-24T10:00:00.000Z',
          },
        ],
        tombstones: [],
      },
      'notes.json': [
        {
          id: 'n1',
          title: 'Arquitetura Impluvium',
          body: 'Detalhes de Clean Architecture e MCP.',
          updatedAt: '2026-12-24T10:00:00.000Z',
        },
      ],
      'projects-goals.json': { projects: [{ id: 'p1', name: 'Impluvium v5' }], goals: [] },
      'cycles.json': { '2026-C1': { reflection: 'Bom ciclo' } },
      'time-entries.json': [
        { id: 'c1', title: 'Dev', project: 'Impluvium', startedAt: Date.now() - 3600_000, durationSec: 3600 },
      ],
      'finance-ledger.json': {
        incomes: [{ amount: 5000, date: '2026-12-05', description: 'Salário', incomeType: 'Salary' }],
        expenses: [{ amount: 1200, date: '2026-12-10', description: 'Aluguel', expenseType: 'Básico', situation: 'Quitado' }],
      },
    });

    const tasks = (await runMcpTool(drive, 'read', 'list_tasks', { status: 'pending' })) as {
      count: number;
      tasks: Array<{ id: string; priority: number }>;
    };
    expect(tasks.count).toBe(1);
    expect(tasks.tasks[0].id).toBe('t1');
    expect(tasks.tasks[0].priority).toBe(10);

    const notes = (await runMcpTool(drive, 'read', 'list_notes', { search: 'MCP' })) as { count: number };
    expect(notes.count).toBe(1);

    const note = (await runMcpTool(drive, 'read', 'read_note', { id: 'n1' })) as { found: boolean };
    expect(note.found).toBe(true);

    const projects = (await runMcpTool(drive, 'read', 'get_projects_and_goals')) as { projects: unknown[] };
    expect(projects.projects).toHaveLength(1);

    const cycles = (await runMcpTool(drive, 'read', 'get_cycle_summary')) as { cycles: Record<string, unknown> };
    expect(cycles.cycles['2026-C1']).toBeDefined();

    const cronos = (await runMcpTool(drive, 'read', 'get_cronos_summary', { days: 7 })) as { totalHours: number };
    expect(cronos.totalHours).toBe(1);

    const finance = (await runMcpTool(drive, 'read', 'get_finance_summary', { month: '2026-12' })) as { balance: number };
    expect(finance.balance).toBe(3800);
  });

  it('blocks write tools when token scope is read-only (Security by Design)', async () => {
    const drive = createMemoryMcpDriveClient();
    await expect(runMcpTool(drive, 'read', 'create_task', { title: 'Blocked' })).rejects.toThrow(/somente leitura/i);
    await expect(runMcpTool(drive, 'read', 'create_note', { title: 'Blocked', body: 'x' })).rejects.toThrow(/somente leitura/i);
  });

  it('executes full write lifecycle (create_task, update_task, toggle_subtask, complete_task, create_note, append_to_note)', async () => {
    const drive = createMemoryMcpDriveClient();

    const created = (await runMcpTool(drive, 'read_write', 'create_task', {
      title: 'Implementar MCP',
      category: 'tarefa_dev',
      subtasks: ['Criar API', 'Testar'],
      labels: ['Work'],
    })) as { created: boolean; task: { id: string; priority: number } };
    expect(created.created).toBe(true);
    expect(created.task.priority).toBe(8); // base 7 + 1 (<=2 subtasks)

    await runMcpTool(drive, 'read_write', 'update_task', {
      taskId: created.task.id,
      title: 'Implementar MCP v1',
    });

    const toggled = (await runMcpTool(drive, 'read_write', 'toggle_subtask', {
      taskId: created.task.id,
      index: 0,
      completed: true,
    })) as { subtask: { completed: boolean } };
    expect(toggled.subtask.completed).toBe(true);

    const completed = (await runMcpTool(drive, 'read_write', 'complete_task', {
      taskId: created.task.id,
      completed: true,
    })) as { completed: boolean };
    expect(completed.completed).toBe(true);

    const createdNote = (await runMcpTool(drive, 'read_write', 'create_note', {
      title: 'Diário MCP',
      body: 'Linha 1',
    })) as { note: { id: string } };
    await runMcpTool(drive, 'read_write', 'append_to_note', {
      noteId: createdNote.note.id,
      text: 'Linha 2',
    });

    const readBack = (await runMcpTool(drive, 'read', 'read_note', { id: createdNote.note.id })) as {
      note: { body: string };
    };
    expect(readBack.note.body).toContain('Linha 1');
    expect(readBack.note.body).toContain('Linha 2');
  });
});
