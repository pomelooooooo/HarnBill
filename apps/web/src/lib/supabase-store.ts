import crypto from "node:crypto";
import {
  calculateRecurringMonthlyBill,
  calculateSplit,
  detectPromptPayTargetType,
  isThaiBankCode,
  isValidPromptPayTarget,
  normalizePromptPayTarget,
  parseBotSlipQr,
  type BillItemInput,
  type BillParticipantInput,
  type ChannelLogoCode,
  type FriendRecord,
  type InviteBillShareOption,
  type InviteInfo,
  type RecurringOneTimeItemInput,
  type RecurringRuleItemInput,
  type RecurringServiceId,
  type ShareStatus,
  type SplitMode,
  type ThaiBankCode,
  type UserProfile,
} from "@harnbill/core";
import type {
  BillItemRecord,
  BillRecord,
  BillShareRecord,
  CreateBillInput,
  PaymentChannelRecord,
  RecurringRuleRecord,
  SlipVerificationRecord,
} from "./store";
import { isUuid } from "./supabase-profile";
import { getSupabaseAdmin } from "./supabase-server";

function randomToken(bytes = 8): string {
  return crypto.randomBytes(bytes).toString("hex");
}

function matchesDisplayName(memberName: string, displayName: string): boolean {
  const p = memberName.trim().toLowerCase();
  const d = displayName.trim().toLowerCase();
  if (!p || !d) return false;
  return p === d || p.startsWith(`${d} `) || p.startsWith(`${d}(`);
}

function mapDbChannelType(target: string): string {
  try {
    const type = detectPromptPayTargetType(target);
    if (type === "MOBILE") return "PROMPTPAY_PHONE";
    if (type === "NATIONAL_ID") return "PROMPTPAY_NATIONAL_ID";
    return "PROMPTPAY_EWALLET";
  } catch {
    return "BANK_ACCOUNT";
  }
}

function resolveChannelLogoCode(
  row: Record<string, unknown> | undefined,
): ChannelLogoCode {
  if (!row) return "KBANK";
  if (row.bank_code && isThaiBankCode(String(row.bank_code))) {
    return String(row.bank_code) as ThaiBankCode;
  }
  if (
    !row.bank_code &&
    String(row.channel_type ?? "").startsWith("PROMPTPAY")
  ) {
    return "PROMPTPAY";
  }
  return "KBANK";
}

function mapDbShareStatusToTs(status: string): ShareStatus {
  if (status === "PAID" || status === "WAIVED") return "PAID";
  if (status === "PENDING_REVIEW") return "PENDING_VERIFY";
  return "UNPAID";
}

function mapTsShareStatusToDb(status: ShareStatus): string {
  if (status === "PAID") return "PAID";
  if (status === "PENDING_VERIFY") return "PENDING_REVIEW";
  return "UNPAID";
}

function mapDbBillStatusToTs(status: string): "DRAFT" | "OPEN" | "SETTLED" {
  if (status === "SETTLED") return "SETTLED";
  if (status === "DRAFT") return "DRAFT";
  return "OPEN";
}

function mapDbChannelRow(row: Record<string, unknown>): PaymentChannelRecord {
  return {
    id: String(row.id),
    ownerUserId: String(row.user_id),
    label: String(row.label ?? "พร้อมเพย์"),
    target: String(row.target_value ?? ""),
    payeeName: String(row.account_name ?? ""),
    bankCode: resolveChannelLogoCode(row),
    isDefault: Boolean(row.is_default),
  };
}

// ============================================================================
// Channels
// ============================================================================

export async function sbListChannelsForUser(
  userId: string,
): Promise<PaymentChannelRecord[]> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(userId)) return [];

  const { data } = await sb
    .from("payment_channels")
    .select("*")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });

  return (data ?? []).map((row) =>
    mapDbChannelRow(row as Record<string, unknown>),
  );
}

export async function sbUpsertChannel(input: {
  id?: string;
  ownerUserId: string;
  label: string;
  target: string;
  payeeName: string;
  bankCode: ChannelLogoCode;
  isDefault: boolean;
}): Promise<PaymentChannelRecord> {
  const sb = getSupabaseAdmin()!;
  const cleanTarget = normalizePromptPayTarget(input.target);
  const persistedBankCode =
    input.bankCode === "PROMPTPAY" ? null : input.bankCode;

  if (input.isDefault) {
    await sb
      .from("payment_channels")
      .update({ is_default: false })
      .eq("user_id", input.ownerUserId);
  }

  const existingCountRes = await sb
    .from("payment_channels")
    .select("id", { count: "exact", head: true })
    .eq("user_id", input.ownerUserId);

  const shouldDefault = input.isDefault || (existingCountRes.count ?? 0) === 0;

  if (input.id && isUuid(input.id)) {
    const { data, error } = await sb
      .from("payment_channels")
      .update({
        label: input.label,
        channel_type: mapDbChannelType(cleanTarget),
        target_value: cleanTarget,
        bank_code: persistedBankCode,
        account_name: input.payeeName,
        is_default: shouldDefault,
      })
      .eq("id", input.id)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Update channel failed");
    return mapDbChannelRow(data as Record<string, unknown>);
  }

  const { data, error } = await sb
    .from("payment_channels")
    .insert({
      user_id: input.ownerUserId,
      label: input.label,
      channel_type: mapDbChannelType(cleanTarget),
      target_value: cleanTarget,
      bank_code: persistedBankCode,
      account_name: input.payeeName,
      is_default: shouldDefault,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to create payment channel");
  }
  return mapDbChannelRow(data as Record<string, unknown>);
}

export async function sbDeleteChannel(
  id: string,
  ownerUserId?: string,
): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(id)) return false;

  const { data: target } = await sb
    .from("payment_channels")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!target) return false;
  const uid = ownerUserId ?? String(target.user_id);

  const { count } = await sb
    .from("payment_channels")
    .select("id", { count: "exact", head: true })
    .eq("user_id", uid);

  if ((count ?? 0) <= 1) return false;

  const { error } = await sb.from("payment_channels").delete().eq("id", id);
  return !error;
}

// ============================================================================
// Bills Hydration & CRUD
// ============================================================================

