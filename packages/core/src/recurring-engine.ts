import type {
  BillParticipantInput,
  RecurringBundleCalcInput,
  RecurringBundleCalcResult,
  RecurringItemCalcResult,
  RecurringItemSplitMode,
  RecurringParticipantBreakdown,
  RecurringParticipantShareResult,
} from './types';

/**
 * Deterministically allocate `totalSatang` across `weights` using the
 * largest-remainder (Hamilton) method so sum(result) === totalSatang.
 */
function allocateSatangByWeights(totalSatang: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];
  if (totalSatang === 0) return new Array<number>(count).fill(0);

  const weightSum = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (weightSum <= 0) {
    const base = Math.floor(totalSatang / count);
    const rem = totalSatang % count;
    return weights.map((_, idx) => base + (idx < rem ? 1 : 0));
  }

  const shares = new Array<number>(count).fill(0);
  const remainders: Array<{ index: number; rem: number }> = [];
  let allocated = 0;

  for (let i = 0; i < count; i++) {
    const w = Math.max(0, weights[i] ?? 0);
    const exactNumerator = totalSatang * w;
    const floorVal = Math.floor(exactNumerator / weightSum);
    const rem = exactNumerator % weightSum;
    shares[i] = floorVal;
    allocated += floorVal;
    remainders.push({ index: i, rem });
  }

  let leftover = totalSatang - allocated;
  remainders.sort((a, b) => {
    if (b.rem !== a.rem) return b.rem - a.rem;
    return a.index - b.index;
  });

  for (let i = 0; i < remainders.length && leftover > 0; i++) {
    const entry = remainders[i];
    if (entry !== undefined) {
      shares[entry.index] = (shares[entry.index] ?? 0) + 1;
      leftover--;
    }
  }

  return shares;
}

function resolveItemParticipants(
  allParticipants: BillParticipantInput[],
  assigneeIds?: string[],
): BillParticipantInput[] {
  if (!assigneeIds || assigneeIds.length === 0) {
    return allParticipants;
  }
  const set = new Set(assigneeIds);
  const filtered = allParticipants.filter((p) => set.has(p.id));
  return filtered.length > 0 ? filtered : allParticipants;
}

function splitSingleItem(params: {
  amountSatang: number;
  splitMode: RecurringItemSplitMode;
  splitWeights?: Record<string, number>;
  allParticipants: BillParticipantInput[];
  assigneeIds?: string[];
}): Record<string, number> {
  const { amountSatang, splitMode, splitWeights, allParticipants, assigneeIds } = params;
  const targetParticipants = resolveItemParticipants(allParticipants, assigneeIds);

  const weights = targetParticipants.map((p) => {
    if (splitMode === 'EQUAL') return 1;
    const w = splitWeights?.[p.id];
    return typeof w === 'number' && Number.isFinite(w) && w >= 0 ? w : 0;
  });

  const allocated = allocateSatangByWeights(amountSatang, weights);
  const result: Record<string, number> = {};
  for (const p of allParticipants) {
    result[p.id] = 0;
  }
  targetParticipants.forEach((p, idx) => {
    result[p.id] = allocated[idx] ?? 0;
  });

  return result;
}

/**
 * Calculate a monthly recurring bill (single or multi-item bundle with mixed
 * FIXED + VARIABLE items, per-item EQUAL / PERCENTAGE / FIXED_SHARE splits,
 * and optional one-time extra items) using exact integer satang math.
 */
export function calculateRecurringMonthlyBill(
  input: RecurringBundleCalcInput,
): RecurringBundleCalcResult {
  const { participants, items, actualAmountsByItemId = {}, oneTimeItems = [] } = input;
  if (participants.length === 0) {
    throw new Error('At least one participant is required');
  }

  const itemResults: RecurringItemCalcResult[] = [];
  const breakdownByParticipant = new Map<string, RecurringParticipantBreakdown[]>();
  const totalsByParticipant = new Map<string, number>();

  for (const p of participants) {
    breakdownByParticipant.set(p.id, []);
    totalsByParticipant.set(p.id, 0);
  }

  for (const item of items) {
    let actualAmountSatang: number;
    const override = actualAmountsByItemId[item.id];

    if (override !== undefined) {
      actualAmountSatang = Math.round(override);
    } else if (item.pricingMode === 'FIXED') {
      if (item.fixedAmountSatang !== undefined) {
        actualAmountSatang = Math.round(item.fixedAmountSatang);
      } else if (item.splitMode === 'FIXED_SHARE' && item.splitWeights) {
        actualAmountSatang = Object.values(item.splitWeights).reduce(
          (acc, v) => acc + Math.max(0, Math.round(v)),
          0,
        );
      } else {
        actualAmountSatang = Math.round(item.lastAmountSatang ?? 0);
      }
    } else {
      actualAmountSatang = Math.round(item.lastAmountSatang ?? item.fixedAmountSatang ?? 0);
    }

    if (actualAmountSatang < 0) {
      throw new Error(`Item "${item.name}" has negative amount`);
    }

    const sharesByParticipantId = splitSingleItem({
      amountSatang: actualAmountSatang,
      splitMode: item.splitMode,
      splitWeights: item.splitWeights,
      allParticipants: participants,
      assigneeIds: item.assigneeIds,
    });

    itemResults.push({
      id: item.id,
      name: item.name,
      pricingMode: item.pricingMode,
      splitMode: item.splitMode,
      actualAmountSatang,
      lastAmountSatang: item.lastAmountSatang ?? null,
      sharesByParticipantId,
    });

    for (const p of participants) {
      const share = sharesByParticipantId[p.id] ?? 0;
      if (share > 0) {
        breakdownByParticipant.get(p.id)?.push({
          itemId: item.id,
          itemName: item.name,
          amountSatang: share,
        });
      }
      totalsByParticipant.set(p.id, (totalsByParticipant.get(p.id) ?? 0) + share);
    }
  }

  oneTimeItems.forEach((extra, idx) => {
    const id = extra.id ?? `one-time-${idx + 1}`;
    const actualAmountSatang = Math.round(extra.amountSatang);
    if (actualAmountSatang < 0) {
      throw new Error(`One-time item "${extra.name}" has negative amount`);
    }
    const splitMode: RecurringItemSplitMode = extra.splitMode ?? 'EQUAL';

    const sharesByParticipantId = splitSingleItem({
      amountSatang: actualAmountSatang,
      splitMode,
      splitWeights: extra.splitWeights,
      allParticipants: participants,
      assigneeIds: extra.assigneeIds,
    });

    itemResults.push({
      id,
      name: extra.name,
      pricingMode: 'ONE_TIME',
      splitMode,
      actualAmountSatang,
      lastAmountSatang: null,
      sharesByParticipantId,
    });

    for (const p of participants) {
      const share = sharesByParticipantId[p.id] ?? 0;
      if (share > 0) {
        breakdownByParticipant.get(p.id)?.push({
          itemId: id,
          itemName: extra.name,
          amountSatang: share,
        });
      }
      totalsByParticipant.set(p.id, (totalsByParticipant.get(p.id) ?? 0) + share);
    }
  });

  const shares: RecurringParticipantShareResult[] = participants.map((p) => ({
    participantId: p.id,
    name: p.name,
    totalSatang: totalsByParticipant.get(p.id) ?? 0,
    breakdown: breakdownByParticipant.get(p.id) ?? [],
  }));

  const grandTotalSatang = itemResults.reduce((acc, it) => acc + it.actualAmountSatang, 0);

  return {
    grandTotalSatang,
    items: itemResults,
    shares,
  };
}
