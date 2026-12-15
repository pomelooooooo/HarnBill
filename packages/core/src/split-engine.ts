import type {
  ParticipantShareResult,
  SplitEngineInput,
  SplitEngineResult,
} from './types';

/**
 * Deterministically allocate `totalToAllocate` integer satang across `weights`
 * using the largest-remainder (Hamilton) method so sum(result) === totalToAllocate.
 */
function allocateProportionally(totalToAllocate: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];
  if (totalToAllocate === 0) return new Array<number>(count).fill(0);

  const weightSum = weights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) {
    // Fallback to equal distribution when all weights are 0
    const base = Math.floor(totalToAllocate / count);
    const rem = totalToAllocate % count;
    return weights.map((_, idx) => base + (idx < rem ? 1 : 0));
  }

  const shares = new Array<number>(count).fill(0);
  const remainders: Array<{ index: number; rem: number }> = [];
  let allocated = 0;

  for (let i = 0; i < count; i++) {
    const w = weights[i] ?? 0;
    const exactNumerator = totalToAllocate * w;
    const floorVal = Math.floor(exactNumerator / weightSum);
    const rem = exactNumerator % weightSum;
    shares[i] = floorVal;
    allocated += floorVal;
    remainders.push({ index: i, rem });
  }

  let leftover = totalToAllocate - allocated;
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

/**
 * Pure integer satang split engine supporting EQUAL, ITEMIZED, and CUSTOM modes.
 * Guarantees sum(shares.totalSatang) === grandTotalSatang.
 */
export function calculateSplit(input: SplitEngineInput): SplitEngineResult {
  const { participants, mode } = input;
  if (participants.length === 0) {
    throw new Error('At least one participant is required');
  }

  if (mode === 'EQUAL') {
    const totalSatang = Math.round(input.totalSatang ?? 0);
    if (totalSatang < 0) {
      throw new Error('totalSatang must be non-negative');
    }

    const count = participants.length;
    const base = Math.floor(totalSatang / count);
    const remainder = totalSatang % count;

    const shares: ParticipantShareResult[] = participants.map((p, idx) => {
      const shareTotal = base + (idx < remainder ? 1 : 0);
      return {
        participantId: p.id,
        name: p.name,
        subtotalSatang: shareTotal,
        discountSatang: 0,
        serviceChargeSatang: 0,
        vatSatang: 0,
        totalSatang: shareTotal,
      };
    });

    return {
      mode,
      subtotalSatang: totalSatang,
      discountSatang: 0,
      serviceChargeSatang: 0,
      vatSatang: 0,
      grandTotalSatang: totalSatang,
      shares,
    };
  }

  if (mode === 'CUSTOM') {
    const shares: ParticipantShareResult[] = participants.map((p) => {
      const amount = Math.round(p.customAmountSatang ?? 0);
      if (amount < 0) {
        throw new Error(`customAmountSatang for "${p.name}" must be non-negative`);
      }
      return {
        participantId: p.id,
        name: p.name,
        subtotalSatang: amount,
        discountSatang: 0,
        serviceChargeSatang: 0,
        vatSatang: 0,
        totalSatang: amount,
      };
    });

    const grandTotalSatang = shares.reduce((acc, s) => acc + s.totalSatang, 0);

    return {
      mode,
      subtotalSatang: grandTotalSatang,
      discountSatang: 0,
      serviceChargeSatang: 0,
      vatSatang: 0,
      grandTotalSatang,
      shares,
    };
  }

  // ITEMIZED mode
  const items = input.items ?? [];
  const participantIndexMap = new Map<string, number>();
  participants.forEach((p, idx) => participantIndexMap.set(p.id, idx));

  const participantSubtotals = new Array<number>(participants.length).fill(0);

  for (const item of items) {
    const itemTotal = Math.round(item.priceSatang) * Math.round(item.quantity);
    if (itemTotal < 0) {
      throw new Error(`Item "${item.name}" has negative total`);
    }

    // Filter valid assignees preserving participant order for deterministic remainder allocation
    const assigneeSet = new Set(item.assigneeIds);
    const orderedAssigneeIndices: number[] = [];
    for (let i = 0; i < participants.length; i++) {
      const p = participants[i];
      if (p && assigneeSet.has(p.id)) {
        orderedAssigneeIndices.push(i);
      }
    }

    if (orderedAssigneeIndices.length === 0) {
      throw new Error(`Item "${item.name}" must be assigned to at least one valid participant`);
    }

    const k = orderedAssigneeIndices.length;
    const base = Math.floor(itemTotal / k);
    const rem = itemTotal % k;

    for (let j = 0; j < k; j++) {
      const pIdx = orderedAssigneeIndices[j];
      if (pIdx !== undefined) {
        participantSubtotals[pIdx] = (participantSubtotals[pIdx] ?? 0) + base + (j < rem ? 1 : 0);
      }
    }
  }

  const rawSubtotalSatang = participantSubtotals.reduce((acc, v) => acc + v, 0);
  const requestedDiscount = Math.round(input.discountSatang ?? 0);
  if (requestedDiscount < 0) {
    throw new Error('discountSatang must be non-negative');
  }
  const discountSatang = Math.min(requestedDiscount, rawSubtotalSatang);

  const participantDiscounts = allocateProportionally(discountSatang, participantSubtotals);
  const participantNetSubtotals = participantSubtotals.map(
    (sub, idx) => sub - (participantDiscounts[idx] ?? 0),
  );
  const netSubtotalSatang = rawSubtotalSatang - discountSatang;

  const scPercent = input.serviceChargePercent ?? 0;
  const serviceChargeSatang = Math.round((netSubtotalSatang * scPercent) / 100);
  const participantSCs = allocateProportionally(serviceChargeSatang, participantNetSubtotals);

  const participantTaxableBases = participantNetSubtotals.map(
    (net, idx) => net + (participantSCs[idx] ?? 0),
  );
  const taxableBaseSatang = netSubtotalSatang + serviceChargeSatang;

  const vatPercent = input.vatPercent ?? 0;
  const vatSatang = Math.round((taxableBaseSatang * vatPercent) / 100);
  const participantVats = allocateProportionally(vatSatang, participantTaxableBases);

  const shares: ParticipantShareResult[] = participants.map((p, idx) => {
    const sub = participantSubtotals[idx] ?? 0;
    const disc = participantDiscounts[idx] ?? 0;
    const sc = participantSCs[idx] ?? 0;
    const vat = participantVats[idx] ?? 0;
    const total = sub - disc + sc + vat;
    return {
      participantId: p.id,
      name: p.name,
      subtotalSatang: sub,
      discountSatang: disc,
      serviceChargeSatang: sc,
      vatSatang: vat,
      totalSatang: total,
    };
  });

  const grandTotalSatang = netSubtotalSatang + serviceChargeSatang + vatSatang;

  return {
    mode,
    subtotalSatang: rawSubtotalSatang,
    discountSatang,
    serviceChargeSatang,
    vatSatang,
    grandTotalSatang,
    shares,
  };
}