async function hydrateBills(
  billRows: Record<string, unknown>[],
  viewerUserId?: string,
): Promise<BillRecord[]> {
  const sb = getSupabaseAdmin();
  if (!sb || billRows.length === 0) return [];

  const billIds = billRows.map((b) => String(b.id));
  const channelIds = Array.from(
    new Set(
      billRows
        .map((b) => b.payment_channel_id)
        .filter((x): x is string => typeof x === "string"),
    ),
  );
  const ownerIds = Array.from(
    new Set(billRows.map((b) => String(b.owner_id))),
  );

  const [sharesRes, itemsRes, channelsRes, ownersRes, slipsRes] =
    await Promise.all([
      sb.from("bill_shares").select("*").in("bill_id", billIds),
      sb
        .from("bill_items")
        .select("*")
        .in("bill_id", billIds)
        .order("sort_order", { ascending: true }),
      channelIds.length > 0
        ? sb.from("payment_channels").select("*").in("id", channelIds)
        : Promise.resolve({ data: [] }),
      ownerIds.length > 0
        ? sb.from("profiles").select("id, display_name").in("id", ownerIds)
        : Promise.resolve({ data: [] }),
      sb
        .from("slip_verifications")
        .select("*")
        .in("bill_id", billIds)
        .order("created_at", { ascending: false }),
    ]);

  const itemIds = (itemsRes.data ?? []).map((i) => String(i.id));
  const assignmentsRes =
    itemIds.length > 0
      ? await sb
          .from("bill_item_assignments")
          .select("*")
          .in("bill_item_id", itemIds)
      : { data: [] };

  const channelMap = new Map<string, Record<string, unknown>>();
  for (const ch of channelsRes.data ?? []) {
    channelMap.set(String(ch.id), ch as Record<string, unknown>);
  }

  const missingChannelOwnerIds = Array.from(
    new Set(
      billRows
        .filter(
          (b) =>
            !b.payment_channel_id ||
            !channelMap.has(String(b.payment_channel_id)),
        )
        .map((b) => String(b.owner_id))
        .filter(Boolean),
    ),
  );

  const fallbackChannelByOwner = new Map<string, Record<string, unknown>>();
  if (missingChannelOwnerIds.length > 0) {
    const { data: fallbackChannels } = await sb
      .from("payment_channels")
      .select("*")
      .in("user_id", missingChannelOwnerIds)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: true });

    for (const rawCh of fallbackChannels ?? []) {
      const ch = rawCh as Record<string, unknown>;
      const uid = String(ch.user_id ?? "");
      if (!uid) continue;
      const existing = fallbackChannelByOwner.get(uid);
      if (!existing) {
        fallbackChannelByOwner.set(uid, ch);
      } else if (
        !isValidPromptPayTarget(String(existing.target_value ?? "")) &&
        isValidPromptPayTarget(String(ch.target_value ?? ""))
      ) {
        fallbackChannelByOwner.set(uid, ch);
      }
    }
  }

  const ownerMap = new Map<string, string>();
  for (const p of ownersRes.data ?? []) {
    ownerMap.set(String(p.id), String(p.display_name ?? "Host"));
  }

  const slipByShareId = new Map<string, SlipVerificationRecord>();
  for (const s of slipsRes.data ?? []) {
    const sid = String(s.bill_share_id);
    if (slipByShareId.has(sid)) continue;
    const dbStatus = String(s.verification_status ?? "PENDING");
    slipByShareId.set(sid, {
      id: String(s.id),
      billShareId: sid,
      billId: String(s.bill_id),
      transRef: s.trans_ref ? String(s.trans_ref) : null,
      sendingBankCode: s.sending_bank_code ? String(s.sending_bank_code) : null,
      sendingBankName: s.sending_bank_name ? String(s.sending_bank_name) : null,
      status:
        dbStatus === "VERIFIED"
          ? "VERIFIED"
          : dbStatus === "DUPLICATE"
            ? "DUPLICATE_REJECTED"
            : "PENDING_MANUAL",
      tier:
        s.tier === "TIER_2_API"
          ? "TIER2_SLIPOK"
          : s.tier === "MANUAL"
            ? "MANUAL"
            : "TIER1_MINI_QR",
      message: s.sending_bank_name
        ? `ยืนยันสลิปจาก ${String(s.sending_bank_name)}`
        : "รอโฮสต์ตรวจสอบ",
      createdAt: String(s.created_at ?? new Date().toISOString()),
    });
  }

  const assignByItemId = new Map<string, string[]>();
  const shareToParticipantId = new Map<string, string>();
  for (const sh of sharesRes.data ?? []) {
    shareToParticipantId.set(String(sh.id), String(sh.id));
  }
  for (const a of assignmentsRes.data ?? []) {
    const itemId = String(a.bill_item_id);
    const shareId = String(a.bill_share_id);
    const list = assignByItemId.get(itemId) ?? [];
    list.push(shareToParticipantId.get(shareId) ?? shareId);
    assignByItemId.set(itemId, list);
  }

  return billRows.map((b) => {
    const billId = String(b.id);
    const ownerId = String(b.owner_id);
    const ch =
      (b.payment_channel_id
        ? channelMap.get(String(b.payment_channel_id))
        : undefined) ?? fallbackChannelByOwner.get(ownerId);

    const billShares: BillShareRecord[] = (sharesRes.data ?? [])
      .filter((s) => String(s.bill_id) === billId)
      .map((s) => {
        const shareId = String(s.id);
        return {
          id: shareId,
          billId,
          participantId: shareId,
          participantName: String(s.member_name ?? "เพื่อน"),
          userId: s.user_id ? String(s.user_id) : undefined,
          shareToken: String(s.guest_token_hash ?? shareId),
          subtotalSatang: Number(s.amount_satang ?? 0),
          discountSatang: 0,
          serviceChargeSatang: 0,
          vatSatang: 0,
          amountSatang: Number(s.amount_satang ?? 0),
          status: mapDbShareStatusToTs(String(s.status ?? "UNPAID")),
          paidAt: s.paid_at ? String(s.paid_at) : undefined,
          slipVerification: slipByShareId.get(shareId),
        };
      });

    const billItems: BillItemRecord[] = (itemsRes.data ?? [])
      .filter((i) => String(i.bill_id) === billId)
      .map((i) => ({
        id: String(i.id),
        billId,
        name: String(i.name ?? "รายการ"),
        priceSatang: Number(i.unit_price_satang ?? 0),
        quantity: Number(i.quantity ?? 1),
        assigneeIds:
          assignByItemId.get(String(i.id)) ??
          billShares.map((sh) => sh.participantId),
      }));

    const direction = viewerUserId
      ? ownerId === viewerUserId
        ? "OWED"
        : "OWING"
      : "OWED";

    return {
      id: billId,
      ownerUserId: ownerId,
      direction,
      title: String(b.title ?? "บิล"),
      mode: (b.split_mode as BillRecord["mode"]) || "EQUAL",
      status: mapDbBillStatusToTs(String(b.status ?? "OPEN")),
      groupToken: billId,
      paymentChannelId: String(b.payment_channel_id ?? ch?.id ?? ""),
      promptPayTarget: String(ch?.target_value ?? ""),
      payeeName: String(ch?.account_name ?? ownerMap.get(ownerId) ?? "Host"),
      bankCode: resolveChannelLogoCode(ch),
      bankAccountNo:
        ch &&
        (String(ch.channel_type ?? "") === "BANK_ACCOUNT" ||
          !isValidPromptPayTarget(String(ch.target_value ?? "")))
          ? String(ch.target_value ?? "")
          : undefined,
      subtotalSatang: Number(b.subtotal_satang ?? 0),
      discountSatang: Number(b.discount_satang ?? 0),
      serviceChargePercent: Math.round(Number(b.service_charge_bps ?? 0) / 100),
      vatPercent: Math.round(Number(b.vat_bps ?? 0) / 100),
      grandTotalSatang: Number(b.grand_total_satang ?? 0),
      isRecurring: Boolean(b.recurring_rule_id),
      recurringRuleId: b.recurring_rule_id
        ? String(b.recurring_rule_id)
        : undefined,
      createdAt: String(b.created_at ?? new Date().toISOString()),
      updatedAt: String(b.updated_at ?? new Date().toISOString()),
      items: billItems,
      shares: billShares,
    };
  });
}

export async function sbListBillsForUser(
  user: UserProfile,
): Promise<BillRecord[]> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(user.id)) return [];

  const [ownedRes, sharedRowsRes] = await Promise.all([
    sb
      .from("bills")
      .select("*")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false }),
    sb.from("bill_shares").select("bill_id").eq("user_id", user.id),
  ]);

  const ownedRows = (ownedRes.data ?? []) as Record<string, unknown>[];
  const ownedIds = new Set(ownedRows.map((r) => String(r.id)));
  const sharedBillIds = Array.from(
    new Set(
      (sharedRowsRes.data ?? [])
        .map((r) => String(r.bill_id))
        .filter((id) => !ownedIds.has(id)),
    ),
  );

  let sharedRows: Record<string, unknown>[] = [];
  if (sharedBillIds.length > 0) {
    const { data } = await sb
      .from("bills")
      .select("*")
      .in("id", sharedBillIds)
      .order("created_at", { ascending: false });
    sharedRows = (data ?? []) as Record<string, unknown>[];
  }

  const combined = [...ownedRows, ...sharedRows].sort(
    (a, b) =>
      new Date(String(b.created_at)).getTime() -
      new Date(String(a.created_at)).getTime(),
  );

  return hydrateBills(combined, user.id);
}

