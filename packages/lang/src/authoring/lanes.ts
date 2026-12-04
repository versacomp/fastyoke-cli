export interface LaneInput {
  initialLabel: string | null;
  /** Stage names in schema order. */
  stateLabels: readonly string[];
  /** Already in schema order. */
  transitions: readonly { from: string; to: string; eventType: string }[];
  stored: { main: string[]; side: string[] } | null;
}

/**
 * Lanes are a reading hint. With no stored lanes, the main path is the
 * greedy walk from the start stage: `advance` wins among actions that
 * leave the current stage, then the earlier schema entry. A self-loop
 * never extends the walk, and a revisit stops it. Every other stage is
 * a side path, in schema order.
 *
 * Stored lanes keep their order. Names that no longer exist drop. A name
 * in both groups stays on the main path. A name in neither appends to the
 * side, in schema order.
 */
export function classifyLanes(input: LaneInput): { main: string[]; side: string[] } {
  if (input.stored === null) return walkDefault(input);
  return applyStored(input.stateLabels, input.stored);
}

function walkDefault(input: LaneInput): { main: string[]; side: string[] } {
  if (input.initialLabel === null) {
    return { main: [], side: [...input.stateLabels] };
  }

  const visited = new Set<string>();
  const main: string[] = [];
  let current: string | null = input.initialLabel;

  while (current !== null && !visited.has(current)) {
    visited.add(current);
    main.push(current);

    const candidates: { to: string; index: number; advance: boolean }[] = [];
    for (let index = 0; index < input.transitions.length; index += 1) {
      const transition = input.transitions[index];
      if (!transition) continue;
      if (transition.from !== current) continue;
      if (transition.to === current) continue;
      if (visited.has(transition.to)) continue;
      candidates.push({
        to: transition.to,
        index,
        advance: transition.eventType === 'advance',
      });
    }
    candidates.sort((a, b) => {
      if (a.advance !== b.advance) return a.advance ? -1 : 1;
      return a.index - b.index;
    });
    current = candidates[0]?.to ?? null;
  }

  return {
    main,
    side: input.stateLabels.filter((label) => !visited.has(label)),
  };
}

function applyStored(
  stateLabels: readonly string[],
  stored: { main: string[]; side: string[] },
): { main: string[]; side: string[] } {
  const exists = new Set(stateLabels);
  const main: string[] = [];
  const onMain = new Set<string>();
  for (const label of stored.main) {
    if (!exists.has(label) || onMain.has(label)) continue;
    onMain.add(label);
    main.push(label);
  }

  const side: string[] = [];
  const onSide = new Set<string>();
  for (const label of stored.side) {
    if (!exists.has(label) || onMain.has(label) || onSide.has(label)) continue;
    onSide.add(label);
    side.push(label);
  }
  for (const label of stateLabels) {
    if (onMain.has(label) || onSide.has(label)) continue;
    onSide.add(label);
    side.push(label);
  }

  return { main, side };
}
