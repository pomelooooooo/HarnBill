import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { THAI_BANKS, type ThaiBankCode } from '@harnbill/core';
import { BankLogoSvg } from '@/components/BankLogoSvg';

interface BankPickerGridProps {
  value: ThaiBankCode;
  onChange: (code: ThaiBankCode) => void;
  logoSize?: number;
}

export function BankPickerGrid({
  value,
  onChange,
  logoSize = 36,
}: BankPickerGridProps) {
  return (
    <View style={styles.grid}>
      {THAI_BANKS.map((bank) => {
        const selected = bank.code === value;
        return (
          <Pressable
            key={bank.code}
            onPress={() => onChange(bank.code)}
            style={[
              styles.tile,
              selected && {
                borderColor: bank.brandColor,
                borderWidth: 2,
                backgroundColor: '#F8FAFC',
              },
            ]}
          >
            {selected && (
              <View
                style={[styles.checkBadge, { backgroundColor: bank.brandColor }]}
              >
                <Check size={10} color={bank.textOnBrand} strokeWidth={3} />
              </View>
            )}
            <BankLogoSvg code={bank.code} size={logoSize} />
            <Text style={styles.label} numberOfLines={1}>
              {bank.shortLabel}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    width: '31%',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    gap: 5,
    position: 'relative',
  },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
});