export async function sbCreateBill(
  input: CreateBillInput,
): Promise<BillRecord> {
  const sb = getSupabaseAdmin()!;
  const ownerId = input.ownerUserId!;

  // Ensure a payment_channel exists in Supabase
  let channelId =
    input.paymentChannelId && isUuid(input.paymentChannelId)
      ? input.paymentChannelId
      : null;

  if (!channelId) {
    const existingChannels = await sbListChannelsForUser(ownerId);
    if (existingChannels.length > 0) {
      channelId = existingChannels[0]!.id;
    } else if (input.promptPayTarget) {
      const created = await sbUpsertChannel({
        ownerUserId: ownerId,
        label: `พร้อมเพย์ ${input.payeeName ?? ""}`.trim(),
        target: input.promptPayTarget,
        payeeName: input.payeeName ?? "Host",
        bankCode: input.bankCode ?? "KBANK",
        isDefault: true,
      });
      channelId = created.id;
    }
  }

  const splitResult = calculateSplit({
    mode: input.mode,
    participants: input.participants,
    totalSatang: input.totalSatang,
    items: input.items,
    discountSatang: input.discountSatang ?? 0,
    serviceChargePercent: input.serviceChargePercent ?? 0,
    vatPercent: input.vatPercent ?? 0,
  });

  const { data: billRow, error: billErr } = await sb
    .from("bills")
    .insert({
      owner_id: ownerId,
      payment_channel_id: channelId,
      title: input.title,
      split_mode: input.mode,
      status: "OPEN",
      subtotal_satang: splitResult.subtotalSatang,
      discount_satang: splitResult.discountSatang,
      service_charge_bps: Math.round((input.serviceChargePercent ?? 0) * 100),
      vat_bps: Math.round((input.vatPercent ?? 0) * 100),
      grand_total_satang: splitResult.grandTotalSatang,
    })
    .select("*")
    .single();

  if (billErr || !billRow) {
    throw new Error(billErr?.message ?? "Failed to insert bill");
  }

  const billId = String(billRow.id);

  // Match participants with existing Supabase profiles by display_name or friendship
  const friends = await sbListFriendsForUser(ownerId);
  const friendByName = new Map<string, string>();
  for (const f of friends) {
    friendByName.set(f.displayName.trim().toLowerCase(), f.userId);
  }
  const { data: ownerProf } = await sb
    .from("profiles")
    .select("display_name")
    .eq("id", ownerId)
    .maybeSingle();
  if (ownerProf?.display_name) {
    friendByName.set(
      String(ownerProf.display_name).trim().toLowerCase(),
      ownerId,
    );
  }

  const inputUserIdByParticipantId = new Map<string, string>();
  for (const p of input.participants) {
    if (p.userId && isUuid(p.userId)) {
      inputUserIdByParticipantId.set(p.id, p.userId);
    }
  }

  const now = new Date().toISOString();
  const sharesPayload = splitResult.shares.map((s) => {
    const cleanName = s.name.trim().toLowerCase();
    const matchedUserId =
      inputUserIdByParticipantId.get(s.participantId) ??
      friendByName.get(cleanName) ??
      null;
    const isOwnerShare = Boolean(matchedUserId && matchedUserId === ownerId);
    return {
      bill_id: billId,
      user_id: matchedUserId,
      member_name: s.name,
      amount_satang: s.totalSatang,
      paid_satang: isOwnerShare ? s.totalSatang : 0,
      status: isOwnerShare ? "PAID" : "UNPAID",
      paid_at: isOwnerShare ? now : null,
      guest_token_hash: randomToken(8),
    };
  });

  const { data: insertedShares, error: shareErr } = await sb
    .from("bill_shares")
    .insert(sharesPayload)
    .select("*");

  if (shareErr) {
    throw new Error(shareErr.message);
  }

  // Map input participantId -> inserted bill_share.id
  const participantToShareId = new Map<string, string>();
  splitResult.shares.forEach((s, idx) => {
    const row = insertedShares?.[idx];
    if (row) participantToShareId.set(s.participantId, String(row.id));
  });

  if (input.items && input.items.length > 0) {
    for (let idx = 0; idx < input.items.length; idx++) {
      const item = input.items[idx]!;
      const { data: insertedItem } = await sb
        .from("bill_items")
        .insert({
          bill_id: billId,
          name: item.name,
          quantity: item.quantity,
          unit_price_satang: item.priceSatang,
          total_satang: item.priceSatang * item.quantity,
          sort_order: idx,
        })
        .select("id")
        .single();

      if (insertedItem && item.assigneeIds.length > 0) {
        const assignments = item.assigneeIds
          .map((pid) => participantToShareId.get(pid))
          .filter((sid): sid is string => Boolean(sid))
          .map((sid) => ({
            bill_item_id: String(insertedItem.id),
            bill_share_id: sid,
            weight: 1,
          }));
        if (assignments.length > 0) {
          await sb.from("bill_item_assignments").insert(assignments);
        }
      }
    }
  }

  const hydrated = await hydrateBills(
    [billRow as Record<string, unknown>],
    ownerId,
  );
  return hydrated[0]!;
}

export async function sbGetBillById(id: string): Promise<BillRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(id)) return null;

  const { data } = await sb
    .from("bills")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!data) return null;
  const hydrated = await hydrateBills([data as Record<string, unknown>]);
  return hydrated[0] ?? null;
}

export async function sbGetBillByToken(token: string): Promise<{
  bill: BillRecord;
  focusedShareId: string | null;
} | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;

  if (isUuid(token)) {
    const byId = await sbGetBillById(token);
    if (byId) return { bill: byId, focusedShareId: null };
  }

  const { data: shareRow } = await sb
    .from("bill_shares")
    .select("id, bill_id")
    .eq("guest_token_hash", token)
    .maybeSingle();

  if (!shareRow) return null;
  const bill = await sbGetBillById(String(shareRow.bill_id));
  if (!bill) return null;
  return { bill, focusedShareId: String(shareRow.id) };
}

export async function sbUpdateBill(
  id: string,
  patch: { status?: "DRAFT" | "OPEN" | "SETTLED"; title?: string },
): Promise<BillRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(id)) return null;

  const updatePayload: Record<string, unknown> = {};
  if (patch.status) updatePayload.status = patch.status;
  if (patch.title) updatePayload.title = patch.title;

  if (Object.keys(updatePayload).length > 0) {
    await sb.from("bills").update(updatePayload).eq("id", id);
  }
  return sbGetBillById(id);
}

export async function sbDeleteBill(
  id: string,
  actorUserId: string,
): Promise<{ ok: boolean; status: number; error?: string }> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(id)) {
    return { ok: false, status: 404, error: "ไม่พบบิลที่ต้องการลบ" };
  }

  const { data: row } = await sb
    .from("bills")
    .select("id, owner_id")
    .eq("id", id)
    .maybeSingle();

  if (!row) {
    return { ok: false, status: 404, error: "ไม่พบบิลที่ต้องการลบ" };
  }
  if (String(row.owner_id) !== actorUserId) {
    return {
      ok: false,
      status: 403,
      error: "เฉพาะเจ้าของบิลเท่านั้นที่สามารถลบบิลนี้ได้",
    };
  }

  const { error } = await sb.from("bills").delete().eq("id", id);
  if (error) {
    return { ok: false, status: 500, error: error.message };
  }
  return { ok: true, status: 200 };
}

async function syncSbBillSettledStatus(billId: string): Promise<string> {
  const sb = getSupabaseAdmin()!;
  const { data: shares } = await sb
    .from("bill_shares")
    .select("status")
    .eq("bill_id", billId);

  const list = shares ?? [];
  const allPaid = list.length > 0 && list.every((s) => s.status === "PAID");
  const anyPaid = list.some((s) => s.status === "PAID");
  const nextStatus = allPaid
    ? "SETTLED"
    : anyPaid
      ? "PARTIALLY_PAID"
      : "OPEN";

  await sb.from("bills").update({ status: nextStatus }).eq("id", billId);
  return nextStatus === "SETTLED" ? "SETTLED" : "OPEN";
}

export async function sbSetSharePaidStatus(
  billId: string,
  shareId: string,
  status: ShareStatus,
): Promise<BillRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(billId) || !isUuid(shareId)) return null;

  const { data: shareRow } = await sb
    .from("bill_shares")
    .select("amount_satang")
    .eq("id", shareId)
    .eq("bill_id", billId)
    .maybeSingle();

  if (!shareRow) return null;

  await sb
    .from("bill_shares")
    .update({
      status: mapTsShareStatusToDb(status),
      paid_satang: status === "PAID" ? Number(shareRow.amount_satang ?? 0) : 0,
      paid_at: status === "PAID" ? new Date().toISOString() : null,
    })
    .eq("id", shareId);

  await syncSbBillSettledStatus(billId);
  return sbGetBillById(billId);
}

