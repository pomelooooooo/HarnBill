import { formatThb } from './schemas';
import type { NudgeMessageInput } from './types';

/**
 * Build a Thai payment reminder ("Polite Nudge") message in polite, friendly, or bot tone.
 */
export function buildNudgeMessage(input: NudgeMessageInput): string {
  const amount = formatThb(input.amountSatang);
  const payeeLine = input.payeeName
    ? `โอนเข้าบัญชี ${input.payeeName}${input.promptPayMasked ? ` (${input.promptPayMasked})` : ''}`
    : input.promptPayMasked
      ? `PromptPay: ${input.promptPayMasked}`
      : '';

  if (input.tone === 'polite') {
    return [
      `สวัสดีครับ/ค่ะ คุณ${input.recipientName} 🙏`,
      `ขออนุญาตแจ้งยอดค่า "${input.billTitle}" จำนวน ${amount} นะครับ/คะ`,
      payeeLine,
      `สามารถสแกนจ่ายและแนบสลิปได้ที่ลิงก์นี้เลยครับ/ค่ะ:`,
      input.payUrl,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (input.tone === 'friendly') {
    return [
      `เฮ้ ${input.recipientName}! 👋`,
      `บิล "${input.billTitle}" ยอดของเธอคือ ${amount} น้าา 💸`,
      payeeLine,
      `กดลิงก์นี้เพื่อดู QR PromptPay แล้วอัปสลิปได้เลยจ้า:`,
      input.payUrl,
    ]
      .filter(Boolean)
      .join('\n');
  }

  // 'bot' tone
  return [
    `[HarnBill Bot 🤖] แจ้งเตือนยอดค้างชำระ`,
    `ผู้รับแจ้ง: ${input.recipientName}`,
    `รายการ: ${input.billTitle}`,
    `ยอดชำระ: ${amount}`,
    payeeLine,
    `ลิงก์ชำระเงิน: ${input.payUrl}`,
  ]
    .filter(Boolean)
    .join('\n');
}
