import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  Bell,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Lock,
  QrCode,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react-native';
import { formatThb, type UserProfile } from '@harnbill/core';
import {
  addFriendByCode,
  clearLatestToast,
  deleteBill,
  getActiveBills,
  getCurrentUser,
  getLatestToast,
  getPaymentChannels,
  type BillRecord,
  type ToastNotice,
} from '@/lib/api';
import { LocalePill, useI18n } from '@/lib/i18n';
import { hasPin } from '@/lib/security';
import { BankLogoSvg, PromptPayLogoImage } from '@/components/BankLogoSvg';
import { FriendQrModal } from '@/components/FriendQrModal';
import { PinLockModal } from '@/components/PinLockModal';
import { TINO_COLORS } from '@/theme/tino';

type FilterMode = 'ALL' | 'OWED' | 'OWING';

interface PaymentNotification {
  id: string;
  billId: string;
  billTitle: string;
  shareName: string;
  amountSatang: number;
  status: 'PAID' | 'PENDING_VERIFY';
  paidAt: string;
  slipBankName?: string;
  slipTransRef?: string;
}

function getAvatarInitial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

export default function BillsIndexScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  const [user, setUser] = useState<UserProfile | null>(getCurrentUser());
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [paymentToastText, setPaymentToastText] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<Record<string, true>>({});
  const [pinMode, setPinMode] = useState<'setup' | 'unlock' | null>(null);
  const prevBillsRef = useRef<BillRecord[] | null>(null);

  const detectNewPayments = useCallback(
    (prev: BillRecord[], next: BillRecord[], currentUid: string) => {
      const prevStatusByShareKey = new Map<string, string>();
      for (const b of prev) {
        for (const s of b.shares) {
          prevStatusByShareKey.set(`${b.id}:${s.id}`, s.status);
        }
      }

      for (const b of next) {
        if (b.ownerUserId !== currentUid) continue;
        for (const s of b.shares) {
          if (s.userId === currentUid) continue;
          const prevStatus = prevStatusByShareKey.get(`${b.id}:${s.id}`);
          if (
            (s.status === 'PAID' || s.status === 'PENDING_VERIFY') &&
            prevStatus !== s.status
          ) {
            const msg =
              s.status === 'PAID'
                ? `🎉 ${s.name} โอนเงิน ${formatThb(s.amountSatang)} เข้าบิล '${b.title}' สำเร็จแล้ว!`
                : `⏳ ${s.name} แนบสลิป ${formatThb(s.amountSatang)} ในบิล '${b.title}' (รอตรวจสอบ)`;
            setPaymentToastText(msg);
            return;
          }
        }
      }
    },
    [],
  );

  const loadData = useCallback(
    async (silent = false) => {
      const u = getCurrentUser();
      if (!u) {
        router.replace('/login');
        return;
      }
      setUser(u);
      if (!silent) {
        setToast(getLatestToast());
        setRefreshing(true);
      }
      try {
        const data = await getActiveBills();
        if (prevBillsRef.current) {
          detectNewPayments(prevBillsRef.current, data, u.id);
        }
        prevBillsRef.current = data;
        setBills(data);
      } finally {
        if (!silent) {
          setRefreshing(false);
        }
      }
    },
    [detectNewPayments, router],
  );

  useFocusEffect(
    useCallback(() => {
      void loadData();
      const interval = setInterval(() => {
        void loadData(true);
      }, 15000);
      return () => clearInterval(interval);
    }, [loadData]),
  );

  const paymentNotifications = useMemo<PaymentNotification[]>(() => {
    if (!user) return [];
    const list: PaymentNotification[] = [];
    for (const bill of bills) {
      if (bill.ownerUserId !== user.id) continue;
      for (const share of bill.shares) {
        if (share.userId === user.id) continue;
        if (share.status === 'PAID' || share.status === 'PENDING_VERIFY') {
          list.push({
            id: `${bill.id}:${share.id}:${share.status}`,
            billId: bill.id,
            billTitle: bill.title,
            shareName: share.name,
            amountSatang: share.amountSatang,
            status: share.status,
            paidAt: share.paidAt ?? bill.createdAt,
            slipBankName: share.slipBankName,
            slipTransRef: share.slipTransRef,
          });
        }
      }
    }
    return list.sort(
      (a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt),
    );
  }, [bills, user]);

  const unreadCount = useMemo(
    () => paymentNotifications.filter((n) => !readNotifIds[n.id]).length,
    [paymentNotifications, readNotifIds],
  );

  const markAllRead = () => {
    const next: Record<string, true> = { ...readNotifIds };
    for (const n of paymentNotifications) {
      next[n.id] = true;
    }
    setReadNotifIds(next);
  };

  const handleOpenLock = async () => {
    if (!user) return;
    const configured = await hasPin(user.id);
    setPinMode(configured || user.pinEnabled ? 'unlock' : 'setup');
  };

  const handleDeleteBill = (bill: BillRecord) => {
    Alert.alert(t('home.deleteConfirm'), bill.title, [
      { text: t('home.cancel'), style: 'cancel' },
      {
        text: t('home.deleteYes'),
        style: 'destructive',
        onPress: async () => {
          const res = await deleteBill(bill.id);
          if (!res.ok) {
            Alert.alert('Error', res.error ?? 'Cannot delete');
            return;
          }
          setToast(getLatestToast());
          await loadData();
        },
      },
    ]);
  };

  const owedToMeSatang = bills
    .filter((b) => b.direction === 'OWED')
    .reduce(
      (sum, b) =>
        sum +
        b.shares
          .filter((s) => s.status !== 'PAID')
          .reduce((sSum, s) => sSum + s.amountSatang, 0),
      0,
    );

  const iOweSatang = bills
    .filter((b) => b.direction === 'OWING')
    .reduce(
      (sum, b) =>
        sum +
        b.shares
          .filter((s) => s.status !== 'PAID')
          .reduce((sSum, s) => sSum + s.amountSatang, 0),
      0,
    );

  const netSatang = owedToMeSatang - iOweSatang;
  const defaultChannel =
    getPaymentChannels().find((c) => c.isDefault) ?? getPaymentChannels()[0];

  const filtered = bills.filter((b) =>
    filter === 'ALL' ? true : b.direction === filter,
  );

  const renderHeader = () => (
    <View style={styles.headerWrap}>
      {/* Tino Dark Hero */}
      <View
        style={[
          styles.heroCard,
          { paddingTop: Math.max(insets.top, 14) + 8 },
        ]}
      >
        {/* User Profile Row */}
        <View style={styles.userRow}>
          <Pressable
            onPress={() => router.push('/(tabs)/settings')}
            style={styles.userPill}
          >
            <View
              style={[
                styles.avatarCircle,
                { backgroundColor: user?.avatarColor ?? TINO_COLORS.greenEnd },
              ]}
            >
              <Text style={styles.avatarText}>
                {getAvatarInitial(user?.displayName ?? 'U')}
              </Text>
            </View>
            <View>
              <Text style={styles.helloText}>
                {t('home.hello')} {user?.displayName ?? 'HarnBill'}
              </Text>
              <Text style={styles.tapProfileText}>{t('home.tapProfile')}</Text>
            </View>
          </Pressable>

          <View style={styles.headerActions}>
            <LocalePill dark />
            <Pressable
              onPress={() => setNotifOpen(true)}
              style={styles.iconBtn}
              accessibilityLabel="Notifications"
            >
              <Bell size={17} color="#FFFFFF" />
              {unreadCount > 0 && (
                <View style={styles.notifBadge}>
                  <Text style={styles.notifBadgeText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </View>
              )}
            </Pressable>
            <Pressable
              onPress={() => setQrOpen(true)}
              style={styles.iconBtn}
              accessibilityLabel="Friend QR"
            >
              <QrCode size={17} color={TINO_COLORS.greenStart} />
            </Pressable>
            <Pressable
              onPress={handleOpenLock}
              style={styles.iconBtn}
              accessibilityLabel="Lock App"
            >
              <Lock size={17} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        <View style={styles.heroTopRow}>
          <View>
            <Text style={styles.heroEyebrow}>HARNBILL • หารบิล</Text>
            <Text style={styles.heroTitle}>{t('home.owedToYou')}</Text>
          </View>
          <Pressable
            onPress={() => setHideBalance((v) => !v)}
            style={styles.eyeBtn}
          >
            {hideBalance ? (
              <EyeOff size={18} color="#FFFFFF" />
            ) : (
              <Eye size={18} color="#FFFFFF" />
            )}
          </Pressable>
        </View>

        <Text style={styles.heroAmount}>
          {hideBalance ? '฿ ••••••' : formatThb(netSatang)}
        </Text>

        {/* Tino Green Collection Dynamics Pill */}
        <View style={styles.dynamicsCard}>
          <View style={styles.dynamicsLeft}>
            <View style={styles.dynamicsIcon}>
              <TrendingUp size={16} color={TINO_COLORS.dark} />
            </View>
            <View>
              <Text style={styles.dynamicsLabel}>
                {t('home.collectionDynamics')}
              </Text>
              <Text style={styles.dynamicsValue}>
                {bills.length} {t('home.members')}
              </Text>
            </View>
          </View>
          <View style={styles.goldPill}>
            <Text style={styles.goldPillText}>LIVE</Text>
          </View>
        </View>
      </View>

      {/* 2 White Stat Cards */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, styles.owedCard]}>
          <Text style={styles.summaryLabel}>{t('home.owedToYou')}</Text>
          <Text style={[styles.summaryValue, { color: TINO_COLORS.greenEnd }]}>
            {hideBalance ? '฿ ••••' : formatThb(owedToMeSatang)}
          </Text>
        </View>
        <View style={[styles.summaryCard, styles.owingCard]}>
          <Text style={styles.summaryLabel}>{t('home.youOwe')}</Text>
          <Text style={[styles.summaryValue, { color: '#EA580C' }]}>
            {hideBalance ? '฿ ••••' : formatThb(iOweSatang)}
          </Text>
        </View>
      </View>

      {/* Dark My QR Quick Banner */}
      {defaultChannel && (
        <Pressable
          onPress={() => router.push('/(tabs)/settings')}
          style={styles.qrBanner}
        >
          <View style={styles.qrBannerLeft}>
            <PromptPayLogoImage size={32} />
            <View>
              <Text style={styles.qrBannerTitle}>
                {t('home.myQrBannerTitle')}
              </Text>
              <Text style={styles.qrBannerSub}>
                {defaultChannel.label} • {t('home.myQrBannerSub')}
              </Text>
            </View>
          </View>
          <View style={styles.qrBannerIcon}>
            <QrCode size={18} color={TINO_COLORS.greenStart} />
          </View>
        </Pressable>
      )}

      {/* Filter Chips */}
      <View style={styles.filterRow}>
        {(
          [
            { key: 'ALL', label: t('home.filterAll') },
            { key: 'OWED', label: t('home.filterOwed') },
            { key: 'OWING', label: t('home.filterOwing') },
          ] as const
        ).map(({ key, label }) => {
          const active = filter === key;
          return (
            <Pressable
              key={key}
              onPress={() => setFilter(key)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={renderHeader}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={loadData} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t('home.emptyTitle')}</Text>
            <Text style={styles.emptySub}>{t('home.emptySub')}</Text>
          </View>
        }
        renderItem={({ item }) => {
          const paidCount = item.shares.filter((s) => s.status === 'PAID').length;
          const totalCount = item.shares.length;
          const isOwed = item.direction === 'OWED';
          const isOwner = user ? item.ownerUserId === user.id : false;

          return (
            <Pressable
              onPress={() => router.push(`/bill/${item.id}`)}
              style={styles.billCard}
            >
              <View style={styles.billTop}>
                <BankLogoSvg code={item.bankCode} size={40} />
                <View style={styles.billTitleWrap}>
                  <Text style={styles.billTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.billMeta}>
                    {item.mode} •{' '}
                    {t('home.paidCount', {
                      paid: paidCount,
                      total: totalCount,
                    })}
                  </Text>
                </View>
                <View style={styles.billAmountWrap}>
                  <Text style={styles.billAmount}>
                    {formatThb(item.totalSatang)}
                  </Text>
                  <View
                    style={[
                      styles.dirBadge,
                      isOwed ? styles.dirOwed : styles.dirOwing,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dirText,
                        { color: isOwed ? TINO_COLORS.greenEnd : '#C2410C' },
                      ]}
                    >
                      {isOwed
                        ? t('home.badgeOwed')
                        : t('home.badgeOwing', { name: item.payeeName })}
                    </Text>
                  </View>
                </View>

                {isOwner && (
                  <Pressable
                    onPress={() => handleDeleteBill(item)}
                    style={styles.deleteBtn}
                    accessibilityLabel="Delete Bill"
                  >
                    <Trash2 size={16} color="#DC2626" />
                  </Pressable>
                )}
              </View>
            </Pressable>
          );
        }}
      />

      <Modal
        visible={notifOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setNotifOpen(false)}
      >
        <View
          style={[
            styles.notifBackdrop,
            { paddingTop: Math.max(insets.top, 16) },
          ]}
        >
          <View style={styles.notifSheet}>
            <View style={styles.notifHeader}>
              <Text style={styles.notifTitle}>การแจ้งเตือนการรับเงิน</Text>
              <View style={styles.notifHeaderActions}>
                {unreadCount > 0 && (
                  <Pressable onPress={markAllRead} style={styles.markReadBtn}>
                    <Text style={styles.markReadText}>อ่านทั้งหมด</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => setNotifOpen(false)}
                  style={styles.notifCloseBtn}
                >
                  <X size={18} color="#475569" />
                </Pressable>
              </View>
            </View>

            <ScrollView contentContainerStyle={styles.notifList}>
              {paymentNotifications.length === 0 ? (
                <View style={styles.notifEmpty}>
                  <Bell size={28} color="#94A3B8" />
                  <Text style={styles.notifEmptyText}>
                    ยังไม่มีรายการโอนเงินเข้ามา
                  </Text>
                </View>
              ) : (
                paymentNotifications.map((ev) => {
                  const isUnread = !readNotifIds[ev.id];
                  const isPaid = ev.status === 'PAID';
                  return (
                    <Pressable
                      key={ev.id}
                      onPress={() => {
                        setReadNotifIds((prev) => ({ ...prev, [ev.id]: true }));
                        setNotifOpen(false);
                        router.push(`/bill/${ev.billId}`);
                      }}
                      style={[
                        styles.notifRow,
                        isUnread && styles.notifRowUnread,
                      ]}
                    >
                      <View
                        style={[
                          styles.notifIconWrap,
                          {
                            backgroundColor: isPaid ? '#DCFCE7' : '#FEF3C7',
                          },
                        ]}
                      >
                        {isPaid ? (
                          <CheckCircle2 size={18} color="#15803D" />
                        ) : (
                          <Clock size={18} color="#B45309" />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.notifMsg}>
                          {isPaid
                            ? `🎉 ${ev.shareName} โอนเงิน ${formatThb(ev.amountSatang)} เข้าบิล '${ev.billTitle}' สำเร็จแล้ว!`
                            : `⏳ ${ev.shareName} แนบสลิป ${formatThb(ev.amountSatang)} ในบิล '${ev.billTitle}' (รอตรวจสอบ)`}
                        </Text>
                        <Text style={styles.notifSub}>
                          {ev.slipBankName ? `${ev.slipBankName} • ` : ''}
                          {new Date(ev.paidAt).toLocaleString('th-TH', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                      </View>
                      {isUnread && <View style={styles.unreadDot} />}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {user && (
        <>
          <FriendQrModal
            visible={qrOpen}
            currentUser={user}
            onAddFriend={addFriendByCode}
            onClose={() => setQrOpen(false)}
          />
          <PinLockModal
            visible={Boolean(pinMode)}
            mode={pinMode ?? 'unlock'}
            userId={user.id}
            biometricEnabled={user.biometricEnabled}
            allowSkip={pinMode === 'setup'}
            onSuccess={() => setPinMode(null)}
            onClose={() => setPinMode(null)}
          />
        </>
      )}

      {/* Topmost Floating Notification Banner */}
      {(paymentToastText || toast) && (
        <View
          style={[
            styles.toastBanner,
            { top: Math.max(insets.top, 12) + 8 },
            !paymentToastText && toast?.kind === 'deleted'
              ? styles.toastDeleted
              : styles.toastSuccess,
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.toastText}>
              {paymentToastText ?? t(toast!.messageKey, toast?.params)}
            </Text>
          </View>
          {!paymentToastText && toast?.shareUrl && (
            <Pressable
              onPress={async () => {
                await Clipboard.setStringAsync(toast.shareUrl!);
                Alert.alert(t('toast.linkCopied'));
              }}
              style={styles.toastCopyBtn}
            >
              <Copy size={13} color={TINO_COLORS.dark} />
              <Text style={styles.toastCopyText}>{t('toast.copyLink')}</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => {
              setPaymentToastText(null);
              clearLatestToast();
              setToast(null);
            }}
            style={styles.toastCloseBtn}
          >
            <X size={15} color="#FFFFFF" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: TINO_COLORS.bg },
  headerWrap: { gap: 12, marginBottom: 4 },
  heroCard: {
    backgroundColor: TINO_COLORS.dark,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 12,
  },
  userRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  helloText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  tapProfileText: {
    color: '#94A3B8',
    fontSize: 10,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  notifBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: TINO_COLORS.dark,
  },
  notifBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  notifBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'flex-end',
  },
  notifSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '75%',
    paddingBottom: 28,
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  notifTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: TINO_COLORS.textPrimary,
  },
  notifHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  markReadBtn: {
    backgroundColor: TINO_COLORS.mint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  markReadText: {
    fontSize: 12,
    fontWeight: '700',
    color: TINO_COLORS.greenEnd,
  },
  notifCloseBtn: {
    padding: 4,
  },
  notifList: {
    padding: 16,
    gap: 10,
  },
  notifEmpty: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 8,
  },
  notifEmptyText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  notifRowUnread: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  notifIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifMsg: {
    fontSize: 13,
    fontWeight: '700',
    color: TINO_COLORS.textPrimary,
    lineHeight: 18,
  },
  notifSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 3,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: TINO_COLORS.greenEnd,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: TINO_COLORS.greenStart,
    letterSpacing: 1,
  },
  heroTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#CBD5E1',
    marginTop: 2,
  },
  eyeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAmount: {
    fontSize: 32,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  dynamicsCard: {
    backgroundColor: TINO_COLORS.greenStart,
    borderRadius: 18,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dynamicsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dynamicsIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dynamicsLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: TINO_COLORS.dark,
  },
  dynamicsValue: {
    fontSize: 13,
    fontWeight: '800',
    color: TINO_COLORS.dark,
  },
  goldPill: {
    backgroundColor: TINO_COLORS.gold,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  goldPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: TINO_COLORS.dark,
  },
  toastBanner: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    elevation: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toastSuccess: {
    backgroundColor: '#14532D',
  },
  toastDeleted: {
    backgroundColor: '#991B1B',
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  toastCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: TINO_COLORS.greenStart,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  toastCopyText: {
    fontSize: 11,
    fontWeight: '800',
    color: TINO_COLORS.dark,
  },
  toastCloseBtn: {
    padding: 4,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: TINO_COLORS.border,
  },
  owedCard: { borderLeftWidth: 4, borderLeftColor: TINO_COLORS.greenEnd },
  owingCard: { borderLeftWidth: 4, borderLeftColor: '#EA580C' },
  summaryLabel: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  summaryValue: { fontSize: 18, fontWeight: '800', marginTop: 4 },
  qrBanner: {
    marginHorizontal: 16,
    backgroundColor: TINO_COLORS.capsule,
    borderRadius: 18,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  qrBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  qrBannerTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  qrBannerSub: { color: '#94A3B8', fontSize: 11, marginTop: 2 },
  qrBannerIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: 'rgba(108,224,82,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 2,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#E5E7EB',
  },
  chipActive: { backgroundColor: TINO_COLORS.dark },
  chipText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  listContent: { paddingBottom: 24, gap: 10 },
  billCard: {
    marginHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: TINO_COLORS.border,
  },
  billTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  billTitleWrap: { flex: 1 },
  billTitle: { fontSize: 15, fontWeight: '700', color: TINO_COLORS.textPrimary },
  billMeta: { fontSize: 12, color: '#64748B', marginTop: 3 },
  billAmountWrap: { alignItems: 'flex-end' },
  billAmount: { fontSize: 16, fontWeight: '800', color: TINO_COLORS.textPrimary },
  dirBadge: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  dirOwed: { backgroundColor: TINO_COLORS.mint },
  dirOwing: { backgroundColor: '#FFEDD5' },
  dirText: { fontSize: 11, fontWeight: '700' },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { paddingVertical: 48, alignItems: 'center', gap: 4, paddingHorizontal: 24 },
  emptyTitle: { color: TINO_COLORS.textPrimary, fontSize: 16, fontWeight: '800' },
  emptySub: { color: '#94A3B8', fontSize: 12, textAlign: 'center' },
});