export async function sbClaimShareForUser(
  billId: string,
  shareId: string,
  actorUserId: string,
): Promise<{ ok: boolean; status: number; bill?: BillRecord; error?: string }> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(billId) || !isUuid(shareId) || !isUuid(actorUserId)) {
    return { ok: false, status: 404, error: "ไม่พบบิลหรือรายการที่เลือก" };
  }

  const { data: billRow } = await sb
    .from("bills")
    .select("id, owner_id")
    .eq("id", billId)
    .maybeSingle();

  if (!billRow) {
    return { ok: false, status: 404, error: "ไม่พบบิลนี้" };
  }

  if (String(billRow.owner_id) === actorUserId) {
    const bill = await sbGetBillById(billId);
    return bill
      ? { ok: true, status: 200, bill }
      : { ok: false, status: 404, error: "ไม่พบบิลนี้" };
  }

  const { data: shares } = await sb
    .from("bill_shares")
    .select("id, user_id")
    .eq("bill_id", billId);

  const shareList = shares ?? [];
  const target = shareList.find((s) => String(s.id) === shareId);
  if (!target) {
    return { ok: false, status: 404, error: "ไม่พบรายชื่อนี้ในบิล" };
  }

  const alreadyMine = shareList.find(
    (s) => s.user_id && String(s.user_id) === actorUserId,
  );
  if (alreadyMine && String(alreadyMine.id) !== shareId) {
    return {
      ok: false,
      status: 400,
      error: "บัญชีของคุณผูกกับรายชื่ออื่นในบิลนี้แล้ว",
    };
  }

  if (target.user_id && String(target.user_id) !== actorUserId) {
    return {
      ok: false,
      status: 409,
      error: "ชื่อนี้ถูกผูกกับบัญชีอื่นไปแล้ว",
    };
  }

  if (!target.user_id) {
    const { error } = await sb
      .from("bill_shares")
      .update({ user_id: actorUserId })
      .eq("id", shareId);
    if (error) {
      return { ok: false, status: 500, error: error.message };
    }
  }

  const bill = await sbGetBillById(billId);
  return bill
    ? { ok: true, status: 200, bill }
    : { ok: false, status: 404, error: "ไม่พบบิลนี้" };
}

export async function sbClaimShareItems(
  billId: string,
  participantId: string,
  itemIds: string[],
): Promise<BillRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(billId) || !isUuid(participantId)) return null;

  const { data: billRow } = await sb
    .from("bills")
    .select("*")
    .eq("id", billId)
    .maybeSingle();

  if (!billRow || String(billRow.split_mode) !== "ITEMIZED") return null;

  const [{ data: shareRows }, { data: itemRows }] = await Promise.all([
    sb
      .from("bill_shares")
      .select("*")
      .eq("bill_id", billId)
      .order("created_at", { ascending: true }),
    sb
      .from("bill_items")
      .select("*")
      .eq("bill_id", billId)
      .order("sort_order", { ascending: true }),
  ]);

  const shares = shareRows ?? [];
  const items = itemRows ?? [];
  if (shares.length === 0 || items.length === 0) return null;

  const itemIdsAll = items.map((i) => String(i.id));
  const { data: assignRows } = await sb
    .from("bill_item_assignments")
    .select("*")
    .in("bill_item_id", itemIdsAll);

  const assignMap = new Map<string, string[]>();
  for (const item of items) {
    assignMap.set(String(item.id), []);
  }
  for (const row of assignRows ?? []) {
    const iid = String(row.bill_item_id);
    const sid = String(row.bill_share_id);
    const list = assignMap.get(iid) ?? [];
    if (!list.includes(sid)) list.push(sid);
    assignMap.set(iid, list);
  }

  const selectedSet = new Set(itemIds);
  for (const item of items) {
    const iid = String(item.id);
    const current = assignMap.get(iid) ?? [];
    const hasParticipant = current.includes(participantId);
    const shouldHave = selectedSet.has(iid);

    if (shouldHave && !hasParticipant) {
      await sb.from("bill_item_assignments").insert({
        bill_item_id: iid,
        bill_share_id: participantId,
        weight: 1,
      });
      assignMap.set(iid, [...current, participantId]);
    } else if (!shouldHave && hasParticipant && current.length > 1) {
      await sb
        .from("bill_item_assignments")
        .delete()
        .eq("bill_item_id", iid)
        .eq("bill_share_id", participantId);
      assignMap.set(
        iid,
        current.filter((sid) => sid !== participantId),
      );
    }
  }

  const participants: BillParticipantInput[] = shares.map((s) => ({
    id: String(s.id),
    name: String(s.member_name ?? "เพื่อน"),
  }));
  const engineItems: BillItemInput[] = items.map((item) => {
    const iid = String(item.id);
    const assignees = assignMap.get(iid) ?? [];
    return {
      id: iid,
      name: String(item.name ?? "รายการ"),
      priceSatang: Number(item.unit_price_satang ?? 0),
      quantity: Number(item.quantity ?? 1),
      assigneeIds:
        assignees.length > 0 ? assignees : participants.map((p) => p.id),
    };
  });

  const recalculated = calculateSplit({
    mode: "ITEMIZED",
    participants,
    items: engineItems,
    discountSatang: Number(billRow.discount_satang ?? 0),
    serviceChargePercent: Number(billRow.service_charge_bps ?? 0) / 100,
    vatPercent: Number(billRow.vat_bps ?? 0) / 100,
  });

  await sb
    .from("bills")
    .update({
      subtotal_satang: recalculated.subtotalSatang,
      grand_total_satang: recalculated.grandTotalSatang,
    })
    .eq("id", billId);

  for (const s of shares) {
    const sid = String(s.id);
    const next = recalculated.shares.find((res) => res.participantId === sid);
    if (!next) continue;
    const sharePatch: Record<string, unknown> = {
      amount_satang: next.totalSatang,
    };
    if (s.status === "PAID") {
      sharePatch.paid_satang = next.totalSatang;
    }
    await sb.from("bill_shares").update(sharePatch).eq("id", sid);
  }

  return sbGetBillById(billId);
}

export async function sbVerifySlipForShare(params: {
  billShareId: string;
  qrPayload?: string;
  amountSatang?: number;
  actorUserId?: string;
}): Promise<{
  verification: SlipVerificationRecord | null;
  bill: BillRecord | null;
  share: BillShareRecord | null;
  status?: number;
  error?: string;
}> {
  const sb = getSupabaseAdmin()!;
  const { data: shareRow } = await sb
    .from("bill_shares")
    .select("*")
    .eq("id", params.billShareId)
    .maybeSingle();

  if (!shareRow) {
    throw new Error("ไม่พบรายการแชร์บิลนี้");
  }

  const billId = String(shareRow.bill_id);

  const { data: billRow } = await sb
    .from("bills")
    .select("owner_id")
    .eq("id", billId)
    .maybeSingle();

  if (
    params.actorUserId &&
    billRow &&
    String(billRow.owner_id) === params.actorUserId
  ) {
    return {
      verification: null,
      bill: null,
      share: null,
      status: 403,
      error: "เจ้าของบิลไม่สามารถอัปโหลดสลิปเพื่อโอนเงินเข้าบิลของตัวเองได้",
    };
  }

  const now = new Date().toISOString();
  const rawQr = params.qrPayload?.trim() ?? "";

  let linkedUserId: string | null = null;
  if (params.actorUserId && isUuid(params.actorUserId)) {
    linkedUserId = params.actorUserId;
    if (!shareRow.user_id) {
      const { data: siblingShares } = await sb
        .from("bill_shares")
        .select("id, user_id")
        .eq("bill_id", billId);
      const isOwner =
        billRow && String(billRow.owner_id) === params.actorUserId;
      const alreadyOnOtherShare = (siblingShares ?? []).some(
        (s) =>
          s.user_id &&
          String(s.user_id) === params.actorUserId &&
          String(s.id) !== params.billShareId,
      );
      if (!isOwner && !alreadyOnOtherShare) {
        await sb
          .from("bill_shares")
          .update({ user_id: params.actorUserId })
          .eq("id", params.billShareId);
      }
    }
  }

  if (rawQr.length > 0) {
    const parsed = parseBotSlipQr(rawQr);
    if (parsed.valid && parsed.transRef) {
      // Check duplicate trans_ref_unique
      const { data: existingSlip } = await sb
        .from("slip_verifications")
        .select("id")
        .eq("trans_ref_unique", parsed.transRef)
        .maybeSingle();

      if (existingSlip) {
        const dupRecord: SlipVerificationRecord = {
          id: `dup-${randomToken(4)}`,
          billShareId: params.billShareId,
          billId,
          transRef: parsed.transRef,
          sendingBankCode: parsed.sendingBankCode,
          sendingBankName: parsed.sendingBankName,
          status: "DUPLICATE_REJECTED",
          tier: "TIER1_MINI_QR",
          message: `สลิปซ้ำ! เลขอ้างอิง ${parsed.transRef} เคยถูกใช้ตรวจสอบแล้ว`,
          createdAt: now,
        };
        const bill = await sbGetBillById(billId);
        const share =
          bill?.shares.find((s) => s.id === params.billShareId) ?? null;
        return { verification: dupRecord, bill, share };
      }

      const { data: insertedSlip, error: slipErr } = await sb
        .from("slip_verifications")
        .insert({
          bill_id: billId,
          bill_share_id: params.billShareId,
          uploaded_by_user_id: linkedUserId,
          raw_qr_payload: rawQr,
          trans_ref: parsed.transRef,
          trans_ref_unique: parsed.transRef,
          sending_bank_code: parsed.sendingBankCode,
          sending_bank_name: parsed.sendingBankName,
          detected_amount_satang:
            params.amountSatang ?? Number(shareRow.amount_satang ?? 0),
          tier: "TIER_1_QR",
          verification_status: "VERIFIED",
          verified_at: now,
        })
        .select("*")
        .single();

      if (slipErr) {
        // Unique violation race condition fallback
        const dupRecord: SlipVerificationRecord = {
          id: `dup-${randomToken(4)}`,
          billShareId: params.billShareId,
          billId,
          transRef: parsed.transRef,
          sendingBankCode: parsed.sendingBankCode,
          sendingBankName: parsed.sendingBankName,
          status: "DUPLICATE_REJECTED",
          tier: "TIER1_MINI_QR",
          message: `สลิปซ้ำ! เลขอ้างอิง ${parsed.transRef} เคยถูกใช้ตรวจสอบแล้ว`,
          createdAt: now,
        };
        const bill = await sbGetBillById(billId);
        const share =
          bill?.shares.find((s) => s.id === params.billShareId) ?? null;
        return { verification: dupRecord, bill, share };
      }

      await sb
        .from("bill_shares")
        .update({
          status: "PAID",
          paid_satang: Number(shareRow.amount_satang ?? 0),
          paid_at: now,
        })
        .eq("id", params.billShareId);

      await syncSbBillSettledStatus(billId);
      const bill = await sbGetBillById(billId);
      const share =
        bill?.shares.find((s) => s.id === params.billShareId) ?? null;

      return {
        verification: {
          id: String(insertedSlip?.id ?? randomToken(4)),
          billShareId: params.billShareId,
          billId,
          transRef: parsed.transRef,
          sendingBankCode: parsed.sendingBankCode,
          sendingBankName: parsed.sendingBankName,
          status: "VERIFIED",
          tier: "TIER1_MINI_QR",
          message: `ตรวจ BOT Mini-QR สำเร็จ (${parsed.sendingBankName ?? parsed.sendingBankCode ?? "Bank"})`,
          createdAt: now,
        },
        bill,
        share,
      };
    }
  }

  // Manual fallback
  const { data: manualSlip } = await sb
    .from("slip_verifications")
    .insert({
      bill_id: billId,
      bill_share_id: params.billShareId,
      uploaded_by_user_id: linkedUserId,
      tier: "MANUAL",
      verification_status: "PENDING",
    })
    .select("*")
    .single();

  await sb
    .from("bill_shares")
    .update({ status: "PENDING_REVIEW" })
    .eq("id", params.billShareId);

  const bill = await sbGetBillById(billId);
  const share = bill?.shares.find((s) => s.id === params.billShareId) ?? null;

  return {
    verification: {
      id: String(manualSlip?.id ?? randomToken(4)),
      billShareId: params.billShareId,
      billId,
      transRef: null,
      sendingBankCode: null,
      sendingBankName: null,
      status: "PENDING_MANUAL",
      tier: "MANUAL",
      message:
        "ไม่พบ BOT Mini-QR ในรูปสลิป ระบบส่งให้โฮสต์ตรวจสอบและกดอนุมัติแล้ว",
      createdAt: now,
    },
    bill,
    share,
  };
}

