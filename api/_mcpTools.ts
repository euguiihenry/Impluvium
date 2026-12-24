/**
 * Impluvium MCP Tool Registry (13 tools: 7 read, 6 write).
 * Enforces `read` vs `read_write` scope and preserves DriveEnvelope + updatedAt integrity.
 */

import crypto from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { McpDriveClient } from './_mcpDrive.js';

export type McpScope = 'read' | 'read_write';

interface StoredSubtask {
  id: string;
  title: string;
  completed: boolean;
}

interface StoredTask {
  id: string;
  title: string;
  code: string | null;
  category: string;
  categoryId?: string;
  scaleId?: string;
  taskCount: number;
  subtasks?: StoredSubtask[];
  labels: string[];
  scheduledAt?: string;
  durationMinutes?: number;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
  updatedAt?: number | string;
  notes?: string;
}

interface TasksDomainData {
  items: StoredTask[];
  tombstones: Array<{ id: string; deletedAt: number }>;
}

interface RatioDomainData {
  categories?: Array<{
    id: string;
    name: string;
    scales: Array<{ id: string; name: string; baseScore: number | null; legacyCategory?: string }>;
  }>;
}

interface StoredNote {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
}

function computePriorityScore(task: StoredTask, ratio: RatioDomainData | null): number | null {
  if (task.scheduledAt || task.category === 'agendado' || task.category === 'rdm_fixo') {
    return null;
  }
  let base: number | null = 5;
  if (ratio?.categories && task.categoryId) {
    const cat = ratio.categories.find((c) => c.id === task.categoryId);
    const sc = cat?.scales.find((s) => s.id === task.scaleId) ?? cat?.scales[0];
    if (sc) base = sc.baseScore;
  } else if (task.category === 'incidente_solicitacao') {
    base = 9;
  } else if (task.category === 'tarefa_dev') {
    base = 7;
  } else if (task.category === 'apex') {
    base = 2;
  }
  if (base === null) return null;
  const count = task.subtasks ? task.subtasks.length : task.taskCount ?? 0;
  const adj = count <= 2 ? 1 : count <= 5 ? 0 : -1;
  return Math.min(10, Math.max(1, base + adj));
}

