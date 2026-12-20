import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type RuleType = "FIXED" | "VARIABLE";
type Cadence = "WEEKLY" | "MONTHLY" | "YEARLY";
type SplitMode = "EQUAL" | "ITEMIZED" | "CUSTOM";
type RecurringItemPricingMode = "FIXED" | "VARIABLE";
type RecurringItemSplitMode = "EQUAL" | "PERCENTAGE" | "FIXED_SHARE";

interface MemberShareSpec {
  id?: string;
  user_id?: string | null;
  member_name: string;
  amount_satang?: number | null;
}

interface RecurringRuleItemSpec {
  id?: string;
  name: string;
  pricingMode: RecurringItemPricingMode;
  fixedAmountSatang?: number | null;
  lastAmountSatang?: number | null;
  splitMode?: RecurringItemSplitMode;
  splitWeights?: Record<string, number> | null;
}

interface RecurringRule {
  id: string;
  owner_id: string;
  group_id: string | null;
  payment_channel_id: string | null;
  service_id: string | null;
  title: string;
  description: string | null;
  rule_type: RuleType;
  split_mode: SplitMode;
  fixed_amount_satang: number | null;
  member_shares_json: MemberShareSpec[] | null;
  items_json: RecurringRuleItemSpec[] | null;
  cadence: Cadence;
  day_of_month: number | null;
  next_run_date: string;
  last_run_date: string | null;
  is_active: boolean;
}