// ============================================================================
// Friendships & Invites
// ============================================================================

export async function sbListFriendsForUser(
  userId: string,
): Promise<FriendRecord[]> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(userId)) return [];

  const { data: edges } = await sb
    .from("friendships")
    .select("*")
    .eq("user_id", userId);

  if (!edges || edges.length === 0) return [];

  const friendIds = edges.map((e) => String(e.friend_user_id));
  const { data: profiles } = await sb
    .from("profiles")
    .select("*")
    .in("id", friendIds);

  const profileMap = new Map<string, Record<string, unknown>>();
  for (const p of profiles ?? []) {
    profileMap.set(String(p.id), p as Record<string, unknown>);
  }

  const results: FriendRecord[] = [];
  for (const edge of edges) {
    const fId = String(edge.friend_user_id);
    const prof = profileMap.get(fId);
    if (!prof) continue;
    results.push({
      id: String(edge.id),
      userId: fId,
      displayName: String(prof.display_name ?? "เพื่อน"),
      avatarColor: String(prof.avatar_color ?? "#2EA63A"),
      authProvider:
        (prof.auth_provider as FriendRecord["authProvider"]) ?? "email",
      friendCode: String(prof.friend_code ?? ""),
      addedAt: String(edge.created_at ?? new Date().toISOString()),
    });
  }
  return results;
}

export async function sbAddFriendshipByCode(
  actorUserId: string,
  code: string,
): Promise<{ friend: FriendRecord; friends: FriendRecord[] }> {
  const sb = getSupabaseAdmin()!;
  const normCode = code.trim().toUpperCase();

  const { data: targetUser } = await sb
    .from("profiles")
    .select("*")
    .ilike("friend_code", normCode)
    .maybeSingle();

  if (!targetUser) {
    throw new Error(`ไม่พบผู้ใช้รหัส ${normCode}`);
  }
  const targetId = String(targetUser.id);
  if (targetId === actorUserId) {
    throw new Error("ไม่สามารถเพิ่มรหัสของตัวเองเป็นเพื่อนได้");
  }

  await sb
    .from("friendships")
    .upsert(
      [
        { user_id: actorUserId, friend_user_id: targetId, status: "ACCEPTED" },
        { user_id: targetId, friend_user_id: actorUserId, status: "ACCEPTED" },
      ],
      { onConflict: "user_id,friend_user_id" },
    );

  const friends = await sbListFriendsForUser(actorUserId);
  const friend = friends.find((f) => f.userId === targetId) ?? {
    id: randomToken(4),
    userId: targetId,
    displayName: String(targetUser.display_name ?? "เพื่อน"),
    avatarColor: String(targetUser.avatar_color ?? "#2EA63A"),
    authProvider:
      (targetUser.auth_provider as FriendRecord["authProvider"]) ?? "email",
    friendCode: String(targetUser.friend_code ?? normCode),
    addedAt: new Date().toISOString(),
  };

  return { friend, friends };
}

export async function sbRemoveFriendship(
  actorUserId: string,
  friendUserIdOrEdgeId: string,
): Promise<FriendRecord[]> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(actorUserId)) return [];

  let targetFriendId = friendUserIdOrEdgeId;
  const { data: edge } = await sb
    .from("friendships")
    .select("friend_user_id")
    .eq("id", friendUserIdOrEdgeId)
    .eq("user_id", actorUserId)
    .maybeSingle();

  if (edge?.friend_user_id) {
    targetFriendId = String(edge.friend_user_id);
  }

  await sb
    .from("friendships")
    .delete()
    .or(
      `and(user_id.eq.${actorUserId},friend_user_id.eq.${targetFriendId}),and(user_id.eq.${targetFriendId},friend_user_id.eq.${actorUserId})`,
    );

  return sbListFriendsForUser(actorUserId);
}

export async function sbGetInviteInfo(
  code: string,
  billId?: string | null,
  viewerUserId?: string | null,
): Promise<InviteInfo | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;

  const { data: inviter } = await sb
    .from("profiles")
    .select("*")
    .ilike("friend_code", code.trim())
    .maybeSingle();

  if (!inviter) return null;

  let billTitle: string | undefined;
  let billShareToken: string | undefined;
  let billMode: SplitMode | undefined;
  let billTotalSatang: number | undefined;
  let billShares: InviteBillShareOption[] | undefined;

  if (billId && isUuid(billId)) {
    const { data: bill } = await sb
      .from("bills")
      .select("id, title, split_mode, grand_total_satang")
      .eq("id", billId)
      .maybeSingle();
    if (bill) {
      billTitle = String(bill.title);
      billShareToken = String(bill.id);
      billMode = (bill.split_mode as SplitMode) || "EQUAL";
      billTotalSatang = Number(bill.grand_total_satang ?? 0);

      const { data: shareRows } = await sb
        .from("bill_shares")
        .select("id, member_name, amount_satang, status, user_id")
        .eq("bill_id", billId)
        .order("created_at", { ascending: true });

      billShares = (shareRows ?? []).map((s) => ({
        id: String(s.id),
        participantName: String(s.member_name ?? "เพื่อน"),
        amountSatang: Number(s.amount_satang ?? 0),
        status: mapDbShareStatusToTs(String(s.status ?? "UNPAID")),
        claimed: Boolean(s.user_id),
        isClaimedByMe: Boolean(
          viewerUserId && s.user_id && String(s.user_id) === viewerUserId,
        ),
      }));
    }
  }

  return {
    code: String(inviter.friend_code),
    inviter: {
      id: String(inviter.id),
      displayName: String(inviter.display_name ?? "เพื่อน"),
      avatarColor: String(inviter.avatar_color ?? "#2EA63A"),
      authProvider:
        (inviter.auth_provider as InviteInfo["inviter"]["authProvider"]) ??
        "email",
      friendCode: String(inviter.friend_code),
    },
    billId: billId ?? undefined,
    billTitle,
    billShareToken,
    billMode,
    billTotalSatang,
    billShares,
  };
}

