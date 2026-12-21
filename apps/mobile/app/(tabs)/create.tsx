import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Minus,
  Plus,
  QrCode,
  Receipt,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import {
  BILL_CATEGORIES,
  DEFAULT_FRIEND_ROSTER,
  QUICK_HEADCOUNTS,
  TAX_SC_PRESETS,
  bahtToSatang,
  calculateSplit,
  formatThb,
  maskAccountDisplay,
  type BillCategoryId,
  type BillItemInput,
  type SplitMode,
  type UserProfile,
} from '@harnbill/core';
import { BankLogoSvg, CategoryIconNative } from '@/components/BankLogoSvg';
import { FriendQrModal } from '@/components/FriendQrModal';
import {
  addFriendByCode,
  createBill,
  getCurrentUser,
  getFriends,
  getPaymentChannels,
  ocrReceipt,
  type PaymentChannel,
} from '@/lib/api';
import { useI18n } from '@/lib/i18n';

interface DraftItem {
  id: string;
  name: string;
  priceBaht: string;
  quantity: number;
  /** Display names assigned to this item; undefined means all selectedFriends */
  assigneeNames?: string[];
}

export default function CreateBillScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(
    getCurrentUser(),
  );
  const [qrOpen, setQrOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] =
    useState<BillCategoryId>('food');
  const [title, setTitle] = useState('ค่าอาหาร / ชาบู');
  const [mode, setMode] = useState<SplitMode>('EQUAL');
  const [totalBaht, setTotalBaht] = useState('');
  const [friendRoster, setFriendRoster] = useState<string[]>([
    'ฉัน',
    ...DEFAULT_FRIEND_ROSTER.slice(1),
  ]);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([
    'ฉัน',
    'มินท์',
    'เจมส์',
  ]);
  const [customFriend, setCustomFriend] = useState('');
  const [items, setItems] = useState<DraftItem[]>([]);
  const [discountBaht, setDiscountBaht] = useState('0');
  const [serviceChargePct, setServiceChargePct] = useState(0);
  const [vatPct, setVatPct] = useState(0);

  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const u = getCurrentUser();
      setCurrentUser(u);
      const friends = getFriends();
      const myName = u?.displayName ?? 'ฉัน';
      const syncedRoster = [
        myName,
        ...friends.map((f) => f.displayName),
        ...DEFAULT_FRIEND_ROSTER.slice(1),
      ].filter((v, idx, arr) => arr.indexOf(v) === idx);
      setFriendRoster(syncedRoster);
      setSelectedFriends((prev) =>
        prev.includes(myName) ? prev : [myName, ...prev.slice(0, 2)],
      );

      const list = getPaymentChannels();
      setChannels(list);
      const def = list.find((c) => c.isDefault) ?? list[0];
      if (def) {
        setSelectedChannelId((prev) => prev || def.id);
      }
    }, []),
  );

  const participants = useMemo(() => {
    const safeNames = selectedFriends.length > 0 ? selectedFriends : ['ฉัน'];
    return safeNames.map((name, idx) => ({
      id: `p-${idx + 1}`,
      name,
    }));
  }, [selectedFriends]);

  const resolveItemAssignees = (
    item: DraftItem,
    friendsList: string[],
  ): string[] => {
    if (item.assigneeNames === undefined) return friendsList;
    const filtered = item.assigneeNames.filter((name) =>
      friendsList.includes(name),
    );
    return filtered.length > 0 ? filtered : friendsList;
  };

  const toggleItemAssignee = (itemId: string, friendName: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const valid =
          it.assigneeNames === undefined
            ? []
            : it.assigneeNames.filter((name) =>
                selectedFriends.includes(name),
              );
        if (valid.length === 0) {
          return {
            ...it,
            assigneeNames: [friendName],
          };
        }
        const exists = valid.includes(friendName);
        if (exists && valid.length <= 1) return it;
        const next = exists
          ? valid.filter((n) => n !== friendName)
          : [...valid, friendName];
        return {
          ...it,
          assigneeNames: next,
        };
      }),
    );
  };

  const stepItemQty = (itemId: string, delta: number) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              quantity: Math.max(1, (Math.trunc(it.quantity) || 1) + delta),
            }
          : it,
      ),
    );
  };

  const parsedItems: BillItemInput[] = useMemo(() => {
    const allIds = participants.map((p) => p.id);
    const nameToId = new Map(participants.map((p) => [p.name, p.id]));
    return items
      .filter((it) => it.name.trim() && Number(it.priceBaht) >= 0)
      .map((it) => {
        const assignedNames = resolveItemAssignees(it, selectedFriends);
        const mappedIds = assignedNames
          .map((name) => nameToId.get(name))
          .filter((id): id is string => Boolean(id));
        return {
          id: it.id,
          name: it.name.trim(),
          priceSatang: bahtToSatang(Number(it.priceBaht) || 0),
          quantity: it.quantity,
          assigneeIds: mappedIds.length > 0 ? mappedIds : allIds,
        };
      });
  }, [items, participants, selectedFriends]);

  const splitPreview = useMemo(() => {
    try {
      if (mode === 'ITEMIZED' && parsedItems.length > 0) {
        return calculateSplit({
          mode: 'ITEMIZED',
          participants,
          items: parsedItems,
          discountSatang: bahtToSatang(Number(discountBaht) || 0),
          serviceChargePercent: serviceChargePct,
          vatPercent: vatPct,
        });
      }
      const satang = bahtToSatang(Number(totalBaht) || 0);
      return calculateSplit({
        mode: 'EQUAL',
        participants,
        totalSatang: satang,
      });
    } catch {
      return null;
    }
  }, [
    mode,
    parsedItems,
    participants,
    discountBaht,
    serviceChargePct,
    vatPct,
    totalBaht,
  ]);

  const toggleFriend = (name: string) => {
    setSelectedFriends((prev) => {
      if (prev.includes(name)) {
        return prev.length > 1 ? prev.filter((f) => f !== name) : prev;
      }
      return [...prev, name];
    });
  };

  const applyHeadcount = (count: number) => {
    const base = ['ฉัน', ...DEFAULT_FRIEND_ROSTER.slice(1)];
    const next: string[] = [];
    for (let i = 0; i < count; i++) {
      next.push(base[i] ?? `เพื่อน ${i + 1}`);
    }
    setSelectedFriends(next);
  };

  const addCustomFriend = () => {
    const trimmed = customFriend.trim();
    if (!trimmed) return;
    if (!friendRoster.includes(trimmed)) {
      setFriendRoster((prev) => [...prev, trimmed]);
    }
    if (!selectedFriends.includes(trimmed)) {
      setSelectedFriends((prev) => [...prev, trimmed]);
    }
    setCustomFriend('');
  };

  const removeFriendFromRoster = (name: string) => {
    if (friendRoster.length <= 1) {
      Alert.alert('ต้องมีรายชื่ออย่างน้อย 1 คน');
      return;
    }
    const nextRoster = friendRoster.filter((f) => f !== name);
    setFriendRoster(nextRoster);
    setSelectedFriends((prev) => {
      const next = prev.filter((f) => f !== name);
      return next.length > 0 ? next : [nextRoster[0]!];
    });
  };

  const handleScanReceipt = async (useCamera: boolean) => {
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        Alert.alert('ต้องการสิทธิ์เข้าถึงรูปภาพ/กล้อง', 'กรุณาอนุญาตในการตั้งค่า');
        return;
      }

      const result = useCamera
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.7,
            base64: true,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.7,
            base64: true,
          });

      if (result.canceled || !result.assets[0]) return;

      setOcrLoading(true);
      const asset = result.assets[0];
      const ocr = await ocrReceipt(asset.uri, asset.base64);

      if (ocr.merchantName) {
        setTitle(ocr.merchantName);
      }
      setMode('ITEMIZED');
      setItems(
        ocr.items.map((it, idx) => ({
          id: `ocr-${Date.now()}-${idx}`,
          name: it.name,
          priceBaht: (it.priceSatang / 100).toFixed(2),
          quantity: it.quantity,
        })),
      );
      setDiscountBaht((ocr.discountSatang / 100).toFixed(2));
      setServiceChargePct(ocr.serviceChargePercent);
      setVatPct(ocr.vatPercent);
      setTotalBaht((ocr.totalSatang / 100).toFixed(2));

      Alert.alert(
        ocr.demoMode ? 'AI OCR (Demo Mode)' : 'สแกนใบเสร็จสำเร็จ',
        `พบ ${ocr.items.length} รายการจาก ${ocr.merchantName}`,
      );
    } catch {
      Alert.alert('สแกนไม่สำเร็จ', 'กรุณาลองใหม่อีกครั้งหรือกรอกยอดด้วยตนเอง');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSubmit = async () => {
    const channel =
      channels.find((c) => c.id === selectedChannelId) ?? channels[0];
    if (!channel) {
      Alert.alert('ยังไม่มีช่องทางรับเงิน', 'กรุณาเพิ่ม PromptPay ในหน้าบัญชี');
      return;
    }

    const finalTitle =
      title.trim() ||
      BILL_CATEGORIES.find((c) => c.id === selectedCategory)?.defaultTitleTh ||
      'บิลหารค่าใช้จ่าย';

    const totalSatang =
      mode === 'ITEMIZED' && splitPreview
        ? splitPreview.grandTotalSatang
        : bahtToSatang(Number(totalBaht) || 0);

    if (totalSatang <= 0) {
      Alert.alert('กรุณากรอกยอดเงินมากกว่า 0 บาท');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createBill({
        title: finalTitle,
        mode: mode === 'ITEMIZED' && parsedItems.length > 0 ? 'ITEMIZED' : 'EQUAL',
        promptPayTarget: channel.target,
        payeeName: channel.payeeName,
        bankCode: channel.bankCode,
        participants,
        totalSatang,
        items: mode === 'ITEMIZED' ? parsedItems : undefined,
        discountSatang: bahtToSatang(Number(discountBaht) || 0),
        serviceChargePercent: serviceChargePct,
        vatPercent: vatPct,
      });
      setTotalBaht('');
      setItems([]);
      Alert.alert(
        t('toast.billCreated', { title: created.title }),
        formatThb(created.totalSatang),
        [{ text: 'OK', onPress: () => router.push(`/bill/${created.id}`) }],
      );
    } finally {
      setSubmitting(false);
    }
  };

  const rosterList = friendRoster;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* AI Receipt OCR */}
      <View style={styles.ocrCard}>
        <Text style={styles.sectionTitle}>สแกนใบเสร็จด้วย AI (ไม่ต้องพิมพ์)</Text>
        <Text style={styles.helperText}>
          ถ่ายรูปหรือเลือกรูปใบเสร็จ เพื่อแยกเมนู + SC/VAT ให้อัตโนมัติ
        </Text>
        <View style={styles.ocrButtons}>
          <Pressable
            onPress={() => handleScanReceipt(false)}
            disabled={ocrLoading}
            style={[styles.ocrBtn, styles.ocrBtnPrimary]}
          >
            {ocrLoading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={styles.btnIconRow}>
                <ImageIcon size={16} color="#FFFFFF" />
                <Text style={styles.ocrBtnText}>เลือกรูปบิล</Text>
              </View>
            )}
          </Pressable>
          <Pressable
            onPress={() => handleScanReceipt(true)}
            disabled={ocrLoading}
            style={[styles.ocrBtn, styles.ocrBtnSecondary]}
          >
            <View style={styles.btnIconRow}>
              <Camera size={16} color="#0F766E" />
              <Text style={styles.ocrBtnSecondaryText}>ถ่ายรูป</Text>
            </View>
          </Pressable>
        </View>
      </View>

      {/* Category Icon Tiles */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>1. แตะหมวดหมู่ (เติมชื่ออัตโนมัติ)</Text>
        <View style={styles.catGrid}>
          {BILL_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  setSelectedCategory(cat.id);
                  setTitle(cat.defaultTitleTh);
                }}
                style={[styles.catTile, active && styles.catTileActive]}
              >
                <View
                  style={[
                    styles.catIconBox,
                    active && { backgroundColor: cat.accentColor },
                  ]}
                >
                  <CategoryIconNative
                    categoryId={cat.id}
                    size={18}
                    color={active ? '#FFFFFF' : '#475569'}
                  />
                </View>
                <Text style={styles.catLabel} numberOfLines={1}>
                  {cat.labelTh}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.fieldGroup}>
          <Text style={styles.inputLabel}>ชื่อบิล / รายการ</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="ชื่อบิล (แก้ได้ถ้าต้องการ)"
            style={styles.inputSmall}
          />
        </View>
      </View>

      {/* Mode + Amount */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>2. วิธีหาร & ยอดเงิน</Text>
        <View style={styles.modeRow}>
          <Pressable
            onPress={() => setMode('EQUAL')}
            style={[styles.modeChip, mode === 'EQUAL' && styles.modeChipActive]}
          >
            <Users size={16} color={mode === 'EQUAL' ? '#FFFFFF' : '#475569'} />
            <Text
              style={[
                styles.modeChipText,
                mode === 'EQUAL' && styles.modeChipTextActive,
              ]}
            >
              หารเท่ากัน
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMode('ITEMIZED');
              if (items.length === 0) {
                setItems([
                  {
                    id: 'item-1',
                    name: 'เมนูอาหารกลาง',
                    priceBaht: '100',
                    quantity: 1,
                  },
                ]);
              }
            }}
            style={[
              styles.modeChip,
              mode === 'ITEMIZED' && styles.modeChipActive,
            ]}
          >
            <Receipt
              size={16}
              color={mode === 'ITEMIZED' ? '#FFFFFF' : '#475569'}
            />
            <Text
              style={[
                styles.modeChipText,
                mode === 'ITEMIZED' && styles.modeChipTextActive,
              ]}
            >
              หารตามจาน
            </Text>
          </Pressable>
        </View>

        {mode === 'EQUAL' ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>ยอดรวมทั้งหมด (บาท)</Text>
            <View style={styles.amountWrap}>
              <Text style={styles.bahtPrefix}>฿</Text>
              <TextInput
                value={totalBaht}
                onChangeText={setTotalBaht}
                keyboardType="decimal-pad"
                placeholder="0.00"
                style={styles.amountInput}
              />
            </View>
          </View>
        ) : (
          <View style={styles.itemsBox}>
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>ค่าบริการ / ภาษี (SC / VAT)</Text>
              <View style={styles.taxChipRow}>
                {TAX_SC_PRESETS.map((preset) => {
                  const active =
                    serviceChargePct === preset.sc && vatPct === preset.vat;
                  return (
                    <Pressable
                      key={preset.id}
                      onPress={() => {
                        setServiceChargePct(preset.sc);
                        setVatPct(preset.vat);
                      }}
                      style={[styles.taxChip, active && styles.taxChipActive]}
                    >
                      <Text
                        style={[
                          styles.taxChipText,
                          active && styles.taxChipTextActive,
                        ]}
                      >
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {items.map((it, idx) => {
              const qty = Math.max(1, Math.trunc(it.quantity) || 1);
              const lineSatang = bahtToSatang(Number(it.priceBaht) || 0) * qty;
              const validAssigned =
                it.assigneeNames === undefined
                  ? []
                  : it.assigneeNames.filter((name) =>
                      selectedFriends.includes(name),
                    );
              const allAssigned =
                it.assigneeNames === undefined || validAssigned.length === 0;

              return (
                <View key={it.id} style={styles.itemCard}>
                  <View style={styles.itemCardHeader}>
                    <Text style={styles.itemCardTitle}>เมนูที่ {idx + 1}</Text>
                    <View style={styles.itemCardHeaderRight}>
                      <Text style={styles.itemLineTotal}>
                        {formatThb(lineSatang)}
                      </Text>
                      {items.length > 1 && (
                        <Pressable
                          onPress={() =>
                            setItems((prev) =>
                              prev.filter((x) => x.id !== it.id),
                            )
                          }
                          hitSlop={8}
                          style={styles.deleteItemBtn}
                        >
                          <Trash2 size={14} color="#EF4444" />
                        </Pressable>
                      )}
                    </View>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.inputLabel}>ชื่อเมนู / รายการอาหาร</Text>
                    <TextInput
                      value={it.name}
                      onChangeText={(text) =>
                        setItems((prev) =>
                          prev.map((x) =>
                            x.id === it.id ? { ...x, name: text } : x,
                          ),
                        )
                      }
                      placeholder="เช่น หมูสามชั้นสไลซ์"
                      style={styles.inputSmall}
                    />
                  </View>

                  <View style={styles.itemMetricsRow}>
                    <View style={[styles.fieldGroup, { flex: 1 }]}>
                      <Text style={styles.inputLabel}>ราคาต่อหน่วย (฿)</Text>
                      <TextInput
                        value={it.priceBaht}
                        onChangeText={(text) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === it.id ? { ...x, priceBaht: text } : x,
                            ),
                          )
                        }
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        style={styles.inputSmall}
                      />
                    </View>

                    <View style={styles.fieldGroup}>
                      <Text style={styles.inputLabel}>จำนวน</Text>
                      <View style={styles.stepperWrap}>
                        <Pressable
                          onPress={() => stepItemQty(it.id, -1)}
                          style={[
                            styles.stepperBtn,
                            qty <= 1 && styles.stepperBtnDisabled,
                          ]}
                          disabled={qty <= 1}
                        >
                          <Minus
                            size={14}
                            color={qty <= 1 ? '#CBD5E1' : '#0F172A'}
                          />
                        </Pressable>
                        <Text style={styles.stepperValue}>{qty}</Text>
                        <Pressable
                          onPress={() => stepItemQty(it.id, 1)}
                          style={styles.stepperBtn}
                        >
                          <Plus size={14} color="#0F172A" />
                        </Pressable>
                      </View>
                    </View>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.inputLabel}>
                      ผู้ร่วมหารเมนูนี้ (เลือกได้หลายคน)
                    </Text>
                    <View style={styles.assigneeWrap}>
                      <Pressable
                        onPress={() =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === it.id
                                ? { ...x, assigneeNames: undefined }
                                : x,
                            ),
                          )
                        }
                        style={[
                          styles.assigneeChip,
                          allAssigned && styles.assigneeChipActive,
                        ]}
                      >
                        {allAssigned && (
                          <Check size={11} color="#0F766E" strokeWidth={3} />
                        )}
                        <Text
                          style={[
                            styles.assigneeChipText,
                            allAssigned && styles.assigneeChipTextActive,
                          ]}
                        >
                          ทุกคน
                        </Text>
                      </Pressable>
                      {selectedFriends.map((friendName) => {
                        const isSelected =
                          !allAssigned && validAssigned.includes(friendName);
                        return (
                          <Pressable
                            key={friendName}
                            onPress={() =>
                              toggleItemAssignee(it.id, friendName)
                            }
                            style={[
                              styles.assigneeChip,
                              isSelected && styles.assigneeChipActive,
                            ]}
                          >
                            {isSelected && (
                              <Check
                                size={11}
                                color="#0F766E"
                                strokeWidth={3}
                              />
                            )}
                            <Text
                              style={[
                                styles.assigneeChipText,
                                isSelected && styles.assigneeChipTextActive,
                              ]}
                            >
                              {friendName}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>
              );
            })}
            <Pressable
              onPress={() =>
                setItems((prev) => [
                  ...prev,
                  {
                    id: `item-${Date.now()}`,
                    name: `รายการที่ ${prev.length + 1}`,
                    priceBaht: '100.00',
                    quantity: 1,
                  },
                ])
              }
              style={styles.addItemBtn}
            >
              <Plus size={14} color="#0F766E" />
              <Text style={styles.addItemText}>เพิ่มรายการ</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Zero-Comma Friend Picker */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionTitle}>
            3. แตะเลือกคนหาร ({selectedFriends.length})
          </Text>
          <View style={styles.headcountRow}>
            {QUICK_HEADCOUNTS.map((n) => (
              <Pressable
                key={n}
                onPress={() => applyHeadcount(n)}
                style={[
                  styles.countChip,
                  selectedFriends.length === n && styles.countChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.countChipText,
                    selectedFriends.length === n && styles.countChipTextActive,
                  ]}
                >
                  {n}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.friendsWrap}>
          {rosterList.map((name) => {
            const active = selectedFriends.includes(name);
            return (
              <View
                key={name}
                style={[styles.friendChip, active && styles.friendChipActive]}
              >
                <Pressable
                  onPress={() => toggleFriend(name)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                >
                  {active && <Check size={12} color="#0F766E" strokeWidth={3} />}
                  <Text
                    style={[
                      styles.friendChipText,
                      active && styles.friendChipTextActive,
                    ]}
                  >
                    {name}
                  </Text>
                </Pressable>
                {rosterList.length > 1 && (
                  <Pressable
                    onPress={() => removeFriendFromRoster(name)}
                    hitSlop={6}
                    style={{ marginLeft: 4 }}
                  >
                    <X size={12} color="#94A3B8" />
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>

        <View style={styles.addFriendRow}>
          <TextInput
            value={customFriend}
            onChangeText={setCustomFriend}
            placeholder={t('create.addFriendPlaceholder')}
            style={[styles.inputSmall, { flex: 1 }]}
          />
          <Pressable onPress={addCustomFriend} style={styles.smallAddBtn}>
            <Text style={styles.smallAddBtnText}>เพิ่ม</Text>
          </Pressable>
          <Pressable
            onPress={() => setQrOpen(true)}
            style={[styles.smallAddBtn, { backgroundColor: '#141615' }]}
          >
            <QrCode size={14} color="#6CE052" />
          </Pressable>
        </View>

        {currentUser && (
          <FriendQrModal
            visible={qrOpen}
            currentUser={currentUser}
            onAddFriend={(code) => {
              const added = addFriendByCode(code);
              if (added) {
                setFriendRoster((prev) =>
                  prev.includes(added.displayName)
                    ? prev
                    : [...prev, added.displayName],
                );
                setSelectedFriends((prev) =>
                  prev.includes(added.displayName)
                    ? prev
                    : [...prev, added.displayName],
                );
              }
              return added;
            }}
            onClose={() => setQrOpen(false)}
          />
        )}
      </View>

      {/* Payee Payment Channel */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>4. เข้าบัญชีรับเงิน</Text>
        {channels.map((ch) => {
          const selected = ch.id === selectedChannelId;
          return (
            <Pressable
              key={ch.id}
              onPress={() => setSelectedChannelId(ch.id)}
              style={[styles.channelRow, selected && styles.channelRowActive]}
            >
              <View style={styles.channelLeft}>
                <BankLogoSvg code={ch.bankCode} size={34} />
                <View>
                  <Text style={styles.channelLabel}>{ch.label}</Text>
                  <Text style={styles.channelSub}>
                    {ch.payeeName} • {maskAccountDisplay(ch.target)}
                  </Text>
                </View>
              </View>
              {selected && <Check size={18} color="#0F766E" strokeWidth={3} />}
            </Pressable>
          );
        })}
      </View>

      {/* Split Preview */}
      {splitPreview && splitPreview.grandTotalSatang > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            สรุปยอดหาร: {formatThb(splitPreview.grandTotalSatang)}
          </Text>
          {splitPreview.shares.map((s) => (
            <View key={s.participantId} style={styles.previewRow}>
              <Text style={styles.previewName}>{s.name}</Text>
              <Text style={styles.previewAmount}>{formatThb(s.totalSatang)}</Text>
            </View>
          ))}
        </View>
      )}

      <Pressable
        onPress={handleSubmit}
        disabled={submitting}
        style={styles.submitBtn}
      >
        <View style={styles.btnIconRow}>
          <QrCode size={18} color="#FFFFFF" />
          <Text style={styles.submitBtnText}>
            {submitting ? 'กำลังสร้างบิล...' : 'สร้างบิลและเปิด QR พร้อมเพย์'}
          </Text>
        </View>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  ocrCard: {
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  helperText: { fontSize: 12, color: '#065F46', marginTop: 4, marginBottom: 10 },
  ocrButtons: { flexDirection: 'row', gap: 10 },
  ocrBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  btnIconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ocrBtnPrimary: { backgroundColor: '#0F766E' },
  ocrBtnSecondary: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#0F766E',
  },
  ocrBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  ocrBtnSecondaryText: { color: '#0F766E', fontWeight: '700', fontSize: 13 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catTile: {
    width: '23%',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    gap: 4,
  },
  catTileActive: { borderColor: '#0F766E', backgroundColor: '#F0FDFA' },
  catIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: { fontSize: 10, fontWeight: '700', color: '#334155' },
  fieldGroup: { gap: 4 },
  inputLabel: { fontSize: 11, fontWeight: '700', color: '#475569' },
  inputSmall: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
  },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeChip: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipActive: { backgroundColor: '#0F766E' },
  modeChipText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  modeChipTextActive: { color: '#FFFFFF' },
  amountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingHorizontal: 14,
  },
  bahtPrefix: { fontSize: 22, fontWeight: '800', color: '#94A3B8', marginRight: 6 },
  amountInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
  },
  itemsBox: { gap: 10 },
  taxChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  taxChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  taxChipActive: { backgroundColor: '#0F172A' },
  taxChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  taxChipTextActive: { color: '#FFFFFF' },
  itemCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  itemCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemCardTitle: { fontSize: 12, fontWeight: '800', color: '#0F172A' },
  itemCardHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemLineTotal: { fontSize: 13, fontWeight: '800', color: '#0F766E' },
  deleteItemBtn: { padding: 4 },
  itemMetricsRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    height: 36,
    paddingHorizontal: 4,
  },
  stepperBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  stepperBtnDisabled: { backgroundColor: '#F8FAFC' },
  stepperValue: {
    minWidth: 28,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  assigneeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  assigneeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  assigneeChipActive: { borderColor: '#0F766E', backgroundColor: '#F0FDFA' },
  assigneeChipText: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  assigneeChipTextActive: { color: '#0F766E', fontWeight: '700' },
  addItemBtn: {
    flexDirection: 'row',
    gap: 4,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
  },
  addItemText: { fontSize: 12, fontWeight: '700', color: '#0F766E' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headcountRow: { flexDirection: 'row', gap: 4 },
  countChip: {
    width: 26,
    height: 24,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countChipActive: { backgroundColor: '#0F766E' },
  countChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  countChipTextActive: { color: '#FFFFFF' },
  friendsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  friendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  friendChipActive: { borderColor: '#0F766E', backgroundColor: '#F0FDFA' },
  friendChipText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  friendChipTextActive: { color: '#0F766E', fontWeight: '700' },
  addFriendRow: { flexDirection: 'row', gap: 8 },
  smallAddBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    borderRadius: 12,
    justifyContent: 'center',
  },
  smallAddBtnText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  channelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  channelLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  channelRowActive: {
    borderColor: '#0F766E',
    backgroundColor: '#F0FDFA',
  },
  channelLabel: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  channelSub: { fontSize: 11, color: '#64748B', marginTop: 2 },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  previewName: { fontSize: 13, color: '#334155' },
  previewAmount: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  submitBtn: {
    backgroundColor: '#0F766E',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
