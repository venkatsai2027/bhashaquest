import React from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  NavigationContainer,
  DarkTheme,
  DefaultTheme,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { NotificationsProvider, useNotifications } from './src/context/NotificationsContext';
import { useOtaUpdates } from './src/hooks/useOtaUpdates';
import { usePushNotifications } from './src/hooks/usePushNotifications';
import { apiClient } from './src/services/apiClient';
import { AvatarView } from './src/components/AvatarView';
import { AuthScreen } from './src/screens/AuthScreen';
import { MainTabsScreen } from './src/screens/MainTabsScreen';
import { LessonScreen } from './src/screens/LessonScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StoryScreen } from './src/screens/StoryScreen';
import { FriendsScreen } from './src/screens/FriendsScreen';
import { ChatsScreen } from './src/screens/ChatsScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { VoiceCallScreen } from './src/screens/VoiceCallScreen';
import { GroupsSpacesScreen } from './src/screens/GroupsSpacesScreen';
import { GroupChatScreen } from './src/screens/GroupChatScreen';
import { AudioSpaceScreen } from './src/screens/AudioSpaceScreen';
import { PlusUpgradeScreen } from './src/screens/PlusUpgradeScreen';
import { SpeakingMatchScreen } from './src/screens/SpeakingMatchScreen';

const Stack = createNativeStackNavigator();

