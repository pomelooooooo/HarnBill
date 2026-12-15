import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  createRecurringRule,
  deleteRecurringRule,
  listRecurringRules,
  toggleRecurringRule,
  triggerRecurringRuleNow,
  updateRecurringRule,
} from "@/lib/store";

export async function GET() {
  const currentUser = await getCurrentUser();
  const rules = await listRecurringRules(currentUser?.id);
  return NextResponse.json({ rules });
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    const body = await req.json();
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const ruleType = body.ruleType === "VARIABLE" ? "VARIABLE" : "FIXED";
    const dayOfMonth = Number(body.dayOfMonth ?? 1);
    const amountSatang = Number(body.amountSatang ?? 0);
    const paymentChannelId =
      typeof body.paymentChannelId === "string"
        ? body.paymentChannelId
        : "ch-kbank-main";
    const participants = Array.isArray(body.participants)
      ? body.participants
      : [];
    const items = Array.isArray(body.items) ? body.items : undefined;

    if (!title || participants.length === 0) {
      return NextResponse.json(
        { error: "กรุณาระบุชื่อรายการและผู้หารบิล" },
        { status: 400 },
      );
    }

    const rule = await createRecurringRule({
      ownerUserId: currentUser?.id ?? "user-nut",
      title,
      serviceId: typeof body.serviceId === "string" ? body.serviceId : null,
      bankCode: typeof body.bankCode === "string" ? body.bankCode : undefined,
      ruleType,
      dayOfMonth,
      amountSatang,
      paymentChannelId,
      participants,
      items,
    });

    return NextResponse.json({ rule }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create rule" },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    if (body.action === "trigger") {
      const itemAmounts =
        body.itemAmounts && typeof body.itemAmounts === "object"
          ? (body.itemAmounts as Record<string, number>)
          : undefined;
      const oneTimeItems = Array.isArray(body.oneTimeItems)
        ? body.oneTimeItems
        : undefined;

      const bill = await triggerRecurringRuleNow(id, {
        itemAmounts,
        oneTimeItems,
      });
      if (!bill) {
        return NextResponse.json({ error: "Rule not found" }, { status: 404 });
      }
      return NextResponse.json({ bill });
    }

    if (body.action === "update") {
      const rule = await updateRecurringRule(id, {
        title: typeof body.title === "string" ? body.title.trim() : undefined,
        serviceId: body.serviceId,
        bankCode: body.bankCode,
        dayOfMonth:
          typeof body.dayOfMonth === "number" ? body.dayOfMonth : undefined,
        amountSatang:
          typeof body.amountSatang === "number" ? body.amountSatang : undefined,
        paymentChannelId:
          typeof body.paymentChannelId === "string"
            ? body.paymentChannelId
            : undefined,
        participants: Array.isArray(body.participants)
          ? body.participants
          : undefined,
        items: Array.isArray(body.items) ? body.items : undefined,
        active: typeof body.active === "boolean" ? body.active : undefined,
      });
      if (!rule) {
        return NextResponse.json({ error: "Rule not found" }, { status: 404 });
      }
      return NextResponse.json({ rule });
    }

    const rule = await toggleRecurringRule(id);
    if (!rule) {
      return NextResponse.json({ error: "Rule not found" }, { status: 404 });
    }
    return NextResponse.json({ rule });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update rule" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }
  const deleted = await deleteRecurringRule(id);
  if (!deleted) {
    return NextResponse.json({ error: "Rule not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