function getBangkokDateString(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function daysInMonth(year: number, monthZeroIndexed: number): number {
  return new Date(Date.UTC(year, monthZeroIndexed + 1, 0)).getUTCDate();
}

function computeNextRunDate(
  currentDateStr: string,
  cadence: Cadence,
  preferredDayOfMonth: number | null
): string {
  const [yStr, mStr, dStr] = currentDateStr.split("-");
  const year = Number(yStr);
  const month = Number(mStr) - 1;
  const day = Number(dStr);

  if (cadence === "WEEKLY") {
    const next = new Date(Date.UTC(year, month, day + 7));
    return next.toISOString().slice(0, 10);
  }

  if (cadence === "YEARLY") {
    const targetYear = year + 1;
    const targetDay = Math.min(preferredDayOfMonth ?? day, daysInMonth(targetYear, month));
    const next = new Date(Date.UTC(targetYear, month, targetDay));
    return next.toISOString().slice(0, 10);
  }

  // MONTHLY (default)
  const nextMonthTotal = month + 1;
  const targetYear = year + Math.floor(nextMonthTotal / 12);
  const targetMonth = nextMonthTotal % 12;
  const targetDay = Math.min(preferredDayOfMonth ?? day, daysInMonth(targetYear, targetMonth));
  const next = new Date(Date.UTC(targetYear, targetMonth, targetDay));
  return next.toISOString().slice(0, 10);
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function formatSatangAsBaht(satang: number): string {
  return (satang / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function allocateAmountByWeights(amountSatang: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];
  const totalAmount = Math.max(0, Math.trunc(amountSatang));
  if (totalAmount === 0) return new Array(count).fill(0);

  const safeWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const weightSum = safeWeights.reduce((acc, w) => acc + w, 0);
  const effectiveWeights = weightSum > 0 ? safeWeights : new Array(count).fill(1);
  const effectiveSum = effectiveWeights.reduce((acc, w) => acc + w, 0);

  const exactShares = effectiveWeights.map((w) => (totalAmount * w) / effectiveSum);
  const floors = exactShares.map((val) => Math.floor(val));
  const remainder = totalAmount - floors.reduce((acc, f) => acc + f, 0);

  if (remainder > 0) {
    const ranked = exactShares
      .map((val, idx) => ({ idx, frac: val - floors[idx] }))
      .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.idx - b.idx));
    for (let i = 0; i < remainder; i += 1) {
      floors[ranked[i].idx] += 1;
    }
  }

  return floors;
}

function allocateItemShares(
  itemAmountSatang: number,
  participants: MemberShareSpec[],
  splitMode: RecurringItemSplitMode,
  splitWeights?: Record<string, number> | null
): number[] {
  if (participants.length === 0) return [];
  const totalAmount = Math.max(0, Math.trunc(itemAmountSatang));

  if (splitMode === "EQUAL" || !splitWeights) {
    return allocateAmountByWeights(totalAmount, new Array(participants.length).fill(1));
  }

  const weights = participants.map((p) => {
    const key = p.id ?? p.user_id ?? p.member_name;
    const w = splitWeights[key] ?? splitWeights[p.member_name] ?? 0;
    return Number.isFinite(w) && w >= 0 ? w : 0;
  });

  if (splitMode === "FIXED_SHARE") {
    const exactSum = weights.reduce((acc, w) => acc + Math.trunc(w), 0);
    if (exactSum === totalAmount) {
      return weights.map((w) => Math.trunc(w));
    }
  }

  return allocateAmountByWeights(totalAmount, weights);
}

function allocateLegacyFixedShares(
  rule: RecurringRule
): { totalSatang: number; shares: Array<{ user_id: string | null; member_name: string; amount_satang: number }> } {
  const specs = Array.isArray(rule.member_shares_json) ? rule.member_shares_json : [];
  if (specs.length === 0) {
    const totalSatang = Math.max(0, Math.trunc(rule.fixed_amount_satang ?? 0));
    return { totalSatang, shares: [] };
  }

  const allHaveExplicitAmounts = specs.every(
    (s) => typeof s.amount_satang === "number" && Number.isFinite(s.amount_satang) && s.amount_satang >= 0
  );

  if (allHaveExplicitAmounts) {
    const shares = specs.map((s) => ({
      user_id: s.user_id ?? null,
      member_name: s.member_name || "Member",
      amount_satang: Math.trunc(s.amount_satang!),
    }));
    const totalSatang = shares.reduce((acc, s) => acc + s.amount_satang, 0);
    return { totalSatang, shares };
  }

  const totalSatang = Math.max(0, Math.trunc(rule.fixed_amount_satang ?? 0));
  const allocations = allocateAmountByWeights(totalSatang, new Array(specs.length).fill(1));
  const shares = specs.map((s, idx) => ({
    user_id: s.user_id ?? null,
    member_name: s.member_name || `Member ${idx + 1}`,
    amount_satang: allocations[idx] ?? 0,
  }));

  return { totalSatang, shares };
}

async function resolvePaymentChannelId(
  supabase: ReturnType<typeof createClient>,
  rule: RecurringRule
): Promise<string | null> {
  if (rule.payment_channel_id) {
    return rule.payment_channel_id;
  }
  const { data } = await supabase
    .from("payment_channels")
    .select("id")
    .eq("user_id", rule.owner_id)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (authHeader !== `Bearer ${serviceRoleKey}`) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const today = getBangkokDateString();

  const { data: rules, error: fetchError } = await supabase
    .from("recurring_rules")
    .select("*")
    .eq("is_active", true)
    .lte("next_run_date", today);

  if (fetchError) {
    return new Response(
      JSON.stringify({ ok: false, error: fetchError.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  const dueRules = (rules ?? []) as RecurringRule[];
  let createdFixed = 0;
  let createdVariable = 0;
  const errors: Array<{ ruleId: string; message: string }> = [];

  for (const rule of dueRules) {
    try {
      const paymentChannelId = await resolvePaymentChannelId(supabase, rule);
      const bundleItems = Array.isArray(rule.items_json) ? rule.items_json : [];
      const participants = Array.isArray(rule.member_shares_json) ? rule.member_shares_json : [];

      if (bundleItems.length > 0) {
        const hasVariableItem = bundleItems.some((item) => item.pricingMode === "VARIABLE");

        if (!hasVariableItem) {
          // All items in bundle are FIXED -> compute per-item shares and create OPEN bill + bill_items + bill_shares
          const participantTotals = new Array(participants.length).fill(0);
          const itemRowsData = bundleItems.map((item, idx) => {
            const amountSatang = Math.max(0, Math.trunc(item.fixedAmountSatang ?? 0));
            const perItemAlloc = allocateItemShares(
              amountSatang,
              participants,
              item.splitMode ?? "EQUAL",
              item.splitWeights
            );
            perItemAlloc.forEach((val, pIdx) => {
              participantTotals[pIdx] += val;
            });
            return {
              name: item.name,
              quantity: 1,
              unit_price_satang: amountSatang,
              total_satang: amountSatang,
              sort_order: idx,
            };
          });

          const grandTotalSatang = itemRowsData.reduce((acc, it) => acc + it.total_satang, 0);

          const { data: bill, error: billError } = await supabase
            .from("bills")
            .insert({
              owner_id: rule.owner_id,
              group_id: rule.group_id,
              payment_channel_id: paymentChannelId,
              recurring_rule_id: rule.id,
              title: rule.title,
              description: rule.description,
              currency: "THB",
              split_mode: bundleItems.length > 1 ? "ITEMIZED" : rule.split_mode,
              status: "OPEN",
              subtotal_satang: grandTotalSatang,
              discount_satang: 0,
              service_charge_bps: 0,
              vat_bps: 0,
              grand_total_satang: grandTotalSatang,
              due_date: today,
            })
            .select("id")
            .single();

          if (billError || !bill) {
            throw new Error(billError?.message ?? "Failed to create FIXED bundle bill");
          }

          const { error: itemsError } = await supabase
            .from("bill_items")
            .insert(itemRowsData.map((it) => ({ ...it, bill_id: bill.id })));

          if (itemsError) {
            throw new Error(`Failed to create bill_items: ${itemsError.message}`);
          }

          if (participants.length > 0) {
            const shareRows = await Promise.all(
              participants.map(async (p, index) => {
                const rawToken = `${bill.id}:${index}:${crypto.randomUUID()}`;
                const guestTokenHash = await sha256Hex(rawToken);
                return {
                  bill_id: bill.id,
                  user_id: p.user_id ?? null,
                  member_name: p.member_name || `Member ${index + 1}`,
                  amount_satang: participantTotals[index] ?? 0,
                  paid_satang: 0,
                  status: "UNPAID",
                  guest_token_hash: guestTokenHash,
                };
              })
            );

            const { error: sharesError } = await supabase
              .from("bill_shares")
              .insert(shareRows);

            if (sharesError) {
              throw new Error(`Failed to create bill_shares: ${sharesError.message}`);
            }
          }

          createdFixed += 1;
        } else {
          // Bundle contains at least one VARIABLE item -> create DRAFT bill + bill_items with pre-filled fixed amounts & last-month hints
          const variableHints = bundleItems
            .filter((item) => item.pricingMode === "VARIABLE")
            .map((item) =>
              typeof item.lastAmountSatang === "number" && item.lastAmountSatang > 0
                ? `${item.name}: เดือนก่อน ฿${formatSatangAsBaht(item.lastAmountSatang)}`
                : `${item.name}: รอระบุยอด`
            );

          const draftDescription = [
            rule.description,
            variableHints.length > 0 ? `[Draft ยอดผันแปร] ${variableHints.join(" | ")}` : null,
          ]
            .filter(Boolean)
            .join("\n");

          const itemRowsData = bundleItems.map((item, idx) => {
            const prefilledSatang =
              item.pricingMode === "FIXED"
                ? Math.max(0, Math.trunc(item.fixedAmountSatang ?? 0))
                : 0;
            return {
              name: item.name,
              quantity: 1,
              unit_price_satang: prefilledSatang,
              total_satang: prefilledSatang,
              sort_order: idx,
            };
          });

          const prefilledTotalSatang = itemRowsData.reduce((acc, it) => acc + it.total_satang, 0);

          const { data: draftBill, error: draftError } = await supabase
            .from("bills")
            .insert({
              owner_id: rule.owner_id,
              group_id: rule.group_id,
              payment_channel_id: paymentChannelId,
              recurring_rule_id: rule.id,
              title: rule.title,
              description: draftDescription || null,
              currency: "THB",
              split_mode: bundleItems.length > 1 ? "ITEMIZED" : rule.split_mode,
              status: "DRAFT",
              subtotal_satang: prefilledTotalSatang,
              discount_satang: 0,
              service_charge_bps: 0,
              vat_bps: 0,
              grand_total_satang: prefilledTotalSatang,
              due_date: today,
            })
            .select("id")
            .single();

          if (draftError || !draftBill) {
            throw new Error(draftError?.message ?? "Failed to create VARIABLE draft bill");
          }

          const { error: itemsError } = await supabase
            .from("bill_items")
            .insert(itemRowsData.map((it) => ({ ...it, bill_id: draftBill.id })));

          if (itemsError) {
            throw new Error(`Failed to create draft bill_items: ${itemsError.message}`);
          }

          createdVariable += 1;
        }
      } else if (rule.rule_type === "FIXED") {
        // Legacy FIXED rule without items_json
        const { totalSatang, shares } = allocateLegacyFixedShares(rule);

        const { data: bill, error: billError } = await supabase
          .from("bills")
          .insert({
            owner_id: rule.owner_id,
            group_id: rule.group_id,
            payment_channel_id: paymentChannelId,
            recurring_rule_id: rule.id,
            title: rule.title,
            description: rule.description,
            currency: "THB",
            split_mode: rule.split_mode,
            status: "OPEN",
            subtotal_satang: totalSatang,
            discount_satang: 0,
            service_charge_bps: 0,
            vat_bps: 0,
            grand_total_satang: totalSatang,
            due_date: today,
          })
          .select("id")
          .single();

        if (billError || !bill) {
          throw new Error(billError?.message ?? "Failed to create FIXED bill");
        }

        if (shares.length > 0) {
          const shareRows = await Promise.all(
            shares.map(async (share, index) => {
              const rawToken = `${bill.id}:${index}:${crypto.randomUUID()}`;
              const guestTokenHash = await sha256Hex(rawToken);
              return {
                bill_id: bill.id,
                user_id: share.user_id,
                member_name: share.member_name,
                amount_satang: share.amount_satang,
                paid_satang: 0,
                status: "UNPAID",
                guest_token_hash: guestTokenHash,
              };
            })
          );

          const { error: sharesError } = await supabase
            .from("bill_shares")
            .insert(shareRows);

          if (sharesError) {
            throw new Error(`Failed to create bill_shares: ${sharesError.message}`);
          }
        }

        createdFixed += 1;
      } else {
        // Legacy VARIABLE rule without items_json -> create DRAFT bill
        const { error: draftError } = await supabase.from("bills").insert({
          owner_id: rule.owner_id,
          group_id: rule.group_id,
          payment_channel_id: paymentChannelId,
          recurring_rule_id: rule.id,
          title: rule.title,
          description: rule.description,
          currency: "THB",
          split_mode: rule.split_mode,
          status: "DRAFT",
          subtotal_satang: 0,
          discount_satang: 0,
          service_charge_bps: 0,
          vat_bps: 0,
          grand_total_satang: 0,
          due_date: today,
        });

        if (draftError) {
          throw new Error(`Failed to create VARIABLE draft bill: ${draftError.message}`);
        }

        createdVariable += 1;
      }

      const nextRunDate = computeNextRunDate(
        rule.next_run_date,
        rule.cadence,
        rule.day_of_month
      );

      const { error: updateError } = await supabase
        .from("recurring_rules")
        .update({
          last_run_date: today,
          next_run_date: nextRunDate,
        })
        .eq("id", rule.id);

      if (updateError) {
        throw new Error(`Failed to update next_run_date: ${updateError.message}`);
      }
    } catch (err) {
      errors.push({
        ruleId: rule.id,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return new Response(
    JSON.stringify({
      ok: errors.length === 0,
      date: today,
      processed: dueRules.length,
      createdFixed,
      createdVariable,
      errors,
    }),
    {
      status: errors.length === 0 ? 200 : 207,
      headers: { "Content-Type": "application/json" },
    }
  );
});
