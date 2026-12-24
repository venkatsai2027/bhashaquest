import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from './HomeScreen';
import { PracticeScreen } from './PracticeScreen';
import { QuestsScreen } from './QuestsScreen';
import { LeaderboardScreen } from './LeaderboardScreen';
import { ProfileScreen } from './ProfileScreen';
import { useTheme } from '../context/ThemeContext';

type TabKey = 'home' | 'practice' | 'quests' | 'leaderboard' | 'profile';

const TABS: Array<{ key: TabKey; icon: string; label: string }> = [
  { key: 'home', icon: '🗺️', label: 'Route' },
  { key: 'practice', icon: '⚡', label: 'Practice' },
  { key: 'quests', icon: '🎯', label: 'Quests' },
  { key: 'leaderboard', icon: '👑', label: 'Ranks' },
  { key: 'profile', icon: '🥷', label: 'Profile' },
];

export const MainTabsScreen: React.FC = () => {
  const { palette, isDark } = useTheme();
  const [activeTab, setActiveTab] = useState<TabKey>('home');

  const renderTab = () => {
    switch (activeTab) {
      case 'home':
        return <HomeScreen />;
      case 'practice':
        return <PracticeScreen />;
      case 'quests':
        return <QuestsScreen />;
      case 'leaderboard':
        return <LeaderboardScreen />;
      case 'profile':
        return <ProfileScreen />;
    }
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: palette.surface }]}
      edges={['top', 'bottom']}
    >
      <View style={[styles.body, { backgroundColor: palette.background }]}>{renderTab()}</View>

      <View style={[styles.tabBarWrap, { backgroundColor: palette.background }]}>
        <View
          style={[
            styles.tabBar,
            {
              backgroundColor: palette.surfaceElevated,
              borderColor: palette.border,
              shadowColor: palette.shadow,
            },
          ]}
        >
          {TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <Pressable
                key={t.key}
                style={[
                  styles.tabItem,
                  active && {
                    backgroundColor: isDark ? 'rgba(56,189,248,0.16)' : '#E0F2FE',
                    borderColor: isDark ? 'rgba(56,189,248,0.45)' : '#7DD3FC',
                  },
                ]}
                onPress={() => setActiveTab(t.key)}
              >
                <Text style={[styles.tabIcon, active && styles.tabIconActive]}>{t.icon}</Text>
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? palette.blue : palette.textSecondary },
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1 },
  tabBarWrap: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 10,
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: 24,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 6,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 10,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabIcon: { fontSize: 19, opacity: 0.72 },
  tabIconActive: { opacity: 1, transform: [{ scale: 1.08 }] },
  tabLabel: { fontSize: 10, fontWeight: '800', marginTop: 2, letterSpacing: 0.2 },
});
