import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { formatThb, maskAccountDisplay } from "@harnbill/core";
import { getBillByToken } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const result = await getBillByToken(token);

  if (!result) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            background: "linear-gradient(135deg, #0f172a 0%, #0d9488 100%)",
            color: "#ffffff",
            fontFamily: "sans-serif",
          }}
        >
          <div style={{ fontSize: 48, fontWeight: 700 }}>HarnBill</div>
          <div style={{ fontSize: 24, marginTop: 12, opacity: 0.85 }}>
            PromptPay Bill Splitting
          </div>
        </div>
      ),
      { width: 1200, height: 630 },
    );
  }

  const { bill, focusedShareId } = result;
  const focusedShare = focusedShareId
    ? bill.shares.find((s) => s.id === focusedShareId)
    : null;

  const displayAmount = focusedShare
    ? formatThb(focusedShare.amountSatang)
    : formatThb(bill.grandTotalSatang);

  const paidCount = bill.shares.filter((s) => s.status === "PAID").length;
  let maskedTarget = bill.promptPayTarget;
  try {
    maskedTarget = maskAccountDisplay(bill.promptPayTarget);
  } catch {
    // keep raw
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(135deg, #0f172a 0%, #115e59 55%, #0d9488 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              fontSize: 30,
              fontWeight: 700,
              letterSpacing: "-0.02em",
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: "#6CE052",
                color: "#141615",
                border: "3px solid #141615",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 30,
                fontWeight: 900,
              }}
            >
              ÷
            </div>
            HarnBill PromptPay
          </div>
          <div
            style={{
              display: "flex",
              padding: "10px 22px",
              borderRadius: 999,
              background:
                bill.status === "SETTLED"
                  ? "rgba(16, 185, 129, 0.25)"
                  : "rgba(255, 255, 255, 0.16)",
              border: "1px solid rgba(255,255,255,0.28)",
              fontSize: 22,
              fontWeight: 600,
            }}
          >
            {bill.status === "SETTLED"
              ? "SETTLED"
              : `${paidCount}/${bill.shares.length} Paid`}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", fontSize: 24, color: "#99f6e4", fontWeight: 600 }}>
            {focusedShare
              ? `Share for ${focusedShare.participantName}`
              : `${bill.mode} SPLIT • ${bill.shares.length} People`}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 52,
              fontWeight: 700,
              lineHeight: 1.15,
              maxWidth: "95%",
            }}
          >
            {bill.title}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            background: "rgba(15, 23, 42, 0.45)",
            border: "1px solid rgba(255, 255, 255, 0.16)",
            borderRadius: 24,
            padding: "28px 36px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", fontSize: 20, color: "#cbd5e1" }}>
              {focusedShare ? "Amount Due" : "Total Bill"}
            </div>
            <div style={{ display: "flex", fontSize: 56, fontWeight: 800, color: "#5eead4" }}>
              {displayAmount}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", fontSize: 22, fontWeight: 600 }}>
              {bill.payeeName}
            </div>
            <div style={{ display: "flex", fontSize: 20, color: "#cbd5e1" }}>
              {`PromptPay ${maskedTarget}`}
            </div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
