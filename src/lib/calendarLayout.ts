export interface TimedLayoutInput {
  id: string;
  startMinutes: number;
  endMinutes: number;
}

export interface TimedLayoutResult {
  id: string;
  leftPercent: number;
  widthPercent: number;
  zIndex: number;
}

/**
 * Notion Calendar-inspired overlapping event layout:
 * - Longer/earlier container events stay full width in the back.
 * - Events starting later inside a container cascade/indent cleanly on top.
 * - Events starting at nearly the same time split the available width side-by-side.
 */
export function layoutOverlappingEvents(
  items: TimedLayoutInput[]
): Map<string, TimedLayoutResult> {
  const result = new Map<string, TimedLayoutResult>();
  if (items.length === 0) return result;

  const sorted = [...items].sort((a, b) => {
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    const durA = a.endMinutes - a.startMinutes;
    const durB = b.endMinutes - b.startMinutes;
    if (durB !== durA) return durB - durA;
    return a.id.localeCompare(b.id);
  });

  // Group into connected overlapping clusters
  const clusters: TimedLayoutInput[][] = [];
  let currentCluster: TimedLayoutInput[] = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    const safeEnd = Math.max(item.startMinutes + 20, item.endMinutes);
    if (currentCluster.length === 0 || item.startMinutes < clusterEnd) {
      currentCluster.push({ ...item, endMinutes: safeEnd });
      clusterEnd = Math.max(clusterEnd, safeEnd);
    } else {
      clusters.push(currentCluster);
      currentCluster = [{ ...item, endMinutes: safeEnd }];
      clusterEnd = safeEnd;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const CASCADE_STEP_PCT = 6.5;

  for (const cluster of clusters) {
    interface Placed {
      item: TimedLayoutInput;
      nestDepth: number;
      leftPercent: number;
      widthPercent: number;
      zIndex: number;
    }
    const placed: Placed[] = [];

    // Group events that start within 15 minutes of each other as concurrent siblings
    let i = 0;
    while (i < cluster.length) {
      const groupStart = cluster[i].startMinutes;
      const concurrent: TimedLayoutInput[] = [cluster[i]];
      let j = i + 1;
      while (j < cluster.length && cluster[j].startMinutes - groupStart < 15) {
        concurrent.push(cluster[j]);
        j += 1;
      }

      // Determine nesting depth from any earlier-started active container overlapping this group
      const activeContainers = placed.filter(
        (p) =>
          p.item.startMinutes <= groupStart - 15 &&
          p.item.endMinutes > groupStart
      );

      const nestDepth =
        activeContainers.length > 0
          ? Math.max(...activeContainers.map((c) => c.nestDepth)) + 1
          : 0;

      const baseLeft = Math.min(42, nestDepth * CASCADE_STEP_PCT);
      const availableWidth = Math.max(24, 100 - baseLeft);
      const colWidth = availableWidth / concurrent.length;

      concurrent.forEach((ev, colIdx) => {
        const leftPercent = baseLeft + colIdx * colWidth;
        const widthPercent = colWidth;
        const zIndex = 2 + nestDepth * 4 + colIdx;

        const entry: Placed = {
          item: ev,
          nestDepth,
          leftPercent,
          widthPercent,
          zIndex,
        };
        placed.push(entry);
        result.set(ev.id, {
          id: ev.id,
          leftPercent,
          widthPercent,
          zIndex,
        });
      });

      i = j;
    }
  }

  return result;
}
