import type { ComponentProps } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, Plus, Repeat, User } from 'lucide-react-native';
import { useI18n } from '@/lib/i18n';
import { TINO_COLORS } from '@/theme/tino';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function TinoTabBar({ state }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useI18n();

  const labelForRoute = (routeName: string) => {
    switch (routeName) {
      case 'index':
        return t('nav.home');
      case 'create':
        return t('nav.create');
      case 'recurring':
        return t('nav.recurring');
      default:
        return t('nav.profile');
    }
  };

  return (
    <View
      style={[
        styles.tabBarOuter,
        { paddingBottom: Math.max(insets.bottom, 10) },
      ]}
    >
      <View style={styles.tabBar}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const label = labelForRoute(route.name);

          const onPress = () => {
            if (!isFocused) {
              const target =
                route.name === 'index' ? '/(tabs)' : `/(tabs)/${route.name}`;
              router.replace(target as '/(tabs)');
            }
          };

          const iconColor = isFocused ? TINO_COLORS.greenStart : '#64748B';
          const renderIcon = () => {
            switch (route.name) {
              case 'index':
                return <Home size={20} color={iconColor} strokeWidth={2.2} />;
              case 'create':
                return <Plus size={20} color={iconColor} strokeWidth={2.4} />;
              case 'recurring':
                return <Repeat size={20} color={iconColor} strokeWidth={2.2} />;
              default:
                return <User size={20} color={iconColor} strokeWidth={2.2} />;
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              style={styles.tabItem}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
            >
              <View
                style={[
                  styles.iconCapsule,
                  isFocused && styles.iconCapsuleActive,
                ]}
              >
                {renderIcon()}
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  isFocused && styles.tabLabelActive,
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TinoTabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: TINO_COLORS.dark },
        headerTitleStyle: { fontWeight: '800', color: '#FFFFFF' },
        headerShadowVisible: false,
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="create" />
      <Tabs.Screen name="recurring" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarOuter: {
    backgroundColor: TINO_COLORS.bg,
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconCapsule: {
    width: 46,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCapsuleActive: {
    backgroundColor: TINO_COLORS.capsule,
    transform: [{ translateY: -6 }],
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 5,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },
  tabLabelActive: {
    color: TINO_COLORS.textPrimary,
    fontWeight: '800',
  },
});
