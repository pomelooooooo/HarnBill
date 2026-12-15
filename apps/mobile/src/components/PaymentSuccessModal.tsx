import { useEffect, useRef } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Check } from 'lucide-react-native';
import { formatThb } from '@harnbill/core';
import { useI18n } from '@/lib/i18n';
import { TINO_COLORS } from '@/theme/tino';

interface PaymentSuccessModalProps {
  visible: boolean;
  payerName: string;
  amountSatang: number;
  transRef?: string;
  onClose: () => void;
}

const CONFETTI_DOTS = [
  { color: '#6CE052', top: -26, left: -56, size: 10 },
  { color: '#F5D227', top: -44, left: 10, size: 8 },
  { color: '#38BDF8', top: -24, left: 62, size: 9 },
  { color: '#F472B6', top: 18, left: -68, size: 8 },
  { color: '#F5D227', top: 28, left: 66, size: 10 },
  { color: '#6CE052', top: 54, left: -42, size: 7 },
  { color: '#A78BFA', top: 52, left: 46, size: 8 },
] as const;

export function PaymentSuccessModal({
  visible,
  payerName,
  amountSatang,
  transRef,
  onClose,
}: PaymentSuccessModalProps) {
  const { t } = useI18n();
  const checkScale = useRef(new Animated.Value(0.2)).current;
  const ringScale = useRef(new Animated.Value(0.8)).current;
  const ringOpacity = useRef(new Animated.Value(0.9)).current;
  const confettiScale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    checkScale.setValue(0.2);
    ringScale.setValue(0.8);
    ringOpacity.setValue(0.9);
    confettiScale.setValue(0);

    Animated.parallel([
      Animated.spring(checkScale, {
        toValue: 1,
        friction: 5,
        tension: 110,
        useNativeDriver: true,
      }),
      Animated.spring(confettiScale, {
        toValue: 1,
        friction: 6,
        tension: 80,
        useNativeDriver: true,
      }),
      Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(ringScale, {
              toValue: 1.45,
              duration: 1100,
              useNativeDriver: true,
            }),
            Animated.timing(ringOpacity, {
              toValue: 0,
              duration: 1100,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(ringScale, {
              toValue: 0.85,
              duration: 0,
              useNativeDriver: true,
            }),
            Animated.timing(ringOpacity, {
              toValue: 0.85,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ),
    ]).start();
  }, [visible, checkScale, ringScale, ringOpacity, confettiScale]);

  const refCode = transRef || `HB-${Date.now().toString().slice(-8)}`;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.animStage}>
            {/* Pulse Ring */}
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  opacity: ringOpacity,
                  transform: [{ scale: ringScale }],
                },
              ]}
            />

            {/* Confetti Dots */}
            {CONFETTI_DOTS.map((dot, idx) => (
              <Animated.View
                key={idx}
                style={[
                  styles.confettiDot,
                  {
                    width: dot.size,
                    height: dot.size,
                    borderRadius: dot.size / 2,
                    backgroundColor: dot.color,
                    transform: [
                      { translateX: dot.left },
                      { translateY: dot.top },
                      { scale: confettiScale },
                    ],
                  },
                ]}
              />
            ))}

            {/* Pop-in Check Circle */}
            <Animated.View
              style={[
                styles.checkCircle,
                { transform: [{ scale: checkScale }] },
              ]}
            >
              <Check size={38} color={TINO_COLORS.dark} strokeWidth={3.4} />
            </Animated.View>
          </View>

          <Text style={styles.title}>{t('pay.successTitle')}</Text>
          <Text style={styles.amount}>{formatThb(amountSatang)}</Text>
          <Text style={styles.sub}>
            {t('pay.successSub', {
              name: payerName,
              amount: formatThb(amountSatang),
            })}
          </Text>

          <View style={styles.refPill}>
            <Text style={styles.refText}>
              {t('pay.refLabel', { ref: refCode })}
            </Text>
          </View>

          <Pressable onPress={onClose} style={styles.doneBtn}>
            <Text style={styles.doneText}>{t('pay.doneBtn')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(12, 15, 13, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 350,
    backgroundColor: TINO_COLORS.dark,
    borderRadius: 28,
    padding: 26,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(108,224,82,0.28)',
  },
  animStage: {
    width: 110,
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  pulseRing: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3,
    borderColor: TINO_COLORS.greenStart,
  },
  confettiDot: {
    position: 'absolute',
  },
  checkCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: TINO_COLORS.greenStart,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  amount: {
    fontSize: 30,
    fontWeight: '900',
    color: TINO_COLORS.greenStart,
    marginTop: 6,
  },
  sub: {
    fontSize: 13,
    color: '#CBD5E1',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 19,
  },
  refPill: {
    marginTop: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  refText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
  },
  doneBtn: {
    marginTop: 20,
    width: '100%',
    backgroundColor: TINO_COLORS.greenEnd,
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
  },
  doneText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
