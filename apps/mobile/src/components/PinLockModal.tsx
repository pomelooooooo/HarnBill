import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Delete, Fingerprint, Lock, ShieldCheck, X } from 'lucide-react-native';
import {
  authenticateWithBiometrics,
  savePinHash,
  verifyPin,
} from '@/lib/security';
import { useI18n } from '@/lib/i18n';
import { TINO_COLORS } from '@/theme/tino';

interface PinLockModalProps {
  visible: boolean;
  mode: 'setup' | 'unlock';
  userId: string;
  biometricEnabled?: boolean;
  allowSkip?: boolean;
  onSuccess: () => void;
  onClose?: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['BIO', '0', 'DEL'],
] as const;

export function PinLockModal({
  visible,
  mode,
  userId,
  biometricEnabled = true,
  allowSkip = false,
  onSuccess,
  onClose,
}: PinLockModalProps) {
  const { t } = useI18n();
  const [digits, setDigits] = useState('');
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setDigits('');
      setFirstPin(null);
      setErrorMsg(null);
    }
  }, [visible, mode]);

  const handleBiometric = async () => {
    const res = await authenticateWithBiometrics(t('pin.bioUnlock'));
    if (res.success) {
      onSuccess();
    } else if (res.error) {
      setErrorMsg(res.error);
    }
  };

  const handleCompletedDigits = async (code: string) => {
    if (mode === 'setup') {
      if (!firstPin) {
        setFirstPin(code);
        setDigits('');
        setErrorMsg(null);
        return;
      }
      if (code !== firstPin) {
        setErrorMsg(t('pin.mismatch'));
        setFirstPin(null);
        setDigits('');
        return;
      }
      await savePinHash(code, userId);
      setDigits('');
      setFirstPin(null);
      onSuccess();
      return;
    }

    // mode === 'unlock'
    const ok = await verifyPin(code, userId);
    if (ok) {
      setDigits('');
      setErrorMsg(null);
      onSuccess();
    } else {
      setErrorMsg(t('pin.wrongPin'));
      setDigits('');
    }
  };

  const handlePressKey = (key: string) => {
    if (key === 'DEL') {
      setDigits((prev) => prev.slice(0, -1));
      setErrorMsg(null);
      return;
    }
    if (key === 'BIO') {
      if (mode === 'unlock' && biometricEnabled) {
        void handleBiometric();
      }
      return;
    }
    if (digits.length >= 6) return;
    const next = digits + key;
    setDigits(next);
    setErrorMsg(null);
    if (next.length === 6) {
      setTimeout(() => {
        void handleCompletedDigits(next);
      }, 90);
    }
  };

  const heading =
    mode === 'setup'
      ? firstPin
        ? t('pin.confirmHeading')
        : t('pin.setupHeading')
      : t('pin.unlockHeading');

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={() => {
        if (mode === 'setup' || allowSkip) {
          onClose?.();
        }
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          {(mode === 'setup' || allowSkip) && onClose && (
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <X size={20} color="#94A3B8" />
            </Pressable>
          )}

          <View style={styles.iconCircle}>
            {mode === 'setup' ? (
              <ShieldCheck size={28} color={TINO_COLORS.greenStart} />
            ) : (
              <Lock size={26} color={TINO_COLORS.greenStart} />
            )}
          </View>

          <Text style={styles.heading}>{heading}</Text>
          <Text style={styles.sub}>
            {mode === 'setup' ? t('pin.setupSub') : t('pin.unlockSub')}
          </Text>

          {/* 6 Dots */}
          <View style={styles.dotsRow}>
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const filled = i < digits.length;
              return (
                <View
                  key={i}
                  style={[styles.dot, filled && styles.dotFilled]}
                />
              );
            })}
          </View>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          {/* Keypad */}
          <View style={styles.keypad}>
            {KEYPAD_ROWS.map((row, rIdx) => (
              <View key={rIdx} style={styles.keyRow}>
                {row.map((key) => {
                  if (key === 'BIO') {
                    const showBio = mode === 'unlock' && biometricEnabled;
                    return (
                      <Pressable
                        key={key}
                        disabled={!showBio}
                        onPress={() => handlePressKey('BIO')}
                        style={[styles.keyBtn, !showBio && { opacity: 0.2 }]}
                      >
                        <Fingerprint size={24} color={TINO_COLORS.greenStart} />
                      </Pressable>
                    );
                  }
                  if (key === 'DEL') {
                    return (
                      <Pressable
                        key={key}
                        onPress={() => handlePressKey('DEL')}
                        style={styles.keyBtn}
                      >
                        <Delete size={22} color="#CBD5E1" />
                      </Pressable>
                    );
                  }
                  return (
                    <Pressable
                      key={key}
                      onPress={() => handlePressKey(key)}
                      style={styles.keyBtn}
                    >
                      <Text style={styles.keyText}>{key}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {mode === 'unlock' && biometricEnabled && (
            <Pressable onPress={handleBiometric} style={styles.bioPill}>
              <Fingerprint size={16} color={TINO_COLORS.dark} />
              <Text style={styles.bioPillText}>{t('pin.bioUnlock')}</Text>
            </Pressable>
          )}

          {(mode === 'setup' || allowSkip) && onClose && (
            <Pressable onPress={onClose} style={styles.skipBtn}>
              <Text style={styles.skipText}>{t('pin.skipForNow')}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(10, 12, 11, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 370,
    backgroundColor: TINO_COLORS.dark,
    borderRadius: 30,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 6,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(108, 224, 82, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  heading: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  sub: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 18,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 14,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#475569',
    backgroundColor: 'transparent',
  },
  dotFilled: {
    backgroundColor: TINO_COLORS.greenStart,
    borderColor: TINO_COLORS.greenStart,
  },
  errorText: {
    color: '#F87171',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  keypad: {
    width: '100%',
    gap: 12,
    marginTop: 6,
  },
  keyRow: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
  },
  keyBtn: {
    width: 68,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  bioPill: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: TINO_COLORS.greenStart,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  bioPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: TINO_COLORS.dark,
  },
  skipBtn: {
    marginTop: 12,
    paddingVertical: 6,
  },
  skipText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
});
