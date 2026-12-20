export type DropPlacement = 'before' | 'after';

export interface ReorderDropTarget {
  id: string;
  placement: DropPlacement;
}

/**
 * Determines whether a drag cursor is in the upper or lower half of a row.
 */
export function getDropPlacement(
  clientY: number,
  rect: { top: number; height: number },
): DropPlacement {
  return clientY < rect.top + rect.height / 2 ? 'before' : 'after';
}

/**
 * Computes the destination array index when moving `fromIdx` relative to `targetIdx`.
 */
export function computeReorderInsertIndex(
  fromIdx: number,
  targetIdx: number,
  placement: DropPlacement,
): number {
  if (fromIdx === targetIdx) return fromIdx;
  if (fromIdx < targetIdx) {
    return placement === 'after' ? targetIdx : targetIdx - 1;
  }
  return placement === 'before' ? targetIdx : targetIdx + 1;
}

/**
 * Reorders an array immutably using a before/after drop placement.
 */
export function reorderByDrop<T>(
  list: T[],
  fromIdx: number,
  targetIdx: number,
  placement: DropPlacement,
): T[] {
  if (fromIdx < 0 || targetIdx < 0 || fromIdx >= list.length || targetIdx >= list.length) {
    return list;
  }
  const insertIdx = computeReorderInsertIndex(fromIdx, targetIdx, placement);
  if (insertIdx === fromIdx) return list;
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(insertIdx, 0, moved);
  return next;
}

/**
 * Returns Tailwind CSS classes that smoothly shift sibling rows up/down
 * to simulate space opening during a drag-and-drop reorder.
 */
export function getReorderShiftClass(
  itemIdx: number,
  fromIdx: number,
  targetIdx: number,
  placement: DropPlacement,
): string {
  if (fromIdx < 0 || targetIdx < 0 || itemIdx === fromIdx) return '';
  const insertIdx = computeReorderInsertIndex(fromIdx, targetIdx, placement);
  if (insertIdx === fromIdx) return '';
  if (fromIdx < insertIdx && itemIdx > fromIdx && itemIdx <= insertIdx) {
    return '-translate-y-1.5';
  }
  if (fromIdx > insertIdx && itemIdx >= insertIdx && itemIdx < fromIdx) {
    return 'translate-y-1.5';
  }
  return '';
}

/**
 * Tailwind classes for the 2px accent drop-target divider line.
 */
export const REORDER_DIVIDER_BASE =
  'pointer-events-none absolute left-1 right-1 z-20 h-0.5 rounded-full bg-accent transition-opacity duration-100';
