import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getStoreMode, recordWebhookPayment } from "@/lib/store";

function getWebhookSecret(): string {
  return (
    process.env.PAYMENT_WEBHOOK_SECRET?.trim() ||
    process.env.AUTH_SESSION_SECRET?.trim() ||
    "harnbill-dev-hmac-secret-2026-tino"
  );
}

function verifyHmacSignature(rawBody: string, signatureHeader: string | null): boolean {
  if (!signatureHeader) return false;
  const cleanSig = signatureHeader.trim().replace(/^sha256=/i, "");
  const expected = crypto
    .createHmac("sha256", getWebhookSecret())
    .update(rawBody)
    .digest("hex");

  const sigBuf = Buffer.from(cleanSig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

interface NormalizedWebhookPayload {
  billShareId?: string;
  shareToken?: string;
  amountSatang?: number;
  transRef: string;
  sendingBankCode?: string;
  provider: string;
}

function normalizeWebhookPayload(
  body: Record<string, unknown>,
): NormalizedWebhookPayload | null {
  // 1. Stripe payment_intent.succeeded
  if (
    typeof body.type === "string" &&
    body.type.startsWith("payment_intent.") &&
    body.data &&
    typeof body.data === "object"
  ) {
    const obj = (body.data as Record<string, unknown>).object as
      | Record<string, unknown>
      | undefined;
    const meta = (obj?.metadata ?? {}) as Record<string, unknown>;
    const billShareId =
      typeof meta.billShareId === "string" ? meta.billShareId : undefined;
    const shareToken =
      typeof meta.shareToken === "string" ? meta.shareToken : undefined;
    const transRef = typeof obj?.id === "string" ? obj.id : "";
    const amountSatang =
      typeof obj?.amount_received === "number"
        ? Math.round(obj.amount_received)
        : undefined;

    if ((billShareId || shareToken) && transRef) {
      return {
        billShareId,
        shareToken,
        amountSatang,
        transRef,
        provider: "stripe_promptpay",
      };
    }
  }

  // 2. Omise / Opn
  if (
    body.object === "event" &&
    body.data &&
    typeof body.data === "object"
  ) {
    const data = body.data as Record<string, unknown>;
    const meta = (data.metadata ?? {}) as Record<string, unknown>;
    const billShareId =
      typeof meta.billShareId === "string" ? meta.billShareId : undefined;
    const shareToken =
      typeof meta.shareToken === "string" ? meta.shareToken : undefined;
    const transRef = typeof data.id === "string" ? data.id : "";
    const amountSatang =
      typeof data.amount === "number" ? Math.round(data.amount) : undefined;

    if ((billShareId || shareToken) && transRef) {
      return {
        billShareId,
        shareToken,
        amountSatang,
        transRef,
        provider: "omise_promptpay",
      };
    }
  }

  // 3. Thai Bank Bill Payment (billPaymentRef1/billPaymentRef2, amount in THB)
  if (
    typeof body.transactionId === "string" &&
    (typeof body.billPaymentRef1 === "string" ||
      typeof body.billPaymentRef2 === "string")
  ) {
    const ref1 =
      typeof body.billPaymentRef1 === "string" ? body.billPaymentRef1.trim() : "";
    const ref2 =
      typeof body.billPaymentRef2 === "string" ? body.billPaymentRef2.trim() : "";
    const amountThb = Number(body.amount);
    const amountSatang =
      Number.isFinite(amountThb) && amountThb > 0
        ? Math.round(amountThb * 100)
        : undefined;

    return {
      billShareId: ref1 || undefined,
      shareToken: ref2 || ref1 || undefined,
      amountSatang,
      transRef: body.transactionId.trim(),
      sendingBankCode:
        typeof body.sendingBankCode === "string"
          ? body.sendingBankCode
          : undefined,
      provider: "thai_bank_bill_payment",
    };
  }

  // 4. Direct HarnBill format
  const billShareId =
    typeof body.billShareId === "string" ? body.billShareId.trim() : undefined;
  const shareToken =
    typeof body.shareToken === "string" ? body.shareToken.trim() : undefined;
  const transRef =
    typeof body.transRef === "string" ? body.transRef.trim() : "";
  const amountSatang =
    typeof body.amountSatang === "number"
      ? Math.round(body.amountSatang)
      : undefined;

  if ((billShareId || shareToken) && transRef) {
    return {
      billShareId,
      shareToken,
      amountSatang,
      transRef,
      sendingBankCode:
        typeof body.sendingBankCode === "string"
          ? body.sendingBankCode
          : undefined,
      provider:
        typeof body.provider === "string" ? body.provider : "harnbill_signed",
    };
  }

  return null;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "harnbill-payment-webhook",
    mode: getStoreMode(),
    supportedProviders: [
      "harnbill_signed",
      "stripe_promptpay",
      "omise_promptpay",
      "thai_bank_bill_payment",
    ],
  });
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-harnbill-signature");

    if (!verifyHmacSignature(rawBody, signature)) {
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 401 },
      );
    }

    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const normalized = normalizeWebhookPayload(parsed);

    if (!normalized) {
      return NextResponse.json(
        { error: "Unsupported or incomplete payment webhook payload" },
        { status: 400 },
      );
    }

    const result = await recordWebhookPayment({
      ...normalized,
      rawPayload: parsed,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error ?? "Webhook processing failed" },
        { status: result.statusCode },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        alreadyProcessed: result.alreadyProcessed ?? false,
        status: result.status,
        billId: result.billId,
        billShareId: result.billShareId,
        billStatus: result.billStatus,
        transRef: result.transRef,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to process webhook",
      },
      { status: 500 },
    );
  }
}
