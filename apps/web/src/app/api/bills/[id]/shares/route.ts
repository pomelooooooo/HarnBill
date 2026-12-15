import { NextRequest, NextResponse } from "next/server";
import { ShareStatusSchema } from "@harnbill/core";
import { claimShareItems, setSharePaidStatus } from "@/lib/store";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    if (body.action === "claim_items") {
      const participantId =
        typeof body.participantId === "string" ? body.participantId : "";
      const itemIds = Array.isArray(body.itemIds)
        ? body.itemIds.filter((x: unknown): x is string => typeof x === "string")
        : [];
      if (!participantId) {
        return NextResponse.json(
          { error: "participantId is required" },
          { status: 400 },
        );
      }

      const bill = await claimShareItems(id, participantId, itemIds);
      if (!bill) {
        return NextResponse.json(
          { error: "Bill not found or not ITEMIZED" },
          { status: 404 },
        );
      }
      return NextResponse.json({ bill });
    }

    if (body.action === "set_status") {
      const shareId = typeof body.shareId === "string" ? body.shareId : "";
      const parsedStatus = ShareStatusSchema.safeParse(body.status);
      if (!shareId || !parsedStatus.success) {
        return NextResponse.json(
          { error: "Valid shareId and status are required" },
          { status: 400 },
        );
      }

      const bill = await setSharePaidStatus(id, shareId, parsedStatus.data);
      if (!bill) {
        return NextResponse.json(
          { error: "Bill or share not found" },
          { status: 404 },
        );
      }
      return NextResponse.json({ bill });
    }

    return NextResponse.json(
      { error: "Unsupported action. Use claim_items or set_status." },
      { status: 400 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update share" },
      { status: 500 },
    );
  }
}
