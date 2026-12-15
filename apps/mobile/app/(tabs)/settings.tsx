import { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  Check,
  CreditCard,
  Fingerprint,
  History,
  Lock,
  LogOut,
  QrCode,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import {
  AVATAR_COLOR_PRESETS,
  PromptPayTargetSchema,
  formatThb,
  getBankConfig,
  maskAccountDisplay,
  parsePromptPayPayload,
  type FriendRecord,
  type ThaiBankCode,
  type UserProfile,
} from '@harnbill/core';
import { BankLogoSvg } from '@/components/BankLogoSvg';
import { BankPickerGrid } from '@/components/BankPickerGrid';
import { FriendQrModal } from '@/components/FriendQrModal';
import { PinLockModal } from '@/components/PinLockModal';
import {
  addFriendByCode,
  addPaymentChannel,
  getCurrentUser,
  getDefaultPayerBank,
  getFriends,
  getPaymentChannels,
  getSettledBills,
  listDemoUsers,
  logout,
  removeFriend,
  removePaymentChannel,
  setDefaultPayerBank,
  setDefaultPaymentChannel,
  switchDemoUser,
  updateProfile,
  type BillRecord,
  type PaymentChannel,
} from '@/lib/api';
import { LocalePill, useI18n } from '@/lib/i18n';
import { clearPin, hasPin } from '@/lib/security';
import { TINO_COLORS } from '@/theme/tino';

function getAvatarInitial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, setLocale } = useI18n();

  const [user, setUser] = useState<UserProfile | null>(getCurrentUser());
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [settledBills, setSettledBills] = useState<BillRecord[]>([]);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [defaultBank, setDefaultBank] = useState<ThaiBankCode>('KBANK');
  const [newChannelBank, setNewChannelBank] = useState<ThaiBankCode>('KBANK');

  // Edit Profile form
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editColor, setEditColor] = useState<string>(AVATAR_COLOR_PRESETS[0]);

  // Security & Modals
  const [pinConfigured, setPinConfigured] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  // Add Channel form
  const [target, setTarget] = useState('');
  const [label, setLabel] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  const loadAll = useCallback(async () => {
    const u = getCurrentUser();
    if (!u) {
      router.replace('/login');
      return;
    }
    setUser(u);
    setEditName(u.displayName);
    setEditPhone(u.phone ?? '');
    setEditColor(u.avatarColor);
    setFriends(getFriends());
    setChannels(getPaymentChannels());
    setDefaultBank(getDefaultPayerBank());
    setSettledBills(await getSettledBills());
    const hasStoredPin = await hasPin(u.id);
    setPinConfigured(hasStoredPin || u.pinEnabled);
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll]),
  );

  const handleSelectBank = (code: ThaiBankCode) => {
    setDefaultPayerBank(code);
    setDefaultBank(code);
  };

  const handleSaveProfile = () => {
    const updated = updateProfile({
      displayName: editName.trim() || user?.displayName,
      phone: editPhone.trim(),
      avatarColor: editColor,
      defaultPayerBankCode: defaultBank,
    });
    if (updated) {
      setUser(updated);
      Alert.alert(t('toast.profileSaved'));
    }
  };

  const handleToggleBiometric = (value: boolean) => {
    const updated = updateProfile({ biometricEnabled: value });
    if (updated) setUser(updated);
  };

  const handleClearPin = async () => {
    if (!user) return;
    await clearPin(user.id);
    const updated = updateProfile({ pinEnabled: false });
    if (updated) setUser(updated);
    setPinConfigured(false);
  };

  const handleSwitchDemo = async (userId: string) => {
    const next = switchDemoUser(userId);
    if (next) {
      setLocale(next.preferredLocale);
      await loadAll();
    }
  };

  const handleLogout = () => {
    logout();
    router.replace('/login');
  };

  const handlePasteQr = async () => {
    const clip = await Clipboard.getStringAsync();
    if (!clip.trim()) {
      Alert.alert('Clipboard ว่าง', 'คัดลอกข้อความ PromptPay QR หรือเบอร์โทรก่อนแล้วกดอีกครั้ง');
      return;
    }
    const parsed = parsePromptPayPayload(clip.trim());
    if (parsed.valid && parsed.target) {
      setTarget(parsed.target);
      if (parsed.payeeName) setPayeeName(parsed.payeeName);
      if (!label.trim()) setLabel(`PromptPay (${parsed.maskedTarget ?? ''})`);
      Alert.alert('นำเข้าจาก QR สำเร็จ!', `พบ ${parsed.maskedTarget ?? parsed.target}`);
      return;
    }
    const digits = clip.replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 13 || digits.length === 15) {
      setTarget(digits);
      Alert.alert('นำเข้าเลข PromptPay แล้ว', maskAccountDisplay(digits));
    } else {
      Alert.alert('ไม่พบข้อมูล PromptPay ใน Clipboard');
    }
  };

  const handleAddChannel = () => {
    const parsed = PromptPayTargetSchema.safeParse(target);
    if (!parsed.success) {
      Alert.alert(
        'PromptPay ไม่ถูกต้อง',
        'กรุณากรอกเบอร์มือถือ 10 หลัก, เลขบัตรประชาชน 13 หลัก หรือ e-Wallet 15 หลัก',
      );
      return;
    }

    const bank = getBankConfig(newChannelBank);
    addPaymentChannel({
      label: label.trim() || `พร้อมเพย์ (${bank.shortLabel})`,
      target: parsed.data,
      payeeName: payeeName.trim() || user?.displayName || 'เจ้าของบัญชี',
      bankCode: newChannelBank,
    });
    setChannels(getPaymentChannels());
    setTarget('');
    setLabel('');
    setPayeeName('');
    setShowDetails(false);
    Alert.alert(t('toast.channelSaved'));
  };

  const demoUsers = listDemoUsers();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* 1. Profile Header Card */}
      <View
        style={[
          styles.heroCard,
          { paddingTop: Math.max(insets.top, 16) + 8 },
        ]}
      >
        <View style={styles.profileTop}>
          <View
            style={[
              styles.bigAvatar,
              { backgroundColor: user?.avatarColor ?? TINO_COLORS.greenEnd },
            ]}
          >
            <Text style={styles.bigAvatarText}>
              {getAvatarInitial(user?.displayName ?? 'U')}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>{user?.displayName}</Text>
            <Text style={styles.profileEmail}>
              {user?.email} • {user?.authProvider.toUpperCase()}
            </Text>
            <Text style={styles.friendCodeBadge}>
              {user?.friendCode}
            </Text>
          </View>
          <LocalePill dark />
        </View>

        {/* Demo Switcher + Logout */}
        <View style={styles.demoSwitchRow}>
          {demoUsers.map((du) => {
            const active = du.id === user?.id;
            return (
              <Pressable
                key={du.id}
                onPress={() => handleSwitchDemo(du.id)}
                style={[styles.demoPill, active && styles.demoPillActive]}
              >
                <Text
                  style={[
                    styles.demoPillText,
                    active && styles.demoPillTextActive,
                  ]}
                >
                  {du.displayName}
                </Text>
              </Pressable>
            );
          })}
          <Pressable onPress={handleLogout} style={styles.logoutBtn}>
            <LogOut size={14} color="#FCA5A5" />
            <Text style={styles.logoutText}>{t('auth.logout')}</Text>
          </Pressable>
        </View>
      </View>

      {/* 2. Friend QR & Friends List */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.iconRow}>
            <Users size={18} color={TINO_COLORS.greenEnd} />
            <Text style={styles.sectionTitle}>{t('friend.cardTitle')}</Text>
          </View>
          <Text style={styles.countBadge}>
            {t('friend.count', { count: friends.length })}
          </Text>
        </View>
        <Text style={styles.helperText}>{t('friend.cardSub')}</Text>

        <Pressable onPress={() => setQrModalOpen(true)} style={styles.darkBtn}>
          <QrCode size={16} color={TINO_COLORS.greenStart} />
          <Text style={styles.darkBtnText}>{t('friend.myQrTitle')}</Text>
        </Pressable>

        <View style={styles.friendsWrap}>
          {friends.map((fr) => (
            <View key={fr.id} style={styles.friendPill}>
              <View
                style={[styles.miniAvatar, { backgroundColor: fr.avatarColor }]}
              >
                <Text style={styles.miniAvatarText}>
                  {getAvatarInitial(fr.displayName)}
                </Text>
              </View>
              <Text style={styles.friendPillName}>{fr.displayName}</Text>
              <Pressable
                onPress={() => setFriends(removeFriend(fr.id))}
                style={styles.removeFriendX}
              >
                <X size={12} color="#64748B" />
              </Pressable>
            </View>
          ))}
        </View>
      </View>

      {/* 3. Security: 6-Digit PIN & Biometrics */}
      <View style={styles.card}>
        <View style={styles.iconRow}>
          <ShieldCheck size={18} color={TINO_COLORS.greenEnd} />
          <Text style={styles.sectionTitle}>{t('pin.cardTitle')}</Text>
        </View>
        <Text style={styles.helperText}>{t('pin.cardSub')}</Text>

        <View style={styles.secRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.secLabel}>{t('pin.lockApp')}</Text>
            <Text style={styles.secSub}>
              {pinConfigured ? t('pin.enabled') : t('pin.notSet')}
            </Text>
          </View>
          <Pressable
            onPress={() => setPinModalOpen(true)}
            style={styles.smallBtn}
          >
            <Lock size={13} color={TINO_COLORS.greenEnd} />
            <Text style={styles.smallBtnText}>
              {pinConfigured ? t('pin.changePin') : t('pin.setPin')}
            </Text>
          </Pressable>
          {pinConfigured && (
            <Pressable
              onPress={handleClearPin}
              style={[styles.smallBtn, styles.deleteBtn]}
            >
              <Text style={styles.deleteBtnText}>{t('pin.clearPin')}</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.secRow}>
          <View style={styles.iconRow}>
            <Fingerprint size={18} color="#475569" />
            <View>
              <Text style={styles.secLabel}>{t('pin.biometricTitle')}</Text>
              <Text style={styles.secSub}>{t('pin.biometricSub')}</Text>
            </View>
          </View>
          <Switch
            value={Boolean(user?.biometricEnabled)}
            onValueChange={handleToggleBiometric}
          />
        </View>
      </View>

      {/* 4. Edit Profile & Default Payer Bank */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('profile.editTitle')}</Text>
        <TextInput
          value={editName}
          onChangeText={setEditName}
          placeholder={t('profile.displayName')}
          style={styles.input}
        />
        <TextInput
          value={editPhone}
          onChangeText={setEditPhone}
          keyboardType="phone-pad"
          placeholder={t('profile.phone')}
          style={styles.input}
        />

        <Text style={styles.subLabel}>{t('profile.avatarColor')}</Text>
        <View style={styles.colorRow}>
          {AVATAR_COLOR_PRESETS.map((c) => {
            const selected = c === editColor;
            return (
              <Pressable
                key={c}
                onPress={() => setEditColor(c)}
                style={[
                  styles.colorDot,
                  { backgroundColor: c },
                  selected && styles.colorDotSelected,
                ]}
              >
                {selected && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.subLabel}>{t('profile.defaultBank')}</Text>
        <BankPickerGrid value={defaultBank} onChange={handleSelectBank} />

        <Pressable onPress={handleSaveProfile} style={styles.addBtn}>
          <Text style={styles.addBtnText}>{t('profile.saveBtn')}</Text>
        </Pressable>
      </View>

      {/* 5. Settled Bills History */}
      <View style={styles.card}>
        <View style={styles.iconRow}>
          <History size={18} color={TINO_COLORS.greenEnd} />
          <Text style={styles.sectionTitle}>
            {t('profile.historyTitle')} ({settledBills.length})
          </Text>
        </View>

        {settledBills.length === 0 ? (
          <Text style={styles.helperText}>{t('profile.historyEmpty')}</Text>
        ) : (
          settledBills.map((sb) => (
            <Pressable
              key={sb.id}
              onPress={() => router.push(`/bill/${sb.id}`)}
              style={styles.settledRow}
            >
              <BankLogoSvg code={sb.bankCode} size={32} />
              <View style={{ flex: 1 }}>
                <Text style={styles.channelTitle} numberOfLines={1}>
                  {sb.title}
                </Text>
                <Text style={styles.channelSub}>
                  {sb.shares.length} {t('home.members')} • SETTLED
                </Text>
              </View>
              <Text style={styles.settledAmt}>{formatThb(sb.totalSatang)}</Text>
            </Pressable>
          ))
        )}
      </View>

      {/* 6. Payee Payment Channels */}
      <View style={styles.card}>
        <View style={styles.iconRow}>
          <CreditCard size={18} color={TINO_COLORS.greenEnd} />
          <Text style={styles.sectionTitle}>{t('profile.channelsTitle')}</Text>
        </View>

        {channels.map((ch) => (
          <View key={ch.id} style={styles.channelRow}>
            <BankLogoSvg code={ch.bankCode} size={34} />
            <View style={{ flex: 1 }}>
              <Text style={styles.channelTitle}>
                {ch.label} {ch.isDefault ? '★' : ''}
              </Text>
              <Text style={styles.channelSub}>
                {ch.payeeName} • {maskAccountDisplay(ch.target)}
              </Text>
            </View>
            <View style={styles.channelActions}>
              {!ch.isDefault && (
                <Pressable
                  onPress={() => setChannels(setDefaultPaymentChannel(ch.id))}
                  style={styles.smallBtn}
                >
                  <Text style={styles.smallBtnText}>ใช้หลัก</Text>
                </Pressable>
              )}
              {channels.length > 1 && (
                <Pressable
                  onPress={() => setChannels(removePaymentChannel(ch.id))}
                  style={[styles.smallBtn, styles.deleteBtn]}
                >
                  <Trash2 size={14} color="#B91C1C" />
                </Pressable>
              )}
            </View>
          </View>
        ))}

        <Pressable onPress={handlePasteQr} style={styles.qrImportBtn}>
          <QrCode size={16} color={TINO_COLORS.greenEnd} />
          <Text style={styles.qrImportText}>{t('profile.importMyQr')}</Text>
        </Pressable>

        <BankPickerGrid
          value={newChannelBank}
          onChange={setNewChannelBank}
          logoSize={30}
        />

        <TextInput
          value={target}
          onChangeText={setTarget}
          keyboardType="number-pad"
          placeholder="เบอร์พร้อมเพย์ 10 หลัก / บัตร 13 หลัก / e-Wallet 15 หลัก"
          style={styles.input}
        />

        <Pressable onPress={() => setShowDetails((v) => !v)}>
          <Text style={styles.toggleDetailsText}>
            {showDetails ? '▲ ซ่อนชื่อบัญชี' : '▼ ระบุชื่อเรียก / ชื่อบัญชี (ไม่บังคับ)'}
          </Text>
        </Pressable>

        {showDetails && (
          <>
            <TextInput
              value={label}
              onChangeText={setLabel}
              placeholder="ชื่อเรียก (เช่น พร้อมเพย์ SCB)"
              style={styles.input}
            />
            <TextInput
              value={payeeName}
              onChangeText={setPayeeName}
              placeholder="ชื่อผู้รับเงิน"
              style={styles.input}
            />
          </>
        )}

        <Pressable onPress={handleAddChannel} style={styles.addBtn}>
          <Text style={styles.addBtnText}>+ เพิ่มช่องทางรับเงิน</Text>
        </Pressable>
      </View>

      {user && (
        <>
          <FriendQrModal
            visible={qrModalOpen}
            currentUser={user}
            onAddFriend={(code) => {
              const added = addFriendByCode(code);
              if (added) setFriends(getFriends());
              return added;
            }}
            onClose={() => setQrModalOpen(false)}
          />
          <PinLockModal
            visible={pinModalOpen}
            mode="setup"
            userId={user.id}
            onSuccess={() => {
              const updated = updateProfile({ pinEnabled: true });
              if (updated) setUser(updated);
              setPinConfigured(true);
              setPinModalOpen(false);
              Alert.alert(t('pin.saved'));
            }}
            onClose={() => setPinModalOpen(false)}
          />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: TINO_COLORS.bg },
  content: { paddingBottom: 40, gap: 14 },
  heroCard: {
    backgroundColor: TINO_COLORS.dark,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 14,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bigAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  bigAvatarText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
  },
  profileName: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  profileEmail: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  friendCodeBadge: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: '800',
    color: TINO_COLORS.greenStart,
  },
  demoSwitchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  demoPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  demoPillActive: {
    backgroundColor: TINO_COLORS.greenStart,
  },
  demoPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  demoPillTextActive: {
    color: TINO_COLORS.dark,
    fontWeight: '900',
  },
  logoutBtn: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(239,68,68,0.18)',
  },
  logoutText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FCA5A5',
  },
  card: {
    marginHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: TINO_COLORS.border,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  countBadge: {
    fontSize: 12,
    fontWeight: '800',
    color: TINO_COLORS.greenEnd,
  },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: TINO_COLORS.textPrimary },
  helperText: { fontSize: 12, color: '#64748B' },
  subLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginTop: 4 },
  darkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: TINO_COLORS.dark,
    paddingVertical: 11,
    borderRadius: 12,
  },
  darkBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  friendsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  friendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingVertical: 5,
    paddingLeft: 5,
    paddingRight: 9,
  },
  miniAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  friendPillName: { fontSize: 12, fontWeight: '700', color: TINO_COLORS.textPrimary },
  removeFriendX: { padding: 2 },
  secRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  secLabel: { fontSize: 13, fontWeight: '700', color: TINO_COLORS.textPrimary },
  secSub: { fontSize: 11, color: '#64748B' },
  colorRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  colorDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDotSelected: {
    borderWidth: 3,
    borderColor: '#E2E8F0',
  },
  settledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  settledAmt: {
    fontSize: 14,
    fontWeight: '800',
    color: TINO_COLORS.greenEnd,
  },
  channelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 10,
  },
  channelTitle: { fontSize: 14, fontWeight: '700', color: TINO_COLORS.textPrimary },
  channelSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  channelActions: { flexDirection: 'row', gap: 6 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: TINO_COLORS.mint,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  smallBtnText: { fontSize: 12, fontWeight: '700', color: TINO_COLORS.greenEnd },
  deleteBtn: { backgroundColor: '#FEE2E2' },
  deleteBtnText: { fontSize: 11, fontWeight: '700', color: '#B91C1C' },
  qrImportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: TINO_COLORS.mint,
    borderWidth: 1,
    borderColor: TINO_COLORS.greenEnd,
    borderStyle: 'dashed',
    paddingVertical: 11,
    borderRadius: 12,
  },
  qrImportText: { fontSize: 13, fontWeight: '700', color: TINO_COLORS.greenEnd },
  toggleDetailsText: {
    fontSize: 12,
    color: TINO_COLORS.greenEnd,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  addBtn: {
    backgroundColor: TINO_COLORS.greenEnd,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  addBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
