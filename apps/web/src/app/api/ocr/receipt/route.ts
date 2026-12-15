import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { ReceiptOcrResultSchema } from "@harnbill/core";
import { checkAndIncrementQuota } from "@/lib/store";

const DEMO_RECEIPT_RESULT = {
  merchantName: "After You Dessert Cafe (Siam Paragon)",
  items: [
    { name: "Shibuya Honey Toast", quantity: 1, priceSatang: 24500 },
    { name: "Kakigori Thai Tea (M)", quantity: 1, priceSatang: 28500 },
    { name: "Hojicha Latte (Iced)", quantity: 2, priceSatang: 13500 },
    { name: "Strawberry Cheesecake", quantity: 1, priceSatang: 16500 },
  ],
  discountSatang: 0,
  serviceChargePercent: 10,
  vatPercent: 7,
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const isDemoRequested = Boolean(body.demo);
    const imageBase64 =
      typeof body.imageBase64 === "string" ? body.imageBase64 : "";
    const mimeType =
      typeof body.mimeType === "string" ? body.mimeType : "image/jpeg";

    const apiKey = process.env.GEMINI_API_KEY?.trim();

    if (isDemoRequested || !apiKey || !imageBase64) {
      return NextResponse.json({
        source: "demo",
        ocr: ReceiptOcrResultSchema.parse(DEMO_RECEIPT_RESULT),
      });
    }

    const quota = await checkAndIncrementQuota("gemini", 30);
    if (!quota.allowed) {
      return NextResponse.json(
        {
          source: "quota_fallback",
          warning: `ใช้งาน AI OCR ครบโควตาวันนี้แล้ว (${quota.used}/${quota.limit}) ระบบใช้ข้อมูลตัวอย่างแทน`,
          ocr: ReceiptOcrResultSchema.parse(DEMO_RECEIPT_RESULT),
        },
        { status: 200 },
      );
    }

    const cleanBase64 = imageBase64.includes(",")
      ? (imageBase64.split(",")[1] ?? "")
      : imageBase64;

    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      "Extract all line items from this Thai or English restaurant/shopping receipt as strict JSON.",
      "Convert all prices into integer satang (1 THB = 100 satang, e.g. 120.50 THB -> 12050).",
      "Return JSON matching this exact shape:",
      '{"merchantName":"string","items":[{"name":"string","quantity":1,"priceSatang":10000}],"discountSatang":0,"serviceChargePercent":10,"vatPercent":7}',
      "Note: priceSatang must be the unit price per 1 quantity in satang.",
    ].join(" ");

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
      },
    });

    const text = response.text ?? "";
    const parsedJson = JSON.parse(text);
    const validated = ReceiptOcrResultSchema.parse(parsedJson);

    return NextResponse.json({
      source: "gemini",
      quotaRemaining: quota.limit - quota.used,
      ocr: validated,
    });
  } catch (err) {
    return NextResponse.json({
      source: "fallback",
      warning:
        err instanceof Error
          ? `ไม่สามารถอ่านใบเสร็จอัตโนมัติได้ (${err.message}) ใช้ข้อมูลตัวอย่างแทน`
          : "ใช้ข้อมูลตัวอย่างแทน",
      ocr: ReceiptOcrResultSchema.parse(DEMO_RECEIPT_RESULT),
    });
  }
}