export async function sbAcceptInvite(
  actorUserId: string,
  code: string,
  billId?: string | null,
  options?: { shareId?: string | null; joinAsNew?: boolean },
): Promise<{ friend: FriendRecord; billToken?: string; redirectTo: string }> {
  const sb = getSupabaseAdmin()!;
  const info = await sbGetInviteInfo(code, billId, actorUserId);
  if (!info) {
    throw new Error("ไม่พบคำเชิญหรือรหัสเพื่อนไม่ถูกต้อง");
  }

  let friendRecord: FriendRecord;
  if (info.inviter.id === actorUserId) {
    friendRecord = {
      id: "self",
      userId: info.inviter.id,
      displayName: info.inviter.displayName,
      avatarColor: info.inviter.avatarColor,
      authProvider: info.inviter.authProvider,
      friendCode: info.inviter.friendCode,
      addedAt: new Date().toISOString(),
    };
  } else {
    friendRecord = (await sbAddFriendshipByCode(actorUserId, info.code)).friend;
  }

  if (billId && isUuid(billId)) {
    const { data: billRow } = await sb
      .from("bills")
      .select("*")
      .eq("id", billId)
      .maybeSingle();

    if (!billRow) {
      return { friend: friendRecord, redirectTo: "/" };
    }

    // Owner scanning their own QR should never modify shares
    if (String(billRow.owner_id) === actorUserId) {
      return {
        friend: friendRecord,
        billToken: billId,
        redirectTo: `/p/${billId}`,
      };
    }

    const [{ data: actorProf }, { data: shareRows }] = await Promise.all([
      sb
        .from("profiles")
        .select("display_name")
        .eq("id", actorUserId)
        .maybeSingle(),
      sb
        .from("bill_shares")
        .select("*")
        .eq("bill_id", billId)
        .order("created_at", { ascending: true }),
    ]);

    const shares = (shareRows ?? []) as Record<string, unknown>[];
    const actorName =
      String(actorProf?.display_name ?? "").trim() || "เพื่อนใหม่";

    // Case 1: Already linked
    const existingMine = shares.find(
      (s) => s.user_id && String(s.user_id) === actorUserId,
    );
    if (existingMine) {
      const token = existingMine.guest_token_hash
        ? String(existingMine.guest_token_hash)
        : billId;
      return {
        friend: friendRecord,
        billToken: token,
        redirectTo: `/p/${token}`,
      };
    }

    // Case 2: Explicit shareId selected (and not joinAsNew)
    const requestedShareId = options?.shareId?.trim() || null;
    if (requestedShareId && !options?.joinAsNew) {
      const targetShare = shares.find((s) => String(s.id) === requestedShareId);
      if (!targetShare) {
        throw new Error("ไม่พบรายชื่อที่เลือกในบิลนี้");
      }
      if (targetShare.user_id && String(targetShare.user_id) !== actorUserId) {
        throw new Error(
          "ชื่อนี้ถูกผูกกับบัญชีอื่นไปแล้ว กรุณาเลือกชื่ออื่นหรือเข้าร่วมเป็นสมาชิกใหม่",
        );
      }
      await sb
        .from("bill_shares")
        .update({ user_id: actorUserId })
        .eq("id", requestedShareId);
      const token = targetShare.guest_token_hash
        ? String(targetShare.guest_token_hash)
        : billId;
      return {
        friend: friendRecord,
        billToken: token,
        redirectTo: `/p/${token}`,
      };
    }

    // Case 3: Auto-claim when no shareId and not joinAsNew
    if (!options?.joinAsNew) {
      const unclaimed = shares.filter((s) => !s.user_id);
      const chosen =
        unclaimed.find((s) =>
          matchesDisplayName(String(s.member_name ?? ""), actorName),
        ) ?? (unclaimed.length === 1 ? unclaimed[0] : undefined);

      if (chosen) {
        await sb
          .from("bill_shares")
          .update({ user_id: actorUserId })
          .eq("id", String(chosen.id));
        const token = chosen.guest_token_hash
          ? String(chosen.guest_token_hash)
          : billId;
        return {
          friend: friendRecord,
          billToken: token,
          redirectTo: `/p/${token}`,
        };
      }
    }

    // Case 4: Join as new participant and recalculate splits
    const newToken = randomToken(8);
    const { data: insertedShare, error: insertErr } = await sb
      .from("bill_shares")
      .insert({
        bill_id: billId,
        user_id: actorUserId,
        member_name: actorName,
        amount_satang: 0,
        paid_satang: 0,
        status: "UNPAID",
        guest_token_hash: newToken,
      })
      .select("*")
      .single();

    if (insertErr || !insertedShare) {
      throw new Error(insertErr?.message ?? "ไม่สามารถเข้าร่วมบิลนี้ได้");
    }

    const prevShareIds = shares.map((s) => String(s.id));
    const newShareId = String(insertedShare.id);
    const allShares = [...shares, insertedShare as Record<string, unknown>];
    const splitMode = (billRow.split_mode as SplitMode) || "EQUAL";

    if (splitMode === "EQUAL") {
      const recalculated = calculateSplit({
        mode: "EQUAL",
        participants: allShares.map((s) => ({
          id: String(s.id),
          name: String(s.member_name ?? "เพื่อน"),
        })),
        totalSatang: Number(billRow.grand_total_satang ?? 0),
      });

      for (const s of allShares) {
        const sid = String(s.id);
        const next = recalculated.shares.find(
          (res) => res.participantId === sid,
        );
        if (!next) continue;
        const sharePatch: Record<string, unknown> = {
          amount_satang: next.totalSatang,
        };
        if (s.status === "PAID") {
          sharePatch.paid_satang = next.totalSatang;
        }
        await sb.from("bill_shares").update(sharePatch).eq("id", sid);
      }
      await syncSbBillSettledStatus(billId);
    } else if (splitMode === "ITEMIZED") {
      const { data: itemRows } = await sb
        .from("bill_items")
        .select("*")
        .eq("bill_id", billId)
        .order("sort_order", { ascending: true });
      const items = itemRows ?? [];
      if (items.length > 0) {
        const itemIds = items.map((i) => String(i.id));
        const { data: assignRows } = await sb
          .from("bill_item_assignments")
          .select("*")
          .in("bill_item_id", itemIds);

        const assignMap = new Map<string, string[]>();
        for (const item of items) {
          assignMap.set(String(item.id), []);
        }
        for (const row of assignRows ?? []) {
          const iid = String(row.bill_item_id);
          const sid = String(row.bill_share_id);
          const list = assignMap.get(iid) ?? [];
          if (!list.includes(sid)) list.push(sid);
          assignMap.set(iid, list);
        }

        // Auto-assign the new member to shared items previously assigned to everyone
        for (const item of items) {
          const iid = String(item.id);
          const current = assignMap.get(iid) ?? [];
          const assignedToAllPrev =
            prevShareIds.length > 0 &&
            prevShareIds.every((pid) => current.includes(pid));
          if (assignedToAllPrev) {
            await sb.from("bill_item_assignments").insert({
              bill_item_id: iid,
              bill_share_id: newShareId,
              weight: 1,
            });
            assignMap.set(iid, [...current, newShareId]);
          }
        }

        const recalculated = calculateSplit({
          mode: "ITEMIZED",
          participants: allShares.map((s) => ({
            id: String(s.id),
            name: String(s.member_name ?? "เพื่อน"),
          })),
          items: items.map((item) => {
            const iid = String(item.id);
            const assignees = assignMap.get(iid) ?? [];
            return {
              id: iid,
              name: String(item.name ?? "รายการ"),
              priceSatang: Number(item.unit_price_satang ?? 0),
              quantity: Number(item.quantity ?? 1),
              assigneeIds:
                assignees.length > 0
                  ? assignees
                  : allShares.map((s) => String(s.id)),
            };
          }),
          discountSatang: Number(billRow.discount_satang ?? 0),
          serviceChargePercent: Number(billRow.service_charge_bps ?? 0) / 100,
          vatPercent: Number(billRow.vat_bps ?? 0) / 100,
        });

        await sb
          .from("bills")
          .update({
            subtotal_satang: recalculated.subtotalSatang,
            grand_total_satang: recalculated.grandTotalSatang,
          })
          .eq("id", billId);

        for (const s of allShares) {
          const sid = String(s.id);
          const next = recalculated.shares.find(
            (res) => res.participantId === sid,
          );
          if (!next) continue;
          const sharePatch: Record<string, unknown> = {
            amount_satang: next.totalSatang,
          };
          if (s.status === "PAID") {
            sharePatch.paid_satang = next.totalSatang;
          }
          await sb.from("bill_shares").update(sharePatch).eq("id", sid);
        }
      }
      await syncSbBillSettledStatus(billId);
    } else {
      await syncSbBillSettledStatus(billId);
    }

    return {
      friend: friendRecord,
      billToken: newToken,
      redirectTo: `/p/${newToken}`,
    };
  }

  return { friend: friendRecord, redirectTo: "/" };
}