function RootNavigator() {
  const { user, loading } = useAuth();
  const { palette, isDark } = useTheme();
  const { incomingCall, dismissIncomingCall, refreshSummary } = useNotifications();
  const navigationRef = useNavigationContainerRef();
  useOtaUpdates();
  usePushNotifications(Boolean(user), navigationRef, refreshSummary);

  const currentRouteName = navigationRef.isReady()
    ? navigationRef.getCurrentRoute()?.name
    : undefined;
  const showIncomingOverlay = Boolean(
    user && incomingCall && currentRouteName !== 'VoiceCall'
  );

  const handleAcceptIncomingCall = () => {
    if (!incomingCall || !navigationRef.isReady()) return;
    const call = incomingCall;
    dismissIncomingCall(call.callId);
    navigationRef.navigate('VoiceCall', {
      username: call.username,
      displayName: call.displayName,
      nativeLanguage: call.nativeLanguage,
      avatarKey: call.avatarKey,
      avatarUrl: call.avatarUrl,
      rankColor: call.rankColor,
      callId: call.callId,
      isCaller: false,
      expiresAt: call.expiresAt,
      iceServers: call.iceServers,
    });
  };

  const handleDeclineIncomingCall = async () => {
    if (!incomingCall) return;
    const call = incomingCall;
    dismissIncomingCall(call.callId);
    try {
      await apiClient.post(`/chat/${call.username}/call/end`);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: palette.background,
        }}
      >
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  const navTheme = {
    ...(isDark ? DarkTheme : DefaultTheme),
    colors: {
      ...(isDark ? DarkTheme.colors : DefaultTheme.colors),
      background: palette.background,
      card: palette.surface,
      text: palette.textPrimary,
      border: palette.border,
      primary: palette.primary,
    },
  };

  return (
    <NavigationContainer ref={navigationRef} theme={navTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack.Navigator
        screenOptions={{
          animation: 'slide_from_right',
          headerStyle: { backgroundColor: palette.surface },
          headerTintColor: palette.textPrimary,
          headerTitleStyle: { fontWeight: '800' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: palette.background },
        }}
      >
        {user ? (
          <>
            <Stack.Screen
              name="MainTabs"
              component={MainTabsScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="Lesson"
              component={LessonScreen}
              options={({ route }: any) => ({ title: route.params?.title || 'Lesson' })}
            />
            <Stack.Screen
              name="Story"
              component={StoryScreen}
              options={({ route }: any) => ({ title: route.params?.title || 'Story' })}
            />
            <Stack.Screen name="Shop" component={ShopScreen} options={{ title: 'Gem Shop' }} />
            <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
            <Stack.Screen
              name="Chats"
              component={ChatsScreen}
              options={{ title: 'Messages' }}
            />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
              options={{ title: 'Notifications' }}
            />
            <Stack.Screen
              name="Friends"
              component={FriendsScreen}
              options={{ title: 'Friends & Requests' }}
            />
            <Stack.Screen
              name="Chat"
              component={ChatScreen}
              options={({ route }: any) => ({
                title: `${route.params?.displayName || route.params?.username || 'Chat'}`,
              })}
            />
            <Stack.Screen
              name="VoiceCall"
              component={VoiceCallScreen}
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="GroupsSpaces"
              component={GroupsSpacesScreen}
              options={{ title: 'Groups & Live Spaces' }}
            />
            <Stack.Screen
              name="GroupChat"
              component={GroupChatScreen}
              options={({ route }: any) => ({
                title: route.params?.name || 'Language Group',
              })}
            />
            <Stack.Screen
              name="AudioSpace"
              component={AudioSpaceScreen}
              options={{ headerShown: false, gestureEnabled: false }}
            />
            <Stack.Screen
              name="PlusUpgrade"
              component={PlusUpgradeScreen}
              options={{ title: 'BhashaQuest Plus' }}
            />
            <Stack.Screen
              name="SpeakingMatch"
              component={SpeakingMatchScreen}
              options={{ title: 'Speaking Partner Match' }}
            />
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthScreen} options={{ headerShown: false }} />
        )}
      </Stack.Navigator>

      {/* WhatsApp-style Full-Screen Incoming Voice Call Modal */}
      <Modal visible={showIncomingOverlay} animationType="slide" statusBarTranslucent>
        <View style={[styles.incomingWrap, { backgroundColor: '#0B1220' }]}>
          <View style={styles.incomingTop}>
            <Text style={styles.incomingPill}>🔒 BhashaQuest Voice Practice Call</Text>
            <Text style={styles.incomingSub}>Incoming encrypted audio call...</Text>
          </View>

          {incomingCall ? (
            <View style={styles.incomingCenter}>
              <AvatarView
                avatarKey={incomingCall.avatarKey}
                avatarUrl={incomingCall.avatarUrl}
                size={132}
                borderColor={incomingCall.rankColor || '#22C55E'}
              />
              <Text style={styles.incomingName}>{incomingCall.displayName}</Text>
              <Text style={styles.incomingHandle}>
                @{incomingCall.username}
                {incomingCall.nativeLanguage ? ` • 🗣️ ${incomingCall.nativeLanguage}` : ''}
              </Text>
            </View>
          ) : null}

          <View style={styles.incomingBtns}>
            <Pressable
              style={[styles.callActionBtn, { backgroundColor: '#EF4444' }]}
              onPress={handleDeclineIncomingCall}
            >
              <Text style={styles.callActionEmoji}>✖️</Text>
              <Text style={styles.callActionText}>Decline</Text>
            </Pressable>

            <Pressable
              style={[styles.callActionBtn, { backgroundColor: '#22C55E' }]}
              onPress={handleAcceptIncomingCall}
            >
              <Text style={styles.callActionEmoji}>📞</Text>
              <Text style={styles.callActionText}>Accept</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  incomingWrap: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 72,
    paddingHorizontal: 28,
  },
  incomingTop: { alignItems: 'center', gap: 8 },
  incomingPill: {
    color: '#22C55E',
    fontSize: 13,
    fontWeight: '900',
    backgroundColor: 'rgba(34,197,94,0.14)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  incomingSub: { color: '#94A3B8', fontSize: 14, fontWeight: '700' },
  incomingCenter: { alignItems: 'center', gap: 10 },
  incomingName: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', marginTop: 8 },
  incomingHandle: { color: '#94A3B8', fontSize: 15, fontWeight: '700' },
  incomingBtns: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    paddingHorizontal: 16,
  },
  callActionBtn: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    elevation: 8,
  },
  callActionEmoji: { fontSize: 26 },
  callActionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
});

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <NotificationsProvider>
            <RootNavigator />
          </NotificationsProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
