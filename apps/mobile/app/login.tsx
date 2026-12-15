import { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  listDemoUsers,
  loginWithEmail,
  oauthLogin,
  registerWithEmail,
  switchDemoUser,
  updateProfile,
} from '@/lib/api';
import { LocalePill, useI18n } from '@/lib/i18n';
import { PinLockModal } from '@/components/PinLockModal';
import { TINO_COLORS } from '@/theme/tino';

function getAvatarInitial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { locale, t } = useI18n();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('nut@harnbill.app');
  const [password, setPassword] = useState('123456');

  const [pinSetupUserId, setPinSetupUserId] = useState<string | null>(null);
  const demoUsers = listDemoUsers();

  const finishLogin = (userId: string, needsPin: boolean) => {
    if (needsPin) {
      setPinSetupUserId(userId);
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleSocial = (provider: 'google' | 'line' | 'facebook') => {
    const res = oauthLogin(provider);
    finishLogin(res.user.id, res.needsPinSetup);
  };

  const handleEmailSubmit = () => {
    if (tab === 'login') {
      const res = loginWithEmail(email, password);
      if (res.error || !res.user) {
        Alert.alert(t('auth.login'), res.error ?? 'Error');
        return;
      }
      finishLogin(res.user.id, Boolean(res.needsPinSetup));
    } else {
      const res = registerWithEmail({
        displayName,
        email,
        password,
        preferredLocale: locale,
      });
      if (res.error || !res.user) {
        Alert.alert(t('auth.register'), res.error ?? 'Error');
        return;
      }
      finishLogin(res.user.id, true);
    }
  };

  const handleDemoUser = (userId: string) => {
    const u = switchDemoUser(userId);
    if (u) {
      router.replace('/(tabs)');
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Tino Dark Hero */}
      <View
        style={[
          styles.hero,
          { paddingTop: Math.max(insets.top, 18) + 10 },
        ]}
      >
        <View style={styles.heroTop}>
          <View>
            <Text style={styles.brand}>HARNBILL • หารบิล</Text>
            <Text style={styles.tagline}>{t('auth.tagline')}</Text>
          </View>
          <LocalePill dark />
        </View>
        <Text style={styles.heroDesc}>{t('auth.heroDesc')}</Text>
      </View>

      {/* Social OAuth Card */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('auth.socialTitle')}</Text>

        <Pressable
          onPress={() => handleSocial('google')}
          style={[styles.socialBtn, styles.googleBtn]}
        >
          <View style={[styles.socialBadge, { backgroundColor: '#EA4335' }]}>
            <Text style={styles.socialBadgeText}>G</Text>
          </View>
          <Text style={[styles.socialText, { color: TINO_COLORS.dark }]}>
            {t('auth.google')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleSocial('line')}
          style={[styles.socialBtn, { backgroundColor: '#06C755' }]}
        >
          <View
            style={[
              styles.socialBadge,
              { backgroundColor: 'rgba(255,255,255,0.22)' },
            ]}
          >
            <Text style={styles.socialBadgeText}>L</Text>
          </View>
          <Text style={styles.socialText}>{t('auth.line')}</Text>
        </Pressable>

        <Pressable
          onPress={() => handleSocial('facebook')}
          style={[styles.socialBtn, { backgroundColor: '#1877F2' }]}
        >
          <View
            style={[
              styles.socialBadge,
              { backgroundColor: 'rgba(255,255,255,0.22)' },
            ]}
          >
            <Text style={styles.socialBadgeText}>f</Text>
          </View>
          <Text style={styles.socialText}>{t('auth.facebook')}</Text>
        </Pressable>
      </View>

      {/* Email Login / Register */}
      <View style={styles.card}>
        <Text style={styles.orLabel}>{t('auth.orEmail')}</Text>
        <View style={styles.modeToggle}>
          {(['login', 'register'] as const).map((m) => {
            const active = tab === m;
            return (
              <Pressable
                key={m}
                onPress={() => setTab(m)}
                style={[styles.modeBtn, active && styles.modeBtnActive]}
              >
                <Text
                  style={[styles.modeText, active && styles.modeTextActive]}
                >
                  {m === 'login' ? t('auth.login') : t('auth.register')}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'register' && (
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder={t('auth.displayName')}
            style={styles.input}
          />
        )}
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder={t('auth.email')}
          autoCapitalize="none"
          keyboardType="email-address"
          style={styles.input}
        />
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder={t('auth.password')}
          secureTextEntry
          style={styles.input}
        />

        <Pressable onPress={handleEmailSubmit} style={styles.submitBtn}>
          <Text style={styles.submitText}>
            {tab === 'login' ? t('auth.submitLogin') : t('auth.submitRegister')}
          </Text>
        </Pressable>
      </View>

      {/* 1-Tap Demo Switcher */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{t('auth.demoSwitchTitle')}</Text>
        <Text style={styles.hint}>{t('auth.demoSwitchHint')}</Text>
        <View style={styles.demoRow}>
          {demoUsers.map((u) => (
            <Pressable
              key={u.id}
              onPress={() => handleDemoUser(u.id)}
              style={styles.demoChip}
            >
              <View
                style={[
                  styles.demoAvatar,
                  { backgroundColor: u.avatarColor },
                ]}
              >
                <Text style={styles.demoAvatarText}>
                  {getAvatarInitial(u.displayName)}
                </Text>
              </View>
              <Text style={styles.demoName} numberOfLines={1}>
                {u.displayName}
              </Text>
              <Text style={styles.demoProvider}>
                {u.authProvider.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* First-login PIN Setup Prompt */}
      <PinLockModal
        visible={Boolean(pinSetupUserId)}
        mode="setup"
        userId={pinSetupUserId ?? 'user-nut'}
        allowSkip
        onSuccess={() => {
          updateProfile({ pinEnabled: true });
          setPinSetupUserId(null);
          router.replace('/(tabs)');
        }}
        onClose={() => {
          setPinSetupUserId(null);
          router.replace('/(tabs)');
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: TINO_COLORS.bg },
  content: { paddingBottom: 36, gap: 14 },
  hero: {
    backgroundColor: TINO_COLORS.dark,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    paddingHorizontal: 20,
    paddingBottom: 22,
    gap: 10,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  brand: {
    fontSize: 12,
    fontWeight: '900',
    color: TINO_COLORS.greenStart,
    letterSpacing: 1.2,
  },
  tagline: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 4,
  },
  heroDesc: {
    fontSize: 12,
    color: '#94A3B8',
    lineHeight: 18,
  },
  card: {
    marginHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: TINO_COLORS.border,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: TINO_COLORS.textPrimary,
  },
  hint: {
    fontSize: 12,
    color: '#64748B',
  },
  socialBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  googleBtn: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  socialBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialBadgeText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13,
  },
  socialText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  orLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    textAlign: 'center',
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: TINO_COLORS.dark,
  },
  modeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  modeTextActive: {
    color: '#FFFFFF',
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: TINO_COLORS.textPrimary,
  },
  submitBtn: {
    backgroundColor: TINO_COLORS.greenEnd,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  demoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  demoChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  demoAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoAvatarText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  demoName: {
    fontSize: 13,
    fontWeight: '800',
    color: TINO_COLORS.textPrimary,
  },
  demoProvider: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
});