// ============================================================================
// Webhook Payment Settlement
// ============================================================================

export async function sbRecordWebhookPayment(params: {
  billShareId?: string;
  shareToken?: string;
  amountSatang?: number;
  transRef: string;
  sendingBankCode?: string;
  provider: string;
  rawPayload: unknown;
}): Promise<{
  ok: boolean;
  alreadyProcessed?: boolean;
  statusCode: number;
  status?: "PAID";
  billId?: string;
  billShareId?: string;
  billStatus?: string;
  transRef?: string;
  error?: string;
}> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return { ok: false, statusCode: 500, error: "Supabase not configured" };
  }

  // Idempotency check on trans_ref_unique
  const { data: existingSlip } = await sb
    .from("slip_verifications")
    .select("id, bill_id, bill_share_id")
    .eq("trans_ref_unique", params.transRef)
    .maybeSingle();

  if (existingSlip) {
    return {
      ok: true,
      alreadyProcessed: true,
      statusCode: 200,
      transRef: params.transRef,
      billId: String(existingSlip.bill_id),
      billShareId: String(existingSlip.bill_share_id),
    };
  }

  let shareRow: Record<string, unknown> | null = null;
  if (params.billShareId && isUuid(params.billShareId)) {
    const { data } = await sb
      .from("bill_shares")
      .select("*")
      .eq("id", params.billShareId)
      .maybeSingle();
    shareRow = (data as Record<string, unknown>) ?? null;
  } else if (params.shareToken) {
    const { data } = await sb
      .from("bill_shares")
      .select("*")
      .eq("guest_token_hash", params.shareToken)
      .maybeSingle();
    shareRow = (data as Record<string, unknown>) ?? null;
  }

  if (!shareRow) {
    return { ok: false, statusCode: 404, error: "Target bill share not found" };
  }

  const shareId = String(shareRow.id);
  const billId = String(shareRow.bill_id);
  const requiredSatang = Number(shareRow.amount_satang ?? 0);

  if (
    typeof params.amountSatang === "number" &&
    params.amountSatang < requiredSatang
  ) {
    return {
      ok: false,
      statusCode: 400,
      error: `Amount ${params.amountSatang} is less than required ${requiredSatang}`,
    };
  }

  const now = new Date().toISOString();

  await sb.from("slip_verifications").insert({
    bill_id: billId,
    bill_share_id: shareId,
    trans_ref: params.transRef,
    trans_ref_unique: params.transRef,
    sending_bank_code: params.sendingBankCode ?? null,
    sending_bank_name: params.provider,
    detected_amount_satang: params.amountSatang ?? requiredSatang,
    tier: "TIER_2_API",
    verification_status: "VERIFIED",
    provider_response: params.rawPayload as Record<string, unknown>,
    verified_at: now,
  });

  await sb
    .from("bill_shares")
    .update({
      status: "PAID",
      paid_satang: requiredSatang,
      paid_at: now,
    })
    .eq("id", shareId);

  const billStatus = await syncSbBillSettledStatus(billId);

  return {
    ok: true,
    statusCode: 200,
    status: "PAID",
    billId,
    billShareId: shareId,
    billStatus,
    transRef: params.transRef,
  };
}

// ============================================================================
// Recurring Rules (Multi-Item Monthly Bundles)
// ============================================================================

function parseMetaFromDescription(raw?: unknown): {
  bankCode?: ChannelLogoCode;
} {
  if (typeof raw !== "string" || !raw.startsWith("{")) return {};
  try {
    const parsed = JSON.parse(raw) as { bankCode?: ChannelLogoCode };
    return parsed ?? {};
  } catch {
    return {};
  }
}

function mapDbRecurringRow(row: Record<string, unknown>): RecurringRuleRecord {
  const meta = parseMetaFromDescription(row.description);
  const rawParticipants = Array.isArray(row.member_shares_json)
    ? (row.member_shares_json as Array<{ id?: string; name?: string }>)
    : [];
  const participants = rawParticipants.map((p, idx) => ({
    id: String(p.id || `p-${idx + 1}`),
    name: String(p.name || "เพื่อน"),
  }));

  const rawItems = Array.isArray(row.items_json)
    ? (row.items_json as RecurringRuleItemInput[])
    : [];

  const totalFromItems = rawItems.reduce(
    (sum, i) =>
      sum +
      (i.pricingMode === "FIXED"
        ? (i.fixedAmountSatang ?? 0)
        : (i.lastAmountSatang ?? 0)),
    0,
  );

  const amountSatang =
    totalFromItems > 0
      ? totalFromItems
      : Number(row.fixed_amount_satang ?? 0);

  const hasVariable = rawItems.some((i) => i.pricingMode === "VARIABLE");
  const ruleType: "FIXED" | "VARIABLE" = hasVariable
    ? "VARIABLE"
    : row.rule_type === "VARIABLE"
      ? "VARIABLE"
      : "FIXED";

  return {
    id: String(row.id),
    ownerUserId: String(row.owner_id),
    title: String(row.title ?? "บิลรายเดือน"),
    serviceId:
      typeof row.service_id === "string"
        ? (row.service_id as RecurringServiceId)
        : null,
    bankCode: meta.bankCode,
    ruleType,
    dayOfMonth: Number(row.day_of_month ?? 1),
    amountSatang,
    paymentChannelId: row.payment_channel_id
      ? String(row.payment_channel_id)
      : "",
    participants,
    items:
      rawItems.length > 0
        ? rawItems
        : [
            {
              id: `item-${String(row.id).slice(0, 6)}`,
              name: String(row.title ?? "รายการ"),
              pricingMode: ruleType,
              fixedAmountSatang: ruleType === "FIXED" ? amountSatang : undefined,
              lastAmountSatang:
                ruleType === "VARIABLE" ? amountSatang : undefined,
              splitMode: "EQUAL",
            },
          ],
    active: row.is_active !== false,
    nextRunDate: String(
      row.next_run_date ?? new Date().toISOString().slice(0, 10),
    ),
    lastRunDate: row.last_run_date ? String(row.last_run_date) : undefined,
  };
}

export async function sbListRecurringRulesForUser(
  userId: string,
): Promise<RecurringRuleRecord[]> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(userId)) return [];

  const { data } = await sb
    .from("recurring_rules")
    .select("*")
    .eq("owner_id", userId)
    .order("created_at", { ascending: false });

  return (data ?? []).map((row) =>
    mapDbRecurringRow(row as Record<string, unknown>),
  );
}

