import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  normalizeLocale,
  t as translate,
  type AppLocale,
  type TranslationKey,
} from '@harnbill/core';
import { TINO_COLORS } from '@/theme/tino';

interface I18nContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  t: (
    key: TranslationKey | (string & {}),
    params?: Record<string, string | number>,
  ) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'th',
  setLocale: () => {},
  t: (key, params) => translate('th', key, params),
});

export function I18nProvider({
  initialLocale = 'th',
  onLocaleChange,
  children,
}: {
  initialLocale?: AppLocale;
  onLocaleChange?: (locale: AppLocale) => void;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<AppLocale>(
    normalizeLocale(initialLocale),
  );

  const setLocale = useCallback(
    (next: AppLocale) => {
      const normalized = normalizeLocale(next);
      setLocaleState(normalized);
      onLocaleChange?.(normalized);
    },
    [onLocaleChange],
  );

  const t = useCallback(
    (
      key: TranslationKey | (string & {}),
      params?: Record<string, string | number>,
    ) => translate(locale, key, params),
    [locale],
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export function LocalePill({ dark = false }: { dark?: boolean }) {
  const { locale, setLocale } = useI18n();
  return (
    <View style={[styles.pill, dark && styles.pillDark]}>
      {(['th', 'en'] as const).map((code) => {
        const active = locale === code;
        return (
          <Pressable
            key={code}
            onPress={() => setLocale(code)}
            style={[
              styles.segment,
              active && (dark ? styles.segmentActiveDark : styles.segmentActive),
            ]}
          >
            <Text
              style={[
                styles.label,
                dark && styles.labelDark,
                active &&
                  (dark ? styles.labelActiveDark : styles.labelActive),
              ]}
            >
              {code.toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 999,
    padding: 2,
    alignSelf: 'flex-start',
  },
  pillDark: {
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  segment: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  segmentActive: {
    backgroundColor: TINO_COLORS.dark,
  },
  segmentActiveDark: {
    backgroundColor: TINO_COLORS.greenStart,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
  },
  labelDark: {
    color: '#CBD5E1',
  },
  labelActive: {
    color: '#FFFFFF',
  },
  labelActiveDark: {
    color: TINO_COLORS.dark,
  },
});
