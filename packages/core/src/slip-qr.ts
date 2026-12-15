import { crc16CcittFalse } from './promptpay';
import type { SlipQrParseResult } from './types';

export const BOT_BANK_NAMES: Record<string, string> = {
  '002': 'ธนาคารกรุงเทพ (BBL)',
  '004': 'ธนาคารกสิกรไทย (KBANK)',
  '006': 'ธนาคารกรุงไทย (KTB)',
  '011': 'ธนาคารทหารไทยธนชาต (TTB)',
  '014': 'ธนาคารไทยพาณิชย์ (SCB)',
  '022': 'ธนาคารซีไอเอ็มบี ไทย (CIMB)',
  '024': 'ธนาคารยูโอบี (UOB)',
  '025': 'ธนาคารกรุงศรีอยุธยา (BAY)',
  '030': 'ธนาคารออมสิน (GSB)',
  '033': 'ธนาคารอาคารสงเคราะห์ (GHB)',
  '034': 'ธนาคารเพื่อการเกษตรฯ (BAAC)',
  '067': 'ธนาคารทิสโก้ (TISCO)',
  '069': 'ธนาคารเกียรตินาคินภัทร (KKP)',
  '073': 'ธนาคารแลนด์ แอนด์ เฮ้าส์ (LH)',
};

interface TlvEntry {
  tag: string;
  value: string;
  startIndex: number;
  valueStartIndex: number;
}

function parseTlvEntries(input: string): TlvEntry[] | null {
  const entries: TlvEntry[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    if (cursor + 4 > input.length) {
      return null;
    }
    const tag = input.slice(cursor, cursor + 2);
    const lenStr = input.slice(cursor + 2, cursor + 4);
    if (!/^\d{2}$/.test(lenStr)) {
      return null;
    }
    const len = Number(lenStr);
    const valueStartIndex = cursor + 4;
    const valueEndIndex = valueStartIndex + len;
    if (valueEndIndex > input.length) {
      return null;
    }
    const value = input.slice(valueStartIndex, valueEndIndex);
    entries.push({ tag, value, startIndex: cursor, valueStartIndex });
    cursor = valueEndIndex;
  }

  return entries;
}

function formatTlv(tag: string, value: string): string {
  return `${tag}${value.length.toString().padStart(2, '0')}${value}`;
}

/**
 * Parse a Bank of Thailand (BOT) Mini-QR e-Slip payload.
 * Expected structure:
 * - Tag 00: Nested TLV (00 = service/API ID, 01 = sending bank code, 02 = transRef)
 * - Tag 51: Country code ("TH")
 * - Tag 91: 4-char CRC16-CCITT False checksum
 */
export function parseBotSlipQr(rawPayload: string): SlipQrParseResult {
  const trimmed = rawPayload.trim();
  const invalid = (error: string): SlipQrParseResult => ({
    valid: false,
    sendingBankCode: null,
    sendingBankName: null,
    transRef: null,
    rawPayload,
    error,
  });

  if (!trimmed || trimmed.length < 16) {
    return invalid('Payload is empty or too short');
  }

  const topEntries = parseTlvEntries(trimmed);
  if (!topEntries) {
    return invalid('Malformed TLV structure');
  }

  const tag00 = topEntries.find((e) => e.tag === '00');
  const tag51 = topEntries.find((e) => e.tag === '51');
  const tag91 = topEntries.find((e) => e.tag === '91');

  if (!tag00) {
    return invalid('Missing Tag 00 (BOT Mini-QR header)');
  }
  if (!tag51 || tag51.value !== 'TH') {
    return invalid('Missing or invalid Tag 51 (expected "TH")');
  }
  if (!tag91 || tag91.value.length !== 4) {
    return invalid('Missing or invalid Tag 91 (CRC16)');
  }

  // Verify CRC16 over everything up to and including "9104"
  const crcData = trimmed.slice(0, tag91.valueStartIndex);
  const expectedCrc = crc16CcittFalse(crcData);
  if (tag91.value.toUpperCase() !== expectedCrc) {
    return invalid(`CRC16 mismatch (expected ${expectedCrc}, got ${tag91.value.toUpperCase()})`);
  }

  const nestedEntries = parseTlvEntries(tag00.value);
  if (!nestedEntries) {
    return invalid('Malformed nested TLV in Tag 00');
  }

  const sub00 = nestedEntries.find((e) => e.tag === '00');
  const sub01 = nestedEntries.find((e) => e.tag === '01');
  const sub02 = nestedEntries.find((e) => e.tag === '02');

  if (!sub00 || !sub01 || !sub02 || !sub02.value) {
    return invalid('Missing required nested sub-tags (00, 01, 02) in Tag 00');
  }

  const sendingBankCode = sub01.value;
  const sendingBankName = BOT_BANK_NAMES[sendingBankCode] ?? `Bank (${sendingBankCode})`;
  const transRef = sub02.value;

  return {
    valid: true,
    sendingBankCode,
    sendingBankName,
    transRef,
    rawPayload: trimmed,
  };
}

/**
 * Build a valid BOT Mini-QR e-Slip TLV payload (useful for testing & verification).
 */
export function buildBotSlipQrPayload(params: {
  sendingBankCode: string;
  transRef: string;
  serviceId?: string;
}): string {
  const serviceId = params.serviceId ?? '000001';
  const nested =
    formatTlv('00', serviceId) +
    formatTlv('01', params.sendingBankCode) +
    formatTlv('02', params.transRef);

  const bodyWithoutCrc = `${formatTlv('00', nested)}${formatTlv('51', 'TH')}9104`;
  const crc = crc16CcittFalse(bodyWithoutCrc);
  return `${bodyWithoutCrc}${crc}`;
}
