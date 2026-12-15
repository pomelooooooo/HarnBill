import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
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
import * as ImagePicker from 'expo-image-picker';
import { Camera, Check, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import {
  bahtToSatang,
  calculateRecurringMonthlyBill,
  DEFAULT_FRIEND_ROSTER,
  formatThb,
  RECURRING_SERVICES,
  SPLIT_RATIO_PRESETS,
  type RecurringItemPricingMode,
  type RecurringItemSplitMode,
  type RecurringOneTimeItemInput,
  type RecurringRuleItemInput,
  type RecurringServiceId,
} from '@harnbill/core';
import {
  createRecurringRule,
  deleteRecurringRule,
  getPaymentChannels,
  getRecurringRules,
  ocrReceipt,
  toggleRecurringRule,
  triggerRecurringNow,
  updateRecurringRule,
  type PaymentChannel,
  type RecurringRuleRecord,
} from '@/lib/api';
import { BankLogoSvg, ServiceLogoNative } from '@/components/BankLogoSvg';
import { TINO_COLORS } from '@/theme/tino';

function getAvatarInitial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

interface BuilderItemDraft {
  id: string;
  name: string;
  pricingMode: RecurringItemPricingMode;
  amountBaht: string;
  ratioId: 'EQUAL' | '60_40' | '70_30';
}

export default function RecurringScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [rules, setRules] = useState<RecurringRuleRecord[]>([]);
  const [channels, setChannels] = useState<PaymentChannel[]>([]);

  // Builder Modal state (Add or Edit)
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [bTitle, setBTitle] = useState('');
  const [bServiceId, setBServiceId] = useState<RecurringServiceId | undefined>('rent');
  const [bDay, setBDay] = useState('1');
  const [bFriendRoster, setBFriendRoster] = useState<string[]>([
    'ณัฐพล (ฉัน)',
    ...DEFAULT_FRIEND_ROSTER.slice(1),
  ]);
  const [bSelectedFriends, setBSelectedFriends] = useState<string[]>([
    'ณัฐพล (ฉัน)',
    'เจมส์',
  ]);
  const [bCustomFriend, setBCustomFriend] = useState('');
  const [bChannelId, setBChannelId] = useState<string>('ch-1');
  const [bItems, setBItems] = useState<BuilderItemDraft[]>([
    {
      id: 'draft-1',
      name: 'ค่าเช่าห้อง',
      pricingMode: 'FIXED',
      amountBaht: '12000',
      ratioId: '60_40',
    },
  ]);

  // Issue This Month Modal state
  const [issueRule, setIssueRule] = useState<RecurringRuleRecord | null>(null);
  const [varAmounts, setVarAmounts] = useState<Record<string, string>>({});
  const [oneTimeItems, setOneTimeItems] = useState<
    Array<{ id: string; name: string; amountBaht: string }>
  >([]);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [issuing, setIssuing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setRules(getRecurringRules());
      const chs = getPaymentChannels();
      setChannels(chs);
      const def = chs.find((c) => c.isDefault) ?? chs[0];
      if (def) {
        setBChannelId((prev) => prev || def.id);
      }
    }, []),
  );

  const toggleBuilderFriend = (name: string) => {
    setBSelectedFriends((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );
  };

  const addCustomBuilderFriend = () => {
    const trimmed = bCustomFriend.trim();
    if (!trimmed) return;
    if (!bFriendRoster.includes(trimmed)) {
      setBFriendRoster((prev) => [...prev, trimmed]);
    }
    if (!bSelectedFriends.includes(trimmed)) {
      setBSelectedFriends((prev) => [...prev, trimmed]);
    }
    setBCustomFriend('');
  };

  const removeBuilderFriend = (name: string) => {
    if (bFriendRoster.length <= 1) return;
    setBFriendRoster((prev) => prev.filter((n) => n !== name));
    setBSelectedFriends((prev) => prev.filter((n) => n !== name));
  };

  const openAddBuilder = (serviceId?: RecurringServiceId) => {
    const preset = serviceId
      ? RECURRING_SERVICES.find((s) => s.id === serviceId)
      : undefined;
    const chs = getPaymentChannels();
    setChannels(chs);
    const def = chs.find((c) => c.isDefault) ?? chs[0];
    setEditingRuleId(null);
    setBServiceId(serviceId);
    setBTitle(preset?.defaultTitleTh ?? '');
    setBDay(String(preset?.defaultDayOfMonth ?? 25));
    setBSelectedFriends(['ณัฐพล (ฉัน)', 'เจมส์']);
    setBCustomFriend('');
    if (def) setBChannelId(def.id);
    setBItems([
      {
        id: `item-${Date.now()}`,
        name: preset?.labelTh ?? 'รายการหลัก',
        pricingMode: preset?.defaultRuleType ?? 'FIXED',
        amountBaht: preset?.suggestedAmountBaht
          ? String(preset.suggestedAmountBaht)
          : '',
        ratioId: 'EQUAL',
      },
    ]);
    setBuilderOpen(true);
  };

  const openEditBuilder = (rule: RecurringRuleRecord) => {
    const chs = getPaymentChannels();
    setChannels(chs);
    setEditingRuleId(rule.id);
    setBServiceId(rule.serviceId);
    setBTitle(rule.title);
    setBDay(String(rule.dayOfMonth));
    setBFriendRoster((prev) => {
      const merged = [...prev];
      for (const p of rule.participants) {
        if (!merged.includes(p)) merged.push(p);
      }
      return merged;
    });
    setBSelectedFriends(rule.participants);
    setBCustomFriend('');
    setBChannelId(rule.channelId);
    setBItems(
      rule.items.map((it) => {
        const w1 = it.splitWeights?.['rp-1'] ?? 50;
        const ratioId: 'EQUAL' | '60_40' | '70_30' =
          it.splitMode === 'PERCENTAGE'
            ? w1 === 70
              ? '70_30'
              : '60_40'
            : 'EQUAL';
        return {
          id: it.id,
          name: it.name,
          pricingMode: it.pricingMode,
          amountBaht:
            it.pricingMode === 'FIXED' && it.fixedAmountSatang
              ? String(it.fixedAmountSatang / 100)
              : it.lastAmountSatang
                ? String(it.lastAmountSatang / 100)
                : '',
          ratioId,
        };
      }),
    );
    setBuilderOpen(true);
  };

  const handleSaveBuilder = () => {
    if (!bTitle.trim()) {
      Alert.alert('กรุณากรอกชื่อบิลรายเดือน');
      return;
    }
    const safeParticipants =
      bSelectedFriends.length > 0 ? bSelectedFriends : ['ณัฐพล (ฉัน)', 'เจมส์'];
    const selectedCh =
      channels.find((c) => c.id === bChannelId) ?? channels[0];

    const builtItems: RecurringRuleItemInput[] = bItems
      .filter((d) => d.name.trim())
      .map((d) => {
        const satang = bahtToSatang(Number(d.amountBaht) || 0);
        const ratio = SPLIT_RATIO_PRESETS.find((r) => r.id === d.ratioId);
        const splitMode: RecurringItemSplitMode =
          ratio?.splitMode ?? 'EQUAL';
        const splitWeights =
          splitMode === 'PERCENTAGE' && ratio
            ? {
                'rp-1': ratio.weights[0],
                'rp-2': ratio.weights[1],
              }
            : undefined;
        return {
          id: d.id,
          name: d.name.trim(),
          pricingMode: d.pricingMode,
          fixedAmountSatang: d.pricingMode === 'FIXED' ? satang : undefined,
          lastAmountSatang: satang > 0 ? satang : undefined,
          splitMode,
          splitWeights,
        };
      });

    if (builtItems.length === 0) {
      Alert.alert('กรุณาเพิ่มอย่างน้อย 1 รายการ');
      return;
    }

    if (editingRuleId) {
      updateRecurringRule(editingRuleId, {
        title: bTitle.trim(),
        serviceId: bServiceId,
        bankCode: selectedCh?.bankCode,
        channelId: selectedCh?.id ?? bChannelId,
        dayOfMonth: Number(bDay) || 1,
        participants: safeParticipants,
        items: builtItems,
      });
    } else {
      const hasVar = builtItems.some((it) => it.pricingMode === 'VARIABLE');
      const fixedSum = builtItems.reduce(
        (s, it) => s + (it.fixedAmountSatang ?? 0),
        0,
      );
      createRecurringRule({
        title: bTitle.trim(),
        serviceId: bServiceId,
        bankCode: selectedCh?.bankCode,
        ruleType: hasVar ? 'VARIABLE' : 'FIXED',
        amountSatang: fixedSum,
        dayOfMonth: Number(bDay) || 1,
        participants: safeParticipants,
        items: builtItems,
        channelId: selectedCh?.id ?? bChannelId,
      });
    }

    setRules(getRecurringRules());
    setBuilderOpen(false);
  };

  const openIssueModal = (rule: RecurringRuleRecord) => {
    const initial: Record<string, string> = {};
    for (const it of rule.items) {
      if (it.pricingMode === 'VARIABLE') {
        initial[it.id] = it.lastAmountSatang
          ? String(it.lastAmountSatang / 100)
          : '';
      }
    }
    setVarAmounts(initial);
    setOneTimeItems([]);
    setIssueRule(rule);
  };

  const issuePreview = useMemo(() => {
    if (!issueRule) return null;
    const participants = issueRule.participants.map((name, idx) => ({
      id: `rp-${idx + 1}`,
      name,
    }));
    const actualAmountsByItemId: Record<string, number> = {};
    for (const it of issueRule.items) {
      if (it.pricingMode === 'VARIABLE') {
        actualAmountsByItemId[it.id] = bahtToSatang(
          Number(varAmounts[it.id]) || 0,
        );
      }
    }
    const extras: RecurringOneTimeItemInput[] = oneTimeItems
      .filter((e) => e.name.trim() && Number(e.amountBaht) > 0)
      .map((e) => ({
        id: e.id,
        name: e.name.trim(),
        amountSatang: bahtToSatang(Number(e.amountBaht) || 0),
        splitMode: 'EQUAL',
      }));

    return calculateRecurringMonthlyBill({
      participants,
      items: issueRule.items,
      actualAmountsByItemId,
      oneTimeItems: extras,
    });
  }, [issueRule, varAmounts, oneTimeItems]);

  const handleOcrForItem = async (itemId: string) => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('ต้องการสิทธิ์รูปภาพ');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        base64: true,
      });
      if (res.canceled || !res.assets[0]) return;
      setOcrLoading(true);
      const ocr = await ocrReceipt(res.assets[0].uri, res.assets[0].base64);
      setVarAmounts((prev) => ({
        ...prev,
        [itemId]: (ocr.totalSatang / 100).toFixed(2),
      }));
    } finally {
      setOcrLoading(false);
    }
  };

  const handleConfirmIssue = async () => {
    if (!issueRule) return;
    setIssuing(true);
    try {
      const itemAmounts: Record<string, number> = {};
      for (const it of issueRule.items) {
        if (it.pricingMode === 'VARIABLE') {
          itemAmounts[it.id] = bahtToSatang(Number(varAmounts[it.id]) || 0);
        }
      }
      const extras: RecurringOneTimeItemInput[] = oneTimeItems
        .filter((e) => e.name.trim() && Number(e.amountBaht) > 0)
        .map((e) => ({
          id: e.id,
          name: e.name.trim(),
          amountSatang: bahtToSatang(Number(e.amountBaht) || 0),
          splitMode: 'EQUAL',
        }));

      const bill = await triggerRecurringNow(issueRule.id, {
        itemAmounts,
        oneTimeItems: extras,
      });
      setRules(getRecurringRules());
      setIssueRule(null);
      if (bill) {
        Alert.alert('ออกบิลเดือนนี้สำเร็จ!', `${bill.title} (${formatThb(bill.totalSatang)})`, [
          { text: 'ดูบิล & ส่งทวง', onPress: () => router.push(`/bill/${bill.id}`) },
          { text: 'ตกลง' },
        ]);
      }
    } finally {
      setIssuing(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Tino Dark Hero */}
      <View
        style={[
          styles.heroCard,
          { paddingTop: Math.max(insets.top, 16) + 8 },
        ]}
      >
        <View style={styles.heroRow}>
          <View>
            <Text style={styles.heroEyebrow}>RECURRING & BUNDLES</Text>
            <Text style={styles.heroTitle}>บิลรายเดือนอัตโนมัติ</Text>
          </View>
          <Pressable
            onPress={() => openAddBuilder()}
            style={styles.heroAddBtn}
          >
            <Plus size={16} color={TINO_COLORS.dark} strokeWidth={2.8} />
            <Text style={styles.heroAddText}>เพิ่มบิลเอง</Text>
          </Pressable>
        </View>
        <Text style={styles.heroSub}>
          รองรับทั้งยอด Fix, ยอด Variable (ค่าน้ำ-ไฟตามบิล), และบิลรวมหลายรายการ 60/40
        </Text>
      </View>

      {/* 8-Service Logo Grid */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>เลือกเทมเพลตยอดนิยม</Text>
        <View style={styles.serviceGrid}>
          {RECURRING_SERVICES.map((svc) => (
            <Pressable
              key={svc.id}
              onPress={() => openAddBuilder(svc.id)}
              style={styles.serviceTile}
            >
              <ServiceLogoNative
                serviceId={svc.id}
                brandColor={svc.brandColor}
                size={38}
              />
              <Text style={styles.serviceLabel} numberOfLines={1}>
                {svc.labelTh}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Rules List */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>รายการบิลรายเดือน ({rules.length})</Text>
        {rules.map((rule) => {
          const svc = rule.serviceId
            ? RECURRING_SERVICES.find((s) => s.id === rule.serviceId)
            : undefined;
          return (
            <View key={rule.id} style={styles.ruleCard}>
              <View style={styles.ruleHeader}>
                {svc ? (
                  <ServiceLogoNative
                    serviceId={svc.id}
                    brandColor={svc.brandColor}
                    size={40}
                  />
                ) : null}
                <View style={{ flex: 1 }}>
                  <Text style={styles.ruleTitle}>{rule.title}</Text>
                  <Text style={styles.ruleMeta}>
                    ทุกวันที่ {rule.dayOfMonth} • {rule.participants.length} คน
                  </Text>
                </View>
                <Switch
                  value={rule.active}
                  onValueChange={() => setRules(toggleRecurringRule(rule.id))}
                />
              </View>

              {/* Bundle items summary */}
              <View style={styles.itemList}>
                {rule.items.map((it) => (
                  <View key={it.id} style={styles.itemPill}>
                    <Text style={styles.itemPillName} numberOfLines={1}>
                      {it.name}
                    </Text>
                    <Text style={styles.itemPillMeta}>
                      {it.pricingMode === 'FIXED'
                        ? `Fix ${formatThb(it.fixedAmountSatang ?? 0)}`
                        : `Variable${it.lastAmountSatang ? ` (เดือนก่อน ${formatThb(it.lastAmountSatang)})` : ''}`}
                      {it.splitMode === 'PERCENTAGE' && it.splitWeights
                        ? ` • ${Object.values(it.splitWeights).join('/')}`
                        : ' • หารเท่า'}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.ruleActions}>
                <Pressable
                  onPress={() => openIssueModal(rule)}
                  style={styles.issueBtn}
                >
                  <Text style={styles.issueBtnText}>ออกบิลเดือนนี้</Text>
                </Pressable>
                <Pressable
                  onPress={() => openEditBuilder(rule)}
                  style={styles.iconActionBtn}
                >
                  <Pencil size={16} color="#334155" />
                </Pressable>
                <Pressable
                  onPress={() =>
                    Alert.alert('ลบบิลรายเดือน?', rule.title, [
                      { text: 'ยกเลิก', style: 'cancel' },
                      {
                        text: 'ลบ',
                        style: 'destructive',
                        onPress: () => setRules(deleteRecurringRule(rule.id)),
                      },
                    ])
                  }
                  style={[styles.iconActionBtn, { backgroundColor: '#FEE2E2' }]}
                >
                  <Trash2 size={16} color="#DC2626" />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      {/* Issue This Month Modal */}
      <Modal
        visible={!!issueRule}
        animationType="slide"
        transparent
        onRequestClose={() => setIssueRule(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                ออกบิลเดือนนี้: {issueRule?.title}
              </Text>
              <Pressable onPress={() => setIssueRule(null)}>
                <X size={22} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 420 }}>
              {issueRule?.items.map((it) => (
                <View key={it.id} style={styles.issueItemBox}>
                  <View style={styles.issueItemTop}>
                    <Text style={styles.issueItemName}>{it.name}</Text>
                    <Text style={styles.issueItemMode}>
                      {it.pricingMode === 'FIXED'
                        ? `Fix ${formatThb(it.fixedAmountSatang ?? 0)}`
                        : 'กรอกยอดเดือนนี้'}
                    </Text>
                  </View>

                  {it.pricingMode === 'VARIABLE' && (
                    <View style={styles.varInputRow}>
                      <TextInput
                        value={varAmounts[it.id] ?? ''}
                        onChangeText={(txt) =>
                          setVarAmounts((p) => ({ ...p, [it.id]: txt }))
                        }
                        keyboardType="decimal-pad"
                        placeholder={
                          it.lastAmountSatang
                            ? `เดือนก่อน ${(it.lastAmountSatang / 100).toFixed(0)} บาท`
                            : 'กรอกยอด (บาท)'
                        }
                        style={[styles.input, { flex: 1 }]}
                      />
                      <Pressable
                        onPress={() => handleOcrForItem(it.id)}
                        disabled={ocrLoading}
                        style={styles.ocrSmallBtn}
                      >
                        {ocrLoading ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Camera size={16} color="#FFFFFF" />
                        )}
                      </Pressable>
                    </View>
                  )}

                  {it.pricingMode === 'VARIABLE' && it.lastAmountSatang ? (
                    <Text style={styles.lastMonthHint}>
                      เทียบเดือนก่อน: {formatThb(it.lastAmountSatang)}
                    </Text>
                  ) : null}
                </View>
              ))}

              {/* One-time extras */}
              <View style={styles.extrasBox}>
                <Text style={styles.label}>รายการพิเศษเฉพาะเดือนนี้</Text>
                {oneTimeItems.map((ex, idx) => (
                  <View key={ex.id} style={styles.extraRow}>
                    <TextInput
                      value={ex.name}
                      onChangeText={(txt) =>
                        setOneTimeItems((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, name: txt } : p,
                          ),
                        )
                      }
                      placeholder="เช่น ค่าล้างแอร์"
                      style={[styles.input, { flex: 1.4 }]}
                    />
                    <TextInput
                      value={ex.amountBaht}
                      onChangeText={(txt) =>
                        setOneTimeItems((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, amountBaht: txt } : p,
                          ),
                        )
                      }
                      keyboardType="decimal-pad"
                      placeholder="บาท"
                      style={[styles.input, { flex: 0.8 }]}
                    />
                    <Pressable
                      onPress={() =>
                        setOneTimeItems((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                      style={styles.trashIconBtn}
                    >
                      <Trash2 size={15} color="#DC2626" />
                    </Pressable>
                  </View>
                ))}
                <Pressable
                  onPress={() =>
                    setOneTimeItems((prev) => [
                      ...prev,
                      { id: `ot-${Date.now()}`, name: 'ค่าล้างแอร์', amountBaht: '600' },
                    ])
                  }
                  style={styles.addExtraBtn}
                >
                  <Text style={styles.addExtraText}>
                    + เพิ่มรายการพิเศษเฉพาะเดือนนี้
                  </Text>
                </Pressable>
              </View>

              {/* Live Per-Person Breakdown */}
              {issuePreview && (
                <View style={styles.breakdownBox}>
                  <Text style={styles.breakdownTitle}>
                    สรุปยอดรวม: {formatThb(issuePreview.grandTotalSatang)}
                  </Text>
                  {issuePreview.shares.map((s) => (
                    <View key={s.participantId} style={styles.breakdownRow}>
                      <Text style={styles.breakdownName}>{s.name}</Text>
                      <Text style={styles.breakdownAmt}>
                        {formatThb(s.totalSatang)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>

            <Pressable
              onPress={handleConfirmIssue}
              disabled={issuing}
              style={styles.modalPrimaryBtn}
            >
              <Text style={styles.modalPrimaryText}>
                {issuing ? 'กำลังสร้างบิล...' : 'ยืนยันออกบิลเดือนนี้'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Add / Edit Builder Modal */}
      <Modal
        visible={builderOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setBuilderOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingRuleId ? 'แก้ไขบิลรายเดือน' : 'สร้างบิลรายเดือนใหม่'}
              </Text>
              <Pressable onPress={() => setBuilderOpen(false)}>
                <X size={22} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 430 }}>
              <Text style={styles.label}>ชื่อบิล</Text>
              <TextInput
                value={bTitle}
                onChangeText={setBTitle}
                placeholder="เช่น บิลค่าห้อง Ideo Q (รวมน้ำไฟ)"
                style={styles.input}
              />

              <Text style={styles.label}>วันที่ตัดรอบ (1-28)</Text>
              <TextInput
                value={bDay}
                onChangeText={setBDay}
                keyboardType="number-pad"
                style={styles.input}
              />

              <Text style={styles.label}>
                เพื่อนร่วมหาร ({bSelectedFriends.length} คน)
              </Text>
              <View style={styles.friendGrid}>
                {bFriendRoster.map((name) => {
                  const selected = bSelectedFriends.includes(name);
                  return (
                    <View key={name} style={styles.friendChipWrap}>
                      <Pressable
                        onPress={() => toggleBuilderFriend(name)}
                        style={[
                          styles.friendChip,
                          selected && styles.friendChipActive,
                        ]}
                      >
                        <View
                          style={[
                            styles.avatarCircle,
                            selected && styles.avatarCircleActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.avatarText,
                              selected && styles.avatarTextActive,
                            ]}
                          >
                            {getAvatarInitial(name)}
                          </Text>
                          {selected && (
                            <View style={styles.avatarCheck}>
                              <Check size={9} color="#FFFFFF" strokeWidth={3} />
                            </View>
                          )}
                        </View>
                        <Text
                          style={[
                            styles.friendName,
                            selected && styles.friendNameActive,
                          ]}
                          numberOfLines={1}
                        >
                          {name}
                        </Text>
                      </Pressable>
                      {bFriendRoster.length > 1 && (
                        <Pressable
                          onPress={() => removeBuilderFriend(name)}
                          style={styles.removeFriendBtn}
                        >
                          <X size={10} color="#64748B" />
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
              <View style={styles.addFriendRow}>
                <TextInput
                  value={bCustomFriend}
                  onChangeText={setBCustomFriend}
                  placeholder="+ เพิ่มชื่อเพื่อน..."
                  style={[styles.input, { flex: 1 }]}
                />
                <Pressable
                  onPress={addCustomBuilderFriend}
                  style={styles.addFriendBtn}
                >
                  <Text style={styles.addFriendBtnText}>+ เพิ่ม</Text>
                </Pressable>
              </View>

              <Text style={[styles.label, { marginTop: 10 }]}>
                รับเงินเข้าบัญชี (Payee Bank Channel)
              </Text>
              <View style={styles.channelList}>
                {channels.map((ch) => {
                  const selected = ch.id === bChannelId;
                  return (
                    <Pressable
                      key={ch.id}
                      onPress={() => setBChannelId(ch.id)}
                      style={[
                        styles.channelCard,
                        selected && styles.channelCardActive,
                      ]}
                    >
                      <BankLogoSvg code={ch.bankCode} size={30} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.channelCardTitle} numberOfLines={1}>
                          {ch.label}
                        </Text>
                        <Text style={styles.channelCardSub} numberOfLines={1}>
                          {ch.payeeName}
                        </Text>
                      </View>
                      {selected && (
                        <View style={styles.channelCheck}>
                          <Check size={12} color="#FFFFFF" strokeWidth={3} />
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.label, { marginTop: 10 }]}>
                รายการย่อยในบิล ({bItems.length})
              </Text>
              {bItems.map((it, idx) => (
                <View key={it.id} style={styles.builderItemCard}>
                  <View style={styles.builderItemHeader}>
                    <TextInput
                      value={it.name}
                      onChangeText={(txt) =>
                        setBItems((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, name: txt } : p)),
                        )
                      }
                      placeholder="ชื่อรายการ"
                      style={[styles.input, { flex: 1 }]}
                    />
                    {bItems.length > 1 && (
                      <Pressable
                        onPress={() =>
                          setBItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        style={styles.trashIconBtn}
                      >
                        <Trash2 size={15} color="#DC2626" />
                      </Pressable>
                    )}
                  </View>
                  <View style={styles.builderRow}>
                    {(['FIXED', 'VARIABLE'] as const).map((pm) => (
                      <Pressable
                        key={pm}
                        onPress={() =>
                          setBItems((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, pricingMode: pm } : p,
                            ),
                          )
                        }
                        style={[
                          styles.miniChip,
                          it.pricingMode === pm && styles.miniChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniChipText,
                            it.pricingMode === pm && styles.miniChipTextActive,
                          ]}
                        >
                          {pm === 'FIXED' ? 'Fix คงที่' : 'Variable ตามบิล'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <TextInput
                    value={it.amountBaht}
                    onChangeText={(txt) =>
                      setBItems((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, amountBaht: txt } : p,
                        ),
                      )
                    }
                    keyboardType="decimal-pad"
                    placeholder={
                      it.pricingMode === 'FIXED'
                        ? 'ยอดคงที่ (บาท)'
                        : 'ยอดเดือนก่อนโดยประมาณ (บาท)'
                    }
                    style={styles.input}
                  />

                  <View style={styles.builderRow}>
                    {SPLIT_RATIO_PRESETS.map((preset) => (
                      <Pressable
                        key={preset.id}
                        onPress={() =>
                          setBItems((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, ratioId: preset.id } : p,
                            ),
                          )
                        }
                        style={[
                          styles.miniChip,
                          it.ratioId === preset.id && styles.miniChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniChipText,
                            it.ratioId === preset.id &&
                              styles.miniChipTextActive,
                          ]}
                        >
                          {preset.labelTh}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}

              <Pressable
                onPress={() =>
                  setBItems((prev) => [
                    ...prev,
                    {
                      id: `item-${Date.now()}`,
                      name: 'ค่าน้ำ / ค่าไฟ',
                      pricingMode: 'VARIABLE',
                      amountBaht: '',
                      ratioId: 'EQUAL',
                    },
                  ])
                }
                style={styles.addExtraBtn}
              >
                <Text style={styles.addExtraText}>+ เพิ่มรายการย่อย (Bundle)</Text>
              </Pressable>
            </ScrollView>

            <Pressable onPress={handleSaveBuilder} style={styles.modalPrimaryBtn}>
              <Text style={styles.modalPrimaryText}>บันทึกบิลรายเดือน</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: TINO_COLORS.bg },
  content: { paddingBottom: 32, gap: 14 },
  heroCard: {
    backgroundColor: TINO_COLORS.dark,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 8,
  },
  heroRow: {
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
  heroTitle: { fontSize: 20, fontWeight: '800', color: '#FFFFFF', marginTop: 2 },
  heroSub: { fontSize: 12, color: '#94A3B8' },
  heroAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: TINO_COLORS.greenStart,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  heroAddText: { fontSize: 12, fontWeight: '800', color: TINO_COLORS.dark },
  section: { paddingHorizontal: 16, gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: TINO_COLORS.textPrimary },
  serviceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  serviceTile: {
    width: '23%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: TINO_COLORS.border,
  },
  serviceLabel: { fontSize: 11, fontWeight: '700', color: '#334155' },
  ruleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: TINO_COLORS.border,
    gap: 10,
  },
  ruleHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ruleTitle: { fontSize: 15, fontWeight: '800', color: TINO_COLORS.textPrimary },
  ruleMeta: { fontSize: 12, color: '#64748B', marginTop: 2 },
  itemList: { gap: 6 },
  itemPill: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  itemPillName: { fontSize: 12, fontWeight: '700', color: '#1E293B', flex: 1 },
  itemPillMeta: { fontSize: 11, color: '#64748B' },
  ruleActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  issueBtn: {
    flex: 1,
    backgroundColor: TINO_COLORS.greenEnd,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  issueBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: TINO_COLORS.textPrimary, flex: 1 },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 6, marginBottom: 4 },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  issueItemBox: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 6,
  },
  issueItemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  issueItemName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  issueItemMode: { fontSize: 12, fontWeight: '700', color: TINO_COLORS.greenEnd },
  varInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  ocrSmallBtn: {
    width: 42,
    height: 40,
    borderRadius: 12,
    backgroundColor: TINO_COLORS.dark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lastMonthHint: { fontSize: 11, color: '#64748B' },
  extrasBox: { marginTop: 10, gap: 8 },
  extraRow: { flexDirection: 'row', gap: 8 },
  addExtraBtn: {
    backgroundColor: TINO_COLORS.mint,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  addExtraText: { fontSize: 12, fontWeight: '800', color: TINO_COLORS.greenEnd },
  breakdownBox: {
    marginTop: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  breakdownTitle: { fontSize: 14, fontWeight: '800', color: TINO_COLORS.textPrimary },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between' },
  breakdownName: { fontSize: 13, color: '#334155' },
  breakdownAmt: { fontSize: 13, fontWeight: '800', color: TINO_COLORS.greenEnd },
  builderItemCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 10,
    gap: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  builderRow: { flexDirection: 'row', gap: 6 },
  miniChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
  },
  miniChipActive: { backgroundColor: TINO_COLORS.dark },
  miniChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  miniChipTextActive: { color: '#FFFFFF' },
  modalPrimaryBtn: {
    backgroundColor: TINO_COLORS.greenEnd,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  modalPrimaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  friendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  friendChipWrap: {
    position: 'relative',
    width: '23%',
  },
  friendChip: {
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  friendChipActive: {
    backgroundColor: TINO_COLORS.mint,
    borderColor: TINO_COLORS.greenEnd,
  },
  avatarCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarCircleActive: {
    backgroundColor: TINO_COLORS.dark,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#475569',
  },
  avatarTextActive: {
    color: TINO_COLORS.greenStart,
  },
  avatarCheck: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: TINO_COLORS.greenEnd,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  friendName: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  friendNameActive: {
    color: TINO_COLORS.dark,
    fontWeight: '800',
  },
  removeFriendBtn: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addFriendRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  addFriendBtn: {
    backgroundColor: TINO_COLORS.dark,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  addFriendBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  channelList: {
    gap: 6,
  },
  channelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  channelCardActive: {
    borderColor: TINO_COLORS.greenEnd,
    backgroundColor: TINO_COLORS.mint,
  },
  channelCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: TINO_COLORS.textPrimary,
  },
  channelCardSub: {
    fontSize: 11,
    color: '#64748B',
  },
  channelCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: TINO_COLORS.greenEnd,
    alignItems: 'center',
    justifyContent: 'center',
  },
  builderItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  trashIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
