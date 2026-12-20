import { describe, it, expect } from 'vitest';
import {
  computeGoalTaskRollup,
  computeProjectRollup,
  formatTaskTitleWithCode,
  mergeProjectsGoalsState,
  type GoalItem,
} from '../src/lib/projectsGoals';
import type { PriorityTask } from '../src/lib/priority';

function makeTask(id: string, completed: boolean, goalId?: string): PriorityTask {
  return {
    id,
    title: `Task ${id}`,
    code: null,
    category: 'pessoal',
    taskCount: 1,
    labels: [],
    completed,
    createdAt: '2026-12-20T12:00:00Z',
    goalId,
  };
}

describe('Projects & Goals domain logic', () => {
  it('computes Goal task rollup and percentage accurately', () => {
    const tasks = [
      makeTask('1', true, 'g1'),
      makeTask('2', false, 'g1'),
      makeTask('3', true, 'g1'),
      makeTask('4', true, 'g2'),
    ];
    expect(computeGoalTaskRollup('g1', tasks)).toEqual({
      totalTasks: 3,
      completedTasks: 2,
      percentComplete: 67,
    });
    expect(computeGoalTaskRollup('g-empty', tasks)).toEqual({
      totalTasks: 0,
      completedTasks: 0,
      percentComplete: 0,
    });
  });

  it('computes Project rollup across associated Goals and Tasks', () => {
    const goals: GoalItem[] = [
      {
        id: 'g1',
        name: 'Infra',
        status: 'Em execução',
        planningYear: 2027,
        cycleId: '2027-c1',
        projectId: 'p1',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'g2',
        name: 'Virtualização',
        status: 'Finalizado',
        planningYear: 2027,
        cycleId: '2027-c1',
        projectId: 'p1',
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const tasks = [
      makeTask('1', true, 'g1'),
      makeTask('2', false, 'g1'),
      makeTask('3', true, 'g2'),
    ];
    expect(computeProjectRollup('p1', goals, tasks)).toEqual({
      totalGoals: 2,
      completedGoals: 1,
      totalTasks: 3,
      completedTasks: 2,
      percentComplete: 67,
    });
  });

  it('formats task title with sub-department code without duplicating prefix', () => {
    expect(formatTaskTitleWithCode('fipb', 'Pagar CEMIG')).toBe('FIPB - Pagar CEMIG');
    expect(formatTaskTitleWithCode('FIPB', 'FIPB - Pagar CEMIG')).toBe('FIPB - Pagar CEMIG');
  });

  it('merges state by updatedAt without losing local or remote items', () => {
    const merged = mergeProjectsGoalsState(
      {
        subDepartments: [{ id: 'sd1', parentLabelName: 'Finanças', code: 'FIPB', name: 'Pay Bills', updatedAt: 200 }],
        projects: [],
        goals: [],
      },
      {
        subDepartments: [
          { id: 'sd1', parentLabelName: 'Finanças', code: 'FIPB', name: 'Old', updatedAt: 100 },
          { id: 'sd2', parentLabelName: 'Casa', code: 'CAMN', name: 'Manutenção', updatedAt: 150 },
        ],
        projects: [],
        goals: [],
      },
    );
    expect(merged.subDepartments).toHaveLength(2);
    expect(merged.subDepartments.find((s) => s.id === 'sd1')?.name).toBe('Pay Bills');
  });
});
