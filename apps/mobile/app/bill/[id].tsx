import { useCallback, useRef, useState, type ComponentRef } from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  HeartHandshake,
  Send,
  Smile,
} from 'lucide-react-native';
import {
  THAI_BANKS,
  buildNudgeMessage,
  formatThb,
  getBankConfig,
  maskTargetSafe,
  type NudgeTone,
  type ThaiBankCode,
} from '@harnbill/core';
import { BankLogoSvg } from '@/components/BankLogoSvg';
import { FriendQrModal } from '@/components/FriendQrModal';
import { PaymentSuccessModal } from '@/components/PaymentSuccessModal';
import { PromptPayQrCard } from '@/components/PromptPayQrCard';
import {
  addFriendByCode,
  getBillById,
  getCurrentUser,
  getDefaultPayerBank,
  getWebBaseUrl,
  markSharePaid,
  setDefaultPayerBank,
  type BillRecord,
  type BillShareRecord,
} from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { executeOneTapPay, type OneTapPayResult } from '@/lib/bank-launcher';

export default function BillDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const qrRef = useRef<ComponentRef<typeof View> | null>(null);

  const [bill, setBill] = useState<BillRecord | null>(null);
  const [defaultBank, setDefaultBank] = useState<ThaiBankCode>('KBANK');
  const [nudgeTone, setNudgeTone] = useState<NudgeTone>('polite');
  const [selectedShareId, setSelectedShareId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [bankLaunchStatus, setBankLaunchStatus] =
    useState<OneTapPayResult | null>(null);
  const [copiedTargetFeedback, setCopiedTargetFeedback] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [successInfo, setSuccessInfo] = useState<{
    name: string;
    amountSatang: number;
    transRef?: string;
  } | null>(null);
  const currentUser = getCurrentUser();

  const loadBill = useCallback(async () => {
    if (!id) return;
    const data = await getBillById(id);
    setBill(data);
    setDefaultBank(getDefaultPayerBank());
    if (data && data.shares.length > 0) {
      const firstUnpaid =
        data.shares.find((s) => s.status !== 'PAID') ?? data.shares[0];
      if (firstUnpaid) {
        setSelectedShareId((prev) => prev ?? firstUnpaid.id);
      }
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadBill();
    }, [loadBill]),
  );

  const isOwner = Boolean(
    currentUser && bill && currentUser.id === bill.ownerUserId,
  );

  if (!bill) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>ไม่พบข้อมูลบิล</Text>
      </View>
    );
  }

  const activeShare: BillShareRecord | undefined =
    bill.shares.find((s) => s.id === selectedShareId) ?? bill.shares[0];
  const qrAmountSatang = activeShare?.amountSatang ?? bill.totalSatang;
  const bankConfig = getBankConfig(defaultBank);

  const handleSelectBank = (code: ThaiBankCode) => {
    setDefaultPayerBank(code);
    setDefaultBank(code);
  };

  const handleOneTapPay = async () => {
    if (isOwner) return;
    setPaying(true);
    try {
      const res = await executeOneTapPay({
        qrViewRef: qrRef,
        bankCode: defaultBank,
        amountSatang: qrAmountSatang,
        promptPayTarget: bill.promptPayTarget,
      });
      setBankLaunchStatus(res);
    } finally {
      setPaying(false);
    }
  };

  const handleCopyTarget = async () => {
    await Clipboard.setStringAsync(bill.promptPayTarget);
    setCopiedTargetFeedback(true);
    setTimeout(() => setCopiedTargetFeedback(false), 2000);
  };

  const handleShareNudge = async (share: BillShareRecord) => {
    const payUrl = `${getWebBaseUrl()}/p/${share.payToken}`;
    const message = buildNudgeMessage({
      recipientName: share.name,
      billTitle: bill.title,
      amountSatang: share.amountSatang,
      payUrl,
      tone: nudgeTone,
      payeeName: bill.payeeName,
      promptPayMasked: maskTargetSafe(bill.promptPayTarget),
    });

    await Share.share({
      message,
      title: `HarnBill: ${bill.title}`,
    });
  };

  const handleApproveSlip = async (shareId: string) => {
    const targetShare = bill.shares.find((s) => s.id === shareId);
    const updated = await markSharePaid(bill.id, shareId);
    if (updated) {
      setBill(updated);
      const updatedShare = updated.shares.find((s) => s.id === shareId);
      setSuccessInfo({
        name: targetShare?.name ?? bill.payeeName,
        amountSatang: targetShare?.amountSatang ?? bill.totalSatang,
        transRef: updatedShare?.slipTransRef,
      });
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* PromptPay QR Card (View-Shot target) */}
      <PromptPayQrCard
        captureRef={qrRef}
        target={bill.promptPayTarget}
        amountSatang={qrAmountSatang}
        payeeName={bill.payeeName}
        billTitle={`${bill.title}${activeShare ? ` (${activeShare.name})` : ''}`}
      />

      {isOwner ? (
        <View style={styles.ownerNoticeCard}>
          <Text style={styles.ownerNoticeText}>
            คุณเป็นเจ้าของบิลนี้ — ไม่สามารถโอนเงินเข้าบิลของตัวเองได้
            (แชร์ลิงก์หรือให้เพื่อนสแกน QR เพื่อโอนเข้ามา)
          </Text>
        </View>
      ) : (
        <>
          {/* Bank Logo Strip */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.bankStrip}
          >
            {THAI_BANKS.map((bank) => {
              const selected = bank.code === defaultBank;
              return (
                <Pressable
                  key={bank.code}
                  onPress={() => handleSelectBank(bank.code)}
                  style={[
                    styles.bankStripItem,
                    selected && {
                      borderColor: bank.brandColor,
                      borderWidth: 2,
                      backgroundColor: '#FFFFFF',
                    },
                  ]}
                >
                  <BankLogoSvg code={bank.code} size={32} />
                  <Text style={styles.bankStripLabel}>{bank.shortLabel}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* 1-Tap Pay via Default Bank (Tino Green #2EA63A CTA) */}
          <Pressable
            onPress={handleOneTapPay}
            disabled={paying}
            style={[styles.payBtn, { backgroundColor: '#2EA63A' }]}
          >
            <View style={styles.payBtnRow}>
              <BankLogoSvg code={defaultBank} size={28} />
              <Text style={[styles.payBtnText, { color: '#FFFFFF' }]}>
                {paying
                  ? 'กำลังเปิดแอปธนาคาร...'
                  : `จ่าย ${formatThb(qrAmountSatang)} ผ่าน ${bankConfig.shortLabel}`}
              </Text>
              <ExternalLink size={16} color="#FFFFFF" />
            </View>
            <Text style={[styles.payBtnSub, { color: '#FFFFFF', opacity: 0.9 }]}>
              เซฟ QR + คัดลอกยอด + เปิด {bankConfig.nameTh}
            </Text>
          </Pressable>

          <Text style={styles.payHelperNote}>
            ระบบจะบันทึก QR พร้อมเพย์ยอดเป๊ะลงอัลบั้มรูป แล้วเปิดแอปธนาคารให้คุณสแกนจากอัลบั้มเพื่อกรอกผู้รับและยอดเงินอัตโนมัติ
          </Text>
        </>
      )}

      <Pressable onPress={handleCopyTarget} style={styles.copyTargetBtn}>
        {copiedTargetFeedback ? (
          <Check size={14} color="#0F766E" />
        ) : (
          <Copy size={14} color="#475569" />
        )}
        <Text
          style={[
            styles.copyTargetBtnText,
            copiedTargetFeedback && styles.copyTargetBtnTextActive,
          ]}
        >
          {copiedTargetFeedback
            ? `คัดลอกพร้อมเพย์ ${maskTargetSafe(bill.promptPayTarget)} แล้ว`
            : `คัดลอกเลขพร้อมเพย์ ${maskTargetSafe(bill.promptPayTarget)}`}
        </Text>
      </Pressable>

      {bankLaunchStatus && (
        <View
          style={[
            styles.launchBanner,
            bankLaunchStatus.photosPermissionDenied && styles.launchBannerWarn,
          ]}
        >
          <View style={styles.launchBannerHeader}>
            <Text
              style={[
                styles.launchBannerTitle,
                bankLaunchStatus.photosPermissionDenied &&
                  styles.launchBannerTitleWarn,
              ]}
            >
              {bankLaunchStatus.savedToPhotos
                ? 'บันทึก QR พร้อมเพย์ลงอัลบั้มรูปแล้ว'
                : bankLaunchStatus.photosPermissionDenied
                  ? 'ไม่ได้รับสิทธิ์บันทึก QR ลงอัลบั้ม — กรุณาอนุญาตสิทธิ์รูปภาพหรือแคปหน้าจอ QR'
                  : `คัดลอกยอด ${bankLaunchStatus.copiedText} บาทแล้ว`}
            </Text>
            <Pressable
              onPress={() => setBankLaunchStatus(null)}
              hitSlop={8}
            >
              <Text style={styles.launchBannerDismiss}>ปิด</Text>
            </Pressable>
          </View>
          <Text style={styles.launchBannerGuide}>
            {bankLaunchStatus.scanGuideTh}
          </Text>
          <Text style={styles.launchBannerNext}>
            โอนเสร็จแล้ว กดอัปโหลดสลิปด้านล่างเพื่อยืนยันยอดทันที
          </Text>
        </View>
      )}

      {/* Polite Nudge Tone Picker */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>โทนข้อความสะกิดเพื่อน</Text>
        <View style={styles.toneRow}>
          {(
            [
              { key: 'polite', label: 'สุภาพ', icon: HeartHandshake },
              { key: 'friendly', label: 'กันเอง', icon: Smile },
              { key: 'bot', label: 'บอท', icon: Bot },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = nudgeTone === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setNudgeTone(t.key)}
                style={[styles.toneChip, active && styles.toneChipActive]}
              >
                <Icon size={14} color={active ? '#FFFFFF' : '#475569'} />
                <Text
                  style={[
                    styles.toneChipText,
                    active && styles.toneChipTextActive,
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Shares List */}
      <View style={styles.card}>
        <View style={styles.sharesHeaderRow}>
          <Text style={styles.sectionTitle}>
            ผู้ร่วมหาร ({bill.shares.length} คน • {formatThb(bill.totalSatang)})
          </Text>
          {currentUser && (
            <Pressable
              onPress={() => setInviteOpen(true)}
              style={styles.invitePillBtn}
            >
              <Text style={styles.invitePillText}>
                {t('friend.inviteBillLink')}
              </Text>
            </Pressable>
          )}
        </View>

        {bill.shares.map((share) => {
          const isSelected = share.id === activeShare?.id;
          const isPaid = share.status === 'PAID';
          const isPending = share.status === 'PENDING_VERIFY';
          const isSelfShare = Boolean(
            currentUser && share.userId === currentUser.id,
          );

          return (
            <Pressable
              key={share.id}
              onPress={() => setSelectedShareId(share.id)}
              style={[styles.shareRow, isSelected && styles.shareRowSelected]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.shareName}>{share.name}</Text>
                <Text style={styles.shareAmount}>
                  {formatThb(share.amountSatang)}
                </Text>
                {share.slipTransRef && (
                  <Text style={styles.slipRef}>
                    สลิป: {share.slipBankName ?? 'Bank'} • {share.slipTransRef}
                  </Text>
                )}
              </View>

              <View style={styles.shareActions}>
                <View
                  style={[
                    styles.statusBadge,
                    isPaid
                      ? styles.badgePaid
                      : isPending
                        ? styles.badgePending
                        : styles.badgeUnpaid,
                  ]}
                >
                  <Text style={styles.statusText}>
                    {isPaid
                      ? 'จ่ายแล้ว'
                      : isPending
                        ? 'รอตรวจ'
                        : 'ยังไม่จ่าย'}
                  </Text>
                </View>

                {!isPaid && !isSelfShare && (
                  <View style={styles.actionBtns}>
                    <Pressable
                      onPress={() => handleShareNudge(share)}
                      style={styles.nudgeBtn}
                    >
                      <Send size={12} color="#0369A1" />
                      <Text style={styles.nudgeBtnText}>ทวง</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleApproveSlip(share.id)}
                      style={styles.approveBtn}
                    >
                      <Check size={12} color="#FFFFFF" strokeWidth={3} />
                      <Text style={styles.approveBtnText}>อนุมัติ</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>

      {successInfo && (
        <PaymentSuccessModal
          visible
          payerName={successInfo.name}
          amountSatang={successInfo.amountSatang}
          transRef={successInfo.transRef}
          onClose={() => setSuccessInfo(null)}
        />
      )}

      {currentUser && (
        <FriendQrModal
          visible={inviteOpen}
          currentUser={currentUser}
          billId={bill.id}
          onAddFriend={addFriendByCode}
          onClose={() => setInviteOpen(false)}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyText: { color: '#64748B', fontSize: 15 },
  ownerNoticeCard: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  ownerNoticeText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: '#065F46',
    textAlign: 'center',
  },
  bankStrip: { gap: 8, paddingVertical: 2 },
  bankStripItem: {
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    gap: 4,
    minWidth: 68,
  },
  bankStripLabel: { fontSize: 10, fontWeight: '700', color: '#0F172A' },
  payBtn: {
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 4,
  },
  payBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  payBtnText: { fontSize: 16, fontWeight: '800' },
  payBtnSub: { fontSize: 11, fontWeight: '600' },
  payHelperNote: {
    fontSize: 12,
    lineHeight: 17,
    color: '#64748B',
    textAlign: 'center',
    paddingHorizontal: 6,
  },
  copyTargetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  copyTargetBtnText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  copyTargetBtnTextActive: { color: '#0F766E' },
  launchBanner: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  launchBannerWarn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  launchBannerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  launchBannerTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#166534',
  },
  launchBannerTitleWarn: {
    color: '#92400E',
  },
  launchBannerDismiss: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  launchBannerGuide: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 18,
  },
  launchBannerNext: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  sharesHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  invitePillBtn: {
    backgroundColor: '#141615',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  invitePillText: {
    color: '#6CE052',
    fontSize: 11,
    fontWeight: '800',
  },
  toneRow: { flexDirection: 'row', gap: 8 },
  toneChip: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toneChipActive: { backgroundColor: '#0F172A' },
  toneChipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  toneChipTextActive: { color: '#FFFFFF' },
  shareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  shareRowSelected: { borderColor: '#0F766E', backgroundColor: '#F0FDFA' },
  shareName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  shareAmount: { fontSize: 14, fontWeight: '800', color: '#0F766E', marginTop: 2 },
  slipRef: { fontSize: 11, color: '#64748B', marginTop: 2 },
  shareActions: { alignItems: 'flex-end', gap: 6 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgePaid: { backgroundColor: '#DCFCE7' },
  badgePending: { backgroundColor: '#FEF3C7' },
  badgeUnpaid: { backgroundColor: '#FEE2E2' },
  statusText: { fontSize: 11, fontWeight: '700', color: '#0F172A' },
  actionBtns: { flexDirection: 'row', gap: 6 },
  nudgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  nudgeBtnText: { fontSize: 11, fontWeight: '700', color: '#0369A1' },
  approveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0F766E',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  approveBtnText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
});
