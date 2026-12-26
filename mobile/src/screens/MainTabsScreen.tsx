import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { HomeScreen } from './HomeScreen';
import { PracticeScreen } from './PracticeScreen';
import { QuestsScreen } from './QuestsScreen';
import { LeaderboardScreen } from './LeaderboardScreen';
import { ProfileScreen } from './ProfileScreen';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationsContext';

type TabKey = 'home' | 'practice' | 'quests' | 'leaderboard' | 'profile';

const TABS: Array<{ key: TabKey; icon: string; label: string }> = [
  { key: 'home', icon: '🗺️', label: 'Route' },
  { key: 'practice', icon: '⚡', label: 'Practice' },
  { key: 'quests', icon: '🎯', label: 'Quests' },
  { key: 'leaderboard', icon: '👑', label: 'Ranks' },
  { key: 'profile', icon: '🥷', label: 'Profile' },
];

function formatBadge(count: number): string {
  if (count > 9) return '9+';
  return String(count);
}

export const MainTabsScreen: React.FC = () => {
  const { palette, isDark, toggleTheme } = useTheme();
  const navigation = useNavigation<any>();
  const { unreadNotifications, unreadMessages, pendingFriendRequests, liveSpacesCount } = useNotifications();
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
      {/* Persistent Instagram / Facebook style top action bar */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: palette.surface, borderBottomColor: palette.border },
        ]}
      >
        <Text style={[styles.brandTitle, { color: palette.primary }]}>🔥 BhashaQuest</Text>

        <View style={styles.topActions}>
          {/* BhashaQuest Plus & Daily Voice Minutes */}
          <Pressable
            style={[
              styles.iconBtn,
              { backgroundColor: 'rgba(245,158,11,0.16)', borderColor: '#F59E0B' },
            ]}
            onPress={() => navigation.navigate('PlusUpgrade')}
            accessibilityLabel="BhashaQuest Plus"
          >
            <Text style={styles.iconEmoji}>👑</Text>
          </Pressable>

          {/* Language Groups & Live Audio Spaces Icon */}
          <Pressable
            style={[
              styles.iconBtn,
              {
                backgroundColor: liveSpacesCount > 0 ? palette.successBg : palette.surfaceElevated,
                borderColor: liveSpacesCount > 0 ? palette.primary : palette.border,
              },
            ]}
            onPress={() => navigation.navigate('GroupsSpaces')}
            accessibilityLabel="Groups and Live Spaces"
          >
            <Text style={styles.iconEmoji}>🎙️</Text>
            {liveSpacesCount > 0 ? (
              <View style={[styles.badge, { backgroundColor: palette.primary }]}>
                <Text style={styles.badgeText}>{formatBadge(liveSpacesCount)}</Text>
              </View>
            ) : null}
          </Pressable>

          {/* Facebook-style Notifications Bell with Red Unread Badge */}
          <Pressable
            style={[
              styles.iconBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            onPress={() => navigation.navigate('Notifications')}
            accessibilityLabel="Notifications"
          >
            <Text style={styles.iconEmoji}>🔔</Text>
            {unreadNotifications > 0 ? (
              <View style={[styles.badge, { backgroundColor: palette.danger }]}>
                <Text style={styles.badgeText}>{formatBadge(unreadNotifications)}</Text>
              </View>
            ) : null}
          </Pressable>

          {/* Instagram-style Dedicated Chat / DM Icon with Red Unread Badge */}
          <Pressable
            style={[
              styles.iconBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            onPress={() => navigation.navigate('Chats')}
            accessibilityLabel="Chats"
          >
            <Text style={styles.iconEmoji}>💬</Text>
            {unreadMessages > 0 ? (
              <View style={[styles.badge, { backgroundColor: palette.danger }]}>
                <Text style={styles.badgeText}>{formatBadge(unreadMessages)}</Text>
              </View>
            ) : null}
          </Pressable>

          {/* Friends & Requests Icon with Pending Badge */}
          <Pressable
            style={[
              styles.iconBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            onPress={() => navigation.navigate('Friends')}
            accessibilityLabel="Friends"
          >
            <Text style={styles.iconEmoji}>👥</Text>
            {pendingFriendRequests > 0 ? (
              <View style={[styles.badge, { backgroundColor: palette.blue }]}>
                <Text style={styles.badgeText}>{formatBadge(pendingFriendRequests)}</Text>
              </View>
            ) : null}
          </Pressable>

          {/* Theme toggle */}
          <Pressable
            style={[
              styles.iconBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            onPress={toggleTheme}
            accessibilityLabel="Toggle dark mode"
          >
            <Text style={styles.iconEmoji}>{isDark ? '☀️' : '🌙'}</Text>
          </Pressable>
        </View>
      </View>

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
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  iconEmoji: { fontSize: 16 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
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
