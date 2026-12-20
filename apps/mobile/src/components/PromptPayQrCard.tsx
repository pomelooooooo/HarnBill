import type { ComponentRef, RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'qrcode';
import Svg, { Rect } from 'react-native-svg';
import {
  formatThb,
  generatePromptPayPayload,
  isNationalIdTarget,
  maskTargetSafe,
} from '@harnbill/core';

interface PromptPayQrCardProps {
  target: string;
  amountSatang: number;
  payeeName: string;
  billTitle: string;
  captureRef?: RefObject<ComponentRef<typeof View> | null>;
}

export function PromptPayQrCard({
  target,
  amountSatang,
  payeeName,
  billTitle,
  captureRef,
}: PromptPayQrCardProps) {
  let pp: ReturnType<typeof generatePromptPayPayload> | null = null;
  try {
    if (target.trim()) {
      pp = generatePromptPayPayload({
        target,
        amountSatang: amountSatang > 0 ? amountSatang : undefined,
      });
    }
  } catch {
    pp = null;
  }

  if (!pp) {
    const rawDigits = target.replace(/\D/g, '');
    const masked = maskTargetSafe(target);
    return (
      <View ref={captureRef} collapsable={false} style={styles.card}>
        <View style={[styles.header, styles.bankHeader]}>
          <Text style={styles.headerBadge}>โอนผ่านบัญชีธนาคาร</Text>
        </View>

        <Text style={styles.amount}>{formatThb(amountSatang)}</Text>
        <Text style={styles.payee}>{payeeName}</Text>
        {rawDigits ? (
          <Text style={styles.accountDigits}>{rawDigits}</Text>
        ) : null}
        {masked ? <Text style={styles.target}>{masked}</Text> : null}
        <Text style={styles.billTitle} numberOfLines={1}>
          {billTitle}
        </Text>
        <Text style={styles.fallbackNote}>
          ช่องทางนี้เป็นเลขบัญชีธนาคาร (ไม่มี PromptPay QR)
          กรุณาคัดลอกเลขบัญชีไปโอนในแอปธนาคาร
        </Text>
      </View>
    );
  }

  const qr = QRCode.create(pp.payload, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const data = qr.modules.data;
  const qrSize = 200;
  const cellSize = qrSize / moduleCount;

  const rects: Array<{ x: number; y: number; key: string }> = [];
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      const idx = row * moduleCount + col;
      if (data[idx]) {
        rects.push({
          x: col * cellSize,
          y: row * cellSize,
          key: `${row}-${col}`,
        });
      }
    }
  }

  return (
    <View ref={captureRef} collapsable={false} style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.headerBadge}>THAI QR PAYMENT • PromptPay</Text>
      </View>

      <View style={styles.qrWrapper}>
        <Svg width={qrSize} height={qrSize} viewBox={`0 0 ${qrSize} ${qrSize}`}>
          <Rect x={0} y={0} width={qrSize} height={qrSize} fill="#FFFFFF" />
          {rects.map((r) => (
            <Rect
              key={r.key}
              x={r.x}
              y={r.y}
              width={cellSize + 0.3}
              height={cellSize + 0.3}
              fill="#0F172A"
            />
          ))}
        </Svg>
      </View>

      <Text style={styles.amount}>{formatThb(amountSatang)}</Text>
      <Text style={styles.payee}>{payeeName}</Text>
      <Text style={styles.target}>
        {pp.maskedTarget}
        {isNationalIdTarget(target) ? ' (เลขบัตรประชาชน)' : ''}
      </Text>
      <Text style={styles.billTitle} numberOfLines={1}>
        {billTitle}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  header: {
    backgroundColor: '#003D6B',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 16,
  },
  bankHeader: {
    backgroundColor: '#1E293B',
  },
  headerBadge: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  qrWrapper: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 14,
  },
  amount: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  payee: {
    fontSize: 15,
    fontWeight: '600',
    color: '#334155',
  },
  accountDigits: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 1,
    marginTop: 6,
  },
  target: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  billTitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 6,
    maxWidth: 240,
  },
  fallbackNote: {
    fontSize: 12,
    color: '#475569',
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 18,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
});