function jsonText(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function assertWriteScope(scope: McpScope): void {
  if (scope !== 'read_write') {
    throw new Error('Token MCP possui escopo somente leitura (read). Gere um token read_write para modificar dados.');
  }
}

export async function runMcpTool(
  drive: McpDriveClient,
  scope: McpScope,
  name: string,
  args: Record<string, unknown> = {}
): Promise<unknown> {
  switch (name) {
    case 'list_tasks': {
      const [tasksEnv, ratioEnv] = await Promise.all([
        drive.readDomain<TasksDomainData>('tasks.json'),
        drive.readDomain<RatioDomainData>('ratio.json'),
      ]);
      const items = tasksEnv?.data?.items ?? [];
      const ratio = ratioEnv?.data ?? null;
      const status = typeof args.status === 'string' ? args.status : 'pending';
      const search = typeof args.search === 'string' ? args.search.trim().toLowerCase() : '';
      const department = typeof args.department === 'string' ? args.department.trim().toLowerCase() : '';
      const scheduledOnly = Boolean(args.scheduledOnly);
      const minPriority = typeof args.minPriority === 'number' ? args.minPriority : null;

      const filtered = items
        .map((t) => ({
          id: t.id,
          title: t.title,
          priority: computePriorityScore(t, ratio),
          category: t.category,
          labels: t.labels ?? [],
          scheduledAt: t.scheduledAt ?? null,
          completed: t.completed,
          subtasks: t.subtasks ?? [],
          notes: t.notes ?? null,
        }))
        .filter((t) => {
          if (status === 'pending' && t.completed) return false;
          if (status === 'completed' && !t.completed) return false;
          if (scheduledOnly && !t.scheduledAt) return false;
          if (minPriority !== null && (t.priority === null || t.priority < minPriority)) return false;
          if (department && !t.labels.some((l) => l.toLowerCase() === department)) return false;
          if (search && !`${t.title} ${t.notes ?? ''} ${t.labels.join(' ')}`.toLowerCase().includes(search)) {
            return false;
          }
          return true;
        })
        .sort((a, b) => (b.priority ?? 11) - (a.priority ?? 11));

      return { count: filtered.length, tasks: filtered };
    }

    case 'list_notes': {
      const notesEnv = await drive.readDomain<StoredNote[]>('notes.json');
      const notes = notesEnv?.data ?? [];
      const search = typeof args.search === 'string' ? args.search.trim().toLowerCase() : '';
      const limit = typeof args.limit === 'number' ? Math.min(100, Math.max(1, args.limit)) : 30;
      const filtered = notes
        .filter((n) => !search || `${n.title} ${n.body}`.toLowerCase().includes(search))
        .slice(0, limit)
        .map((n) => ({
          id: n.id,
          title: n.title,
          snippet: n.body.replace(/\s+/g, ' ').trim().slice(0, 180),
          updatedAt: n.updatedAt,
        }));
      return { count: filtered.length, notes: filtered };
    }

    case 'read_note': {
      const notesEnv = await drive.readDomain<StoredNote[]>('notes.json');
      const notes = notesEnv?.data ?? [];
      const id = typeof args.id === 'string' ? args.id.trim() : '';
      const title = typeof args.title === 'string' ? args.title.trim().toLowerCase() : '';
      const found = notes.find(
        (n) => (id && n.id === id) || (title && n.title.trim().toLowerCase() === title)
      );
      if (!found) return { found: false, error: 'Nota não encontrada.' };
      return { found: true, note: found };
    }

    case 'get_projects_and_goals': {
      const env = await drive.readDomain<Record<string, unknown>>('projects-goals.json');
      return env?.data ?? { projects: [], goals: [] };
    }

    case 'get_cycle_summary': {
      const env = await drive.readDomain<Record<string, unknown>>('cycles.json');
      return { cycles: env?.data ?? {} };
    }

    case 'get_cronos_summary': {
      const env = await drive.readDomain<
        Array<{ id: string; title: string; project?: string; startedAt: number; durationSec: number }>
      >('time-entries.json');
      const entries = env?.data ?? [];
      const days = typeof args.days === 'number' ? Math.max(1, args.days) : 30;
      const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
      const recent = entries.filter((e) => (e.startedAt ?? 0) >= cutoff);
      const totalSeconds = recent.reduce((acc, e) => acc + (e.durationSec || 0), 0);
      const byProject: Record<string, number> = {};
      for (const e of recent) {
        const key = e.project || 'Sem projeto';
        byProject[key] = (byProject[key] ?? 0) + (e.durationSec || 0);
      }
      return {
        days,
        entriesCount: recent.length,
        totalHours: Math.round((totalSeconds / 3600) * 100) / 100,
        hoursByProject: Object.fromEntries(
          Object.entries(byProject).map(([k, sec]) => [k, Math.round((sec / 3600) * 100) / 100])
        ),
      };
    }

    case 'get_finance_summary': {
      const env = await drive.readDomain<{
        incomes?: Array<{ amount: number; date: string; description: string; incomeType: string }>;
        expenses?: Array<{ amount: number; date: string; description: string; expenseType: string; situation: string }>;
      }>('finance-ledger.json');
      const month = typeof args.month === 'string' ? args.month.trim() : '';
      const incomes = (env?.data?.incomes ?? []).filter((i) => !month || i.date.startsWith(month));
      const expenses = (env?.data?.expenses ?? []).filter((e) => !month || e.date.startsWith(month));
      const totalIn = incomes.reduce((s, i) => s + (Number(i.amount) || 0), 0);
      const totalOut = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      return {
        month: month || 'all',
        incomesCount: incomes.length,
        expensesCount: expenses.length,
        totalIn: Math.round(totalIn * 100) / 100,
        totalOut: Math.round(totalOut * 100) / 100,
        balance: Math.round((totalIn - totalOut) * 100) / 100,
      };
    }

    case 'create_task': {
      assertWriteScope(scope);
      const title = String(args.title ?? '').trim();
      if (!title) throw new Error('O campo title é obrigatório.');
      const [tasksEnv, ratioEnv] = await Promise.all([
        drive.readDomain<TasksDomainData>('tasks.json'),
        drive.readDomain<RatioDomainData>('ratio.json'),
      ]);
      const data: TasksDomainData = tasksEnv?.data ?? { items: [], tombstones: [] };
      const now = Date.now();
      const scheduledAt = typeof args.scheduledAt === 'string' && args.scheduledAt.trim() ? args.scheduledAt.trim() : undefined;
      const subtasksInput = Array.isArray(args.subtasks) ? args.subtasks : [];
      const subtasks: StoredSubtask[] = subtasksInput
        .map((s) => String(s).trim())
        .filter(Boolean)
        .map((s) => ({ id: crypto.randomUUID(), title: s, completed: false }));
      const labels = Array.isArray(args.labels)
        ? args.labels.map((l) => String(l).trim()).filter(Boolean)
        : [];
      const newTask: StoredTask = {
        id: crypto.randomUUID(),
        title,
        code: null,
        category: scheduledAt ? 'agendado' : typeof args.category === 'string' ? args.category : 'pessoal',
        taskCount: subtasks.length,
        ...(subtasks.length > 0 ? { subtasks } : {}),
        labels,
        ...(scheduledAt ? { scheduledAt } : {}),
        ...(typeof args.notes === 'string' && args.notes.trim() ? { notes: args.notes.trim() } : {}),
        completed: false,
        createdAt: new Date(now).toISOString(),
        updatedAt: now,
      };
      await drive.writeDomain('tasks.json', {
        items: [newTask, ...data.items],
        tombstones: data.tombstones ?? [],
      }, now);
      return {
        created: true,
        task: {
          ...newTask,
          priority: computePriorityScore(newTask, ratioEnv?.data ?? null),
        },
      };
    }

    case 'update_task': {
      assertWriteScope(scope);
      const taskId = String(args.taskId ?? '').trim();
      if (!taskId) throw new Error('O campo taskId é obrigatório.');
      const tasksEnv = await drive.readDomain<TasksDomainData>('tasks.json');
      const data: TasksDomainData = tasksEnv?.data ?? { items: [], tombstones: [] };
      const idx = data.items.findIndex((t) => t.id === taskId);
      if (idx === -1) throw new Error(`Tarefa ${taskId} não encontrada.`);
      const now = Date.now();
      const prev = data.items[idx];
      const updated: StoredTask = {
        ...prev,
        ...(typeof args.title === 'string' && args.title.trim() ? { title: args.title.trim() } : {}),
        ...(typeof args.notes === 'string' ? { notes: args.notes.trim() || undefined } : {}),
        ...(typeof args.scheduledAt === 'string' ? { scheduledAt: args.scheduledAt.trim() || undefined } : {}),
        ...(Array.isArray(args.labels) ? { labels: args.labels.map((l) => String(l).trim()).filter(Boolean) } : {}),
        updatedAt: now,
      };
      const nextItems = [...data.items];
      nextItems[idx] = updated;
      await drive.writeDomain('tasks.json', { items: nextItems, tombstones: data.tombstones ?? [] }, now);
      return { updated: true, task: updated };
    }

    case 'complete_task': {
      assertWriteScope(scope);
      const taskId = String(args.taskId ?? '').trim();
      if (!taskId) throw new Error('O campo taskId é obrigatório.');
      const completed = typeof args.completed === 'boolean' ? args.completed : true;
      const tasksEnv = await drive.readDomain<TasksDomainData>('tasks.json');
      const data: TasksDomainData = tasksEnv?.data ?? { items: [], tombstones: [] };
      const idx = data.items.findIndex((t) => t.id === taskId);
      if (idx === -1) throw new Error(`Tarefa ${taskId} não encontrada.`);
      const now = Date.now();
      const nextItems = [...data.items];
      nextItems[idx] = {
        ...data.items[idx],
        completed,
        completedAt: completed ? new Date(now).toISOString() : undefined,
        updatedAt: now,
      };
      await drive.writeDomain('tasks.json', { items: nextItems, tombstones: data.tombstones ?? [] }, now);
      return { updated: true, taskId, completed };
    }

    case 'toggle_subtask': {
      assertWriteScope(scope);
      const taskId = String(args.taskId ?? '').trim();
      if (!taskId) throw new Error('O campo taskId é obrigatório.');
      const tasksEnv = await drive.readDomain<TasksDomainData>('tasks.json');
      const data: TasksDomainData = tasksEnv?.data ?? { items: [], tombstones: [] };
      const idx = data.items.findIndex((t) => t.id === taskId);
      if (idx === -1) throw new Error(`Tarefa ${taskId} não encontrada.`);
      const task = data.items[idx];
      const subs = [...(task.subtasks ?? [])];
      const subIdx =
        typeof args.subtaskId === 'string'
          ? subs.findIndex((s) => s.id === args.subtaskId)
          : typeof args.index === 'number'
            ? args.index
            : -1;
      if (subIdx < 0 || subIdx >= subs.length) {
        throw new Error('Subtarefa não encontrada.');
      }
      const nextCompleted =
        typeof args.completed === 'boolean' ? args.completed : !subs[subIdx].completed;
      subs[subIdx] = { ...subs[subIdx], completed: nextCompleted };
      const now = Date.now();
      const nextItems = [...data.items];
      nextItems[idx] = { ...task, subtasks: subs, updatedAt: now };
      await drive.writeDomain('tasks.json', { items: nextItems, tombstones: data.tombstones ?? [] }, now);
      return { updated: true, taskId, subtask: subs[subIdx] };
    }

    case 'create_note': {
      assertWriteScope(scope);
      const title = String(args.title ?? '').trim();
      const body = String(args.body ?? '');
      if (!title) throw new Error('O campo title é obrigatório.');
      const notesEnv = await drive.readDomain<StoredNote[]>('notes.json');
      const notes = notesEnv?.data ?? [];
      const now = Date.now();
      const created: StoredNote = {
        id: crypto.randomUUID(),
        title,
        body,
        updatedAt: new Date(now).toISOString(),
      };
      await drive.writeDomain('notes.json', [created, ...notes], now);
      return { created: true, note: created };
    }

    case 'append_to_note': {
      assertWriteScope(scope);
      const noteId = String(args.noteId ?? '').trim();
      const text = String(args.text ?? '');
      if (!noteId || !text) throw new Error('Os campos noteId e text são obrigatórios.');
      const notesEnv = await drive.readDomain<StoredNote[]>('notes.json');
      const notes = notesEnv?.data ?? [];
      const idx = notes.findIndex((n) => n.id === noteId);
      if (idx === -1) throw new Error(`Nota ${noteId} não encontrada.`);
      const now = Date.now();
      const nextNotes = [...notes];
      nextNotes[idx] = {
        ...notes[idx],
        body: `${notes[idx].body.trimEnd()}\n\n${text}`.trim(),
        updatedAt: new Date(now).toISOString(),
      };
      await drive.writeDomain('notes.json', nextNotes, now);
      return { updated: true, noteId };
    }

    default:
      throw new Error(`Ferramenta MCP desconhecida: ${name}`);
  }
}

export function registerImpluviumMcpTools(
  server: McpServer,
  drive: McpDriveClient,
  scope: McpScope
): void {
  server.tool(
    'list_tasks',
    'Lista tarefas do Ratio com filtros opcionais de status, prioridade mínima, departamento, agendadas ou busca textual.',
    {
      status: z.enum(['pending', 'completed', 'all']).optional(),
      minPriority: z.number().int().min(1).max(10).optional(),
      department: z.string().optional(),
      scheduledOnly: z.boolean().optional(),
      search: z.string().optional(),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'list_tasks', args))
  );

  server.tool(
    'list_notes',
    'Lista e busca notas do Gravitus (retorna título, trecho e data).',
    {
      search: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'list_notes', args))
  );

  server.tool(
    'read_note',
    'Lê o conteúdo Markdown completo de uma nota do Gravitus por id ou título exato.',
    {
      id: z.string().optional(),
      title: z.string().optional(),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'read_note', args))
  );

  server.tool(
    'get_projects_and_goals',
    'Retorna projetos e metas cadastrados no Impluvium.',
    {},
    async () => jsonText(await runMcpTool(drive, scope, 'get_projects_and_goals'))
  );

  server.tool(
    'get_cycle_summary',
    'Retorna retrospectivas e datas importantes de Anos e Ciclos.',
    {},
    async () => jsonText(await runMcpTool(drive, scope, 'get_cycle_summary'))
  );

  server.tool(
    'get_cronos_summary',
    'Retorna resumo de horas registradas no Cronos por projeto nos últimos N dias.',
    { days: z.number().int().min(1).max(365).optional() },
    async (args) => jsonText(await runMcpTool(drive, scope, 'get_cronos_summary', args))
  );

  server.tool(
    'get_finance_summary',
    'Retorna resumo financeiro (entradas, saídas e saldo) do Finance Ledger para um mês (YYYY-MM) ou total.',
    { month: z.string().optional() },
    async (args) => jsonText(await runMcpTool(drive, scope, 'get_finance_summary', args))
  );

  server.tool(
    'create_task',
    'Cria uma nova tarefa no Ratio com cálculo automático de prioridade, subtarefas e etiquetas.',
    {
      title: z.string().min(1).max(300),
      category: z.string().max(64).optional(),
      labels: z.array(z.string().max(64)).max(30).optional(),
      subtasks: z.array(z.string().max(300)).max(50).optional(),
      scheduledAt: z.string().max(64).optional(),
      notes: z.string().max(10_000).optional(),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'create_task', args))
  );

  server.tool(
    'update_task',
    'Atualiza título, notas, agendamento ou etiquetas de uma tarefa existente.',
    {
      taskId: z.string().min(1).max(128),
      title: z.string().max(300).optional(),
      notes: z.string().max(10_000).optional(),
      scheduledAt: z.string().max(64).optional(),
      labels: z.array(z.string().max(64)).max(30).optional(),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'update_task', args))
  );

  server.tool(
    'complete_task',
    'Marca uma tarefa como concluída ou reaberta.',
    {
      taskId: z.string().min(1),
      completed: z.boolean().optional(),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'complete_task', args))
  );

  server.tool(
    'toggle_subtask',
    'Marca ou desmarca uma subtarefa por subtaskId ou índice (0-based).',
    {
      taskId: z.string().min(1),
      subtaskId: z.string().optional(),
      index: z.number().int().min(0).optional(),
      completed: z.boolean().optional(),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'toggle_subtask', args))
  );

  server.tool(
    'create_note',
    'Cria uma nova nota Markdown no Gravitus.',
    {
      title: z.string().min(1).max(300),
      body: z.string().max(100_000),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'create_note', args))
  );

  server.tool(
    'append_to_note',
    'Acrescenta texto Markdown ao final de uma nota existente do Gravitus.',
    {
      noteId: z.string().min(1).max(128),
      text: z.string().min(1).max(100_000),
    },
    async (args) => jsonText(await runMcpTool(drive, scope, 'append_to_note', args))
  );
}
