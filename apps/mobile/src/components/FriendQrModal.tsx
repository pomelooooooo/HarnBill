import { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'qrcode';
import Svg, { Rect } from 'react-native-svg';
import { Copy, Share2, UserPlus, X } from 'lucide-react-native';
import {
  parseHarnBillQrTarget,
  type FriendRecord,
  type UserProfile,
} from '@harnbill/core';
import { getWebBaseUrl } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { TINO_COLORS } from '@/theme/tino';

interface FriendQrModalProps {
  visible: boolean;
  currentUser: UserProfile;
  billId?: string;
  onAddFriend: (codeOrLink: string) => FriendRecord | null;
  onClose: () => void;
}

export function FriendQrModal({
  visible,
  currentUser,
  billId,
  onAddFriend,
  onClose,
}: FriendQrModalProps) {
  const router = useRouter();
  const { t } = useI18n();
  const [codeInput, setCodeInput] = useState('');
  const [copied, setCopied] = useState(false);

  const inviteUrl = `${getWebBaseUrl()}/invite/${currentUser.friendCode}${
    billId ? `?bill=${encodeURIComponent(billId)}` : ''
  }`;

  const qr = QRCode.create(inviteUrl, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const data = qr.modules.data;
  const qrSize = 180;
  const cellSize = qrSize / moduleCount;

  const rects: Array<{ x: number; y: number; key: string }> = [];
  for (let r = 0; r < moduleCount; r++) {
    for (let c = 0; c < moduleCount; c++) {
      if (data[r * moduleCount + c]) {
        rects.push({
          x: c * cellSize,
          y: r * cellSize,
          key: `${r}-${c}`,
        });
      }
    }
  }

  const handleCopy = async () => {
    await Clipboard.setStringAsync(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    await Share.share({
      message: `${currentUser.displayName} — HarnBill Friend Code: ${currentUser.friendCode}\n${inviteUrl}`,
    });
  };

  const handleSubmitCode = () => {
    const raw = codeInput.trim();
    if (!raw) return;
    const parsed = parseHarnBillQrTarget(raw);
    if (!parsed) {
      Alert.alert(t('invite.notFound'));
      return;
    }

    if (parsed.kind === 'pay') {
      setCodeInput('');
      onClose();
      router.push(`/bill/${parsed.token}` as `/bill/${string}`);
      return;
    }

    if (parsed.kind === 'invite' && parsed.billId) {
      onAddFriend(parsed.code);
      setCodeInput('');
      onClose();
      router.push(`/bill/${parsed.billId}` as `/bill/${string}`);
      return;
    }

    const added = onAddFriend(parsed.code);
    if (added) {
      setCodeInput('');
      Alert.alert(
        t('toast.friendAdded', { name: added.displayName }),
        `${added.friendCode}`,
      );
    } else {
      Alert.alert(t('invite.notFound'));
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{t('friend.myQrTitle')}</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <X size={20} color="#64748B" />
            </Pressable>
          </View>

          <Text style={styles.hint}>{t('friend.myQrHint')}</Text>

          {/* QR Box */}
          <View style={styles.qrCard}>
            <Svg
              width={qrSize}
              height={qrSize}
              viewBox={`0 0 ${qrSize} ${qrSize}`}
            >
              <Rect x={0} y={0} width={qrSize} height={qrSize} fill="#FFFFFF" />
              {rects.map((item) => (
                <Rect
                  key={item.key}
                  x={item.x}
                  y={item.y}
                  width={cellSize + 0.3}
                  height={cellSize + 0.3}
                  fill={TINO_COLORS.dark}
                />
              ))}
            </Svg>
            <Text style={styles.codeLabel}>{t('friend.friendCodeLabel')}</Text>
            <Text style={styles.codeValue}>{currentUser.friendCode}</Text>
          </View>

          <View style={styles.actionRow}>
            <Pressable onPress={handleCopy} style={styles.copyBtn}>
              <Copy size={15} color="#FFFFFF" />
              <Text style={styles.copyBtnText}>
                {copied
                  ? t('toast.inviteCopied')
                  : billId
                    ? t('friend.inviteBillLink')
                    : t('friend.copyInviteLink')}
              </Text>
            </Pressable>
            <Pressable onPress={handleShare} style={styles.shareIconBtn}>
              <Share2 size={17} color={TINO_COLORS.dark} />
            </Pressable>
          </View>

          {/* Add friend by HB-XXXXXX code or invite URL */}
          <View style={styles.addSection}>
            <Text style={styles.addLabel}>{t('friend.addBtn')}</Text>
            <View style={styles.inputRow}>
              <TextInput
                value={codeInput}
                onChangeText={setCodeInput}
                placeholder={t('friend.enterCodePlaceholder')}
                autoCapitalize="characters"
                style={styles.input}
              />
              <Pressable onPress={handleSubmitCode} style={styles.addBtn}>
                <UserPlus size={16} color="#FFFFFF" />
                <Text style={styles.addBtnText}>{t('friend.addBtn')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.58)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: TINO_COLORS.textPrimary,
  },
  closeBtn: {
    padding: 4,
  },
  hint: {
    fontSize: 12,
    color: '#64748B',
  },
  qrCard: {
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  codeLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 6,
  },
  codeValue: {
    fontSize: 18,
    fontWeight: '900',
    color: TINO_COLORS.dark,
    letterSpacing: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  copyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: TINO_COLORS.dark,
    paddingVertical: 12,
    borderRadius: 14,
  },
  copyBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  shareIconBtn: {
    width: 46,
    borderRadius: 14,
    backgroundColor: TINO_COLORS.greenStart,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSection: {
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  addLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '700',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: TINO_COLORS.greenEnd,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