export async function sbCreateRecurringRule(
  input: Omit<
    RecurringRuleRecord,
    "id" | "nextRunDate" | "active" | "items" | "ownerUserId"
  > & {
    ownerUserId: string;
    items?: RecurringRuleItemInput[];
  },
): Promise<RecurringRuleRecord> {
  const sb = getSupabaseAdmin()!;
  const nextDate = new Date();
  nextDate.setMonth(nextDate.getMonth() + 1);
  nextDate.setDate(Math.min(Math.max(input.dayOfMonth, 1), 28));

  const items: RecurringRuleItemInput[] =
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            id: `item-${randomToken(3)}`,
            name: input.title,
            pricingMode: input.ruleType,
            fixedAmountSatang:
              input.ruleType === "FIXED" ? input.amountSatang : undefined,
            lastAmountSatang:
              input.ruleType === "VARIABLE" ? input.amountSatang : undefined,
            splitMode: "EQUAL",
          },
        ];

  const hasVariable = items.some((i) => i.pricingMode === "VARIABLE");
  const totalSatang = items.reduce(
    (sum, i) =>
      sum +
      (i.pricingMode === "FIXED"
        ? (i.fixedAmountSatang ?? 0)
        : (i.lastAmountSatang ?? 0)),
    0,
  );

  let channelId: string | null =
    input.paymentChannelId && isUuid(input.paymentChannelId)
      ? input.paymentChannelId
      : null;

  if (!channelId) {
    const channels = await sbListChannelsForUser(input.ownerUserId);
    const promptPayChannel = channels.find((c) =>
      isValidPromptPayTarget(c.target),
    );
    channelId = promptPayChannel?.id ?? channels[0]?.id ?? null;
  }

  const { data, error } = await sb
    .from("recurring_rules")
    .insert({
      owner_id: input.ownerUserId,
      payment_channel_id: channelId,
      title: input.title,
      description: input.bankCode
        ? JSON.stringify({ bankCode: input.bankCode })
        : null,
      service_id: input.serviceId ?? null,
      rule_type: hasVariable ? "VARIABLE" : input.ruleType,
      split_mode: "ITEMIZED",
      fixed_amount_satang: totalSatang > 0 ? totalSatang : input.amountSatang,
      member_shares_json: input.participants,
      items_json: items,
      day_of_month: Math.min(Math.max(input.dayOfMonth, 1), 31),
      next_run_date: nextDate.toISOString().slice(0, 10),
      is_active: true,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to create recurring rule");
  }
  return mapDbRecurringRow(data as Record<string, unknown>);
}

export async function sbUpdateRecurringRule(
  id: string,
  patch: Partial<Omit<RecurringRuleRecord, "id">>,
): Promise<RecurringRuleRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(id)) return null;

  const dbPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.serviceId !== undefined) dbPatch.service_id = patch.serviceId;
  if (patch.bankCode !== undefined) {
    dbPatch.description = JSON.stringify({ bankCode: patch.bankCode });
  }
  if (patch.dayOfMonth !== undefined) {
    dbPatch.day_of_month = Math.min(Math.max(patch.dayOfMonth, 1), 31);
  }
  if (patch.paymentChannelId !== undefined && isUuid(patch.paymentChannelId)) {
    dbPatch.payment_channel_id = patch.paymentChannelId;
  }
  if (patch.participants !== undefined) {
    dbPatch.member_shares_json = patch.participants;
  }
  if (patch.active !== undefined) {
    dbPatch.is_active = patch.active;
  }
  if (patch.items !== undefined && patch.items.length > 0) {
    dbPatch.items_json = patch.items;
    dbPatch.rule_type = patch.items.some((i) => i.pricingMode === "VARIABLE")
      ? "VARIABLE"
      : "FIXED";
    dbPatch.fixed_amount_satang = patch.items.reduce(
      (sum, i) =>
        sum +
        (i.pricingMode === "FIXED"
          ? (i.fixedAmountSatang ?? 0)
          : (i.lastAmountSatang ?? 0)),
      0,
    );
  } else if (patch.amountSatang !== undefined) {
    dbPatch.fixed_amount_satang = patch.amountSatang;
  }

  const { data, error } = await sb
    .from("recurring_rules")
    .update(dbPatch)
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error || !data) return null;
  return mapDbRecurringRow(data as Record<string, unknown>);
}

export async function sbToggleRecurringRule(
  id: string,
): Promise<RecurringRuleRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(id)) return null;

  const { data: current } = await sb
    .from("recurring_rules")
    .select("is_active")
    .eq("id", id)
    .maybeSingle();

  if (!current) return null;
  return sbUpdateRecurringRule(id, { active: !current.is_active });
}

export async function sbDeleteRecurringRule(id: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(id)) return false;

  const { error } = await sb.from("recurring_rules").delete().eq("id", id);
  return !error;
}

export async function sbTriggerRecurringRuleNow(
  id: string,
  options?: {
    itemAmounts?: Record<string, number>;
    oneTimeItems?: RecurringOneTimeItemInput[];
  },
): Promise<BillRecord | null> {
  const sb = getSupabaseAdmin();
  if (!sb || !isUuid(id)) return null;

  const { data: row } = await sb
    .from("recurring_rules")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!row) return null;
  const rule = mapDbRecurringRow(row as Record<string, unknown>);

  const calc = calculateRecurringMonthlyBill({
    participants: rule.participants,
    items: rule.items,
    actualAmountsByItemId: options?.itemAmounts,
    oneTimeItems: options?.oneTimeItems,
  });

  const updatedItems = rule.items.map((item) => {
    const calculated = calc.items.find((c) => c.id === item.id);
    if (calculated && item.pricingMode === "VARIABLE") {
      return { ...item, lastAmountSatang: calculated.actualAmountSatang };
    }
    return item;
  });

  const today = new Date().toISOString().slice(0, 10);
  await sb
    .from("recurring_rules")
    .update({
      items_json: updatedItems,
      fixed_amount_satang: calc.grandTotalSatang,
      last_run_date: today,
    })
    .eq("id", id);

  let channelId: string | null =
    rule.paymentChannelId && isUuid(rule.paymentChannelId)
      ? rule.paymentChannelId
      : null;

  if (!channelId) {
    const channels = await sbListChannelsForUser(rule.ownerUserId);
    if (channels.length > 0) channelId = channels[0]!.id;
  }

  const monthLabel = new Date().toLocaleDateString("th-TH", {
    month: "short",
    year: "numeric",
  });

  const { data: billRow, error: billErr } = await sb
    .from("bills")
    .insert({
      owner_id: rule.ownerUserId,
      payment_channel_id: channelId,
      recurring_rule_id: rule.id,
      title: `${rule.title} (${monthLabel})`,
      split_mode: "ITEMIZED",
      status: "OPEN",
      subtotal_satang: calc.grandTotalSatang,
      discount_satang: 0,
      service_charge_bps: 0,
      vat_bps: 0,
      grand_total_satang: calc.grandTotalSatang,
    })
    .select("*")
    .single();

  if (billErr || !billRow) {
    throw new Error(billErr?.message ?? "Failed to create recurring bill");
  }

  const billId = String(billRow.id);

  // Match participants with friends / owner profile
  const friends = await sbListFriendsForUser(rule.ownerUserId);
  const friendByName = new Map<string, string>();
  for (const f of friends) {
    friendByName.set(f.displayName.trim().toLowerCase(), f.userId);
  }
  const { data: ownerProf } = await sb
    .from("profiles")
    .select("display_name")
    .eq("id", rule.ownerUserId)
    .maybeSingle();
  if (ownerProf?.display_name) {
    friendByName.set(
      String(ownerProf.display_name).trim().toLowerCase(),
      rule.ownerUserId,
    );
  }

  const sharesPayload = calc.shares.map((s) => ({
    bill_id: billId,
    user_id: friendByName.get(s.name.trim().toLowerCase()) ?? null,
    member_name: s.name,
    amount_satang: s.totalSatang,
    paid_satang: 0,
    status: "UNPAID",
    guest_token_hash: randomToken(8),
  }));

  const { data: insertedShares } = await sb
    .from("bill_shares")
    .insert(sharesPayload)
    .select("*");

  const participantToShareId = new Map<string, string>();
  calc.shares.forEach((s, idx) => {
    const sh = insertedShares?.[idx];
    if (sh) participantToShareId.set(s.participantId, String(sh.id));
  });

  for (let idx = 0; idx < calc.items.length; idx++) {
    const item = calc.items[idx]!;
    const { data: insertedItem } = await sb
      .from("bill_items")
      .insert({
        bill_id: billId,
        name: item.name,
        quantity: 1,
        unit_price_satang: item.actualAmountSatang,
        total_satang: item.actualAmountSatang,
        sort_order: idx,
      })
      .select("id")
      .single();

    if (insertedItem) {
      const assignees = Object.entries(item.sharesByParticipantId)
        .filter(([, amt]) => amt > 0)
        .map(([pid]) => participantToShareId.get(pid))
        .filter((sid): sid is string => Boolean(sid))
        .map((sid) => ({
          bill_item_id: String(insertedItem.id),
          bill_share_id: sid,
          weight: 1,
        }));
      if (assignees.length > 0) {
        await sb.from("bill_item_assignments").insert(assignees);
      }
    }
  }

  const hydrated = await hydrateBills(
    [billRow as Record<string, unknown>],
    rule.ownerUserId,
  );
  return hydrated[0] ?? null;
}
