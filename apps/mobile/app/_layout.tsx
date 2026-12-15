import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getCurrentUser, updateProfile } from '@/lib/api';
import { I18nProvider } from '@/lib/i18n';
import { TINO_COLORS } from '@/theme/tino';

export default function RootLayout() {
  const initialUser = getCurrentUser();

  return (
    <SafeAreaProvider>
      <I18nProvider
        initialLocale={initialUser?.preferredLocale ?? 'th'}
        onLocaleChange={(next) => {
          updateProfile({ preferredLocale: next });
        }}
      >
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: TINO_COLORS.dark },
            headerTintColor: '#FFFFFF',
            headerTitleStyle: { fontWeight: '800' },
            contentStyle: { backgroundColor: TINO_COLORS.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen
            name="bill/[id]"
            options={{
              title: 'HarnBill',
              headerBackTitle: 'Back',
            }}
          />
        </Stack>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
