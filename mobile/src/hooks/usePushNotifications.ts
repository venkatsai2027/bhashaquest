import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

async function setupAndroidChannels() {
  if (Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync('calls', {
    name: 'Voice Practice Calls',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 500, 250, 500],
    lightColor: '#22C55E',
    sound: 'default',
  });

  await Notifications.setNotificationChannelAsync('messages', {
    name: 'Encrypted Friend Messages',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 150, 200],
    lightColor: '#38BDF8',
    sound: 'default',
  });

  await Notifications.setNotificationChannelAsync('social', {
    name: 'Friends & Streaks',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: 'default',
  });
}

async function scheduleDailyStreakReminder() {
  try {
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    const hasReminder = existing.some((n) => n.content.data?.kind === 'daily_streak');
    if (hasReminder) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: '🔥 Keep your Shinobi streak alive!',
        body: 'Complete a 2-minute lesson on BhashaQuest today.',
        data: { kind: 'daily_streak' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: 20,
        minute: 0,
      },
    });
  } catch {
    // ignore if device blocks local scheduling
  }
}

async function handleNotificationNavigation(
  data: Record<string, string> | undefined,
  navigationRef: NavigationContainerRefWithCurrent<any>,
  onRefreshSummary?: () => void
) {
  if (!data?.screen) return;

  // Wait briefly for navigation container to mount on cold start
  for (let i = 0; i < 15 && !navigationRef.isReady(); i++) {
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!navigationRef.isReady()) return;

  onRefreshSummary?.();

  if (data.screen === 'VoiceCall' && data.username) {
    try {
      const { data: callResp } = await apiClient.post(`/chat/${data.username}/call/start`);
      navigationRef.navigate('VoiceCall', {
        username: data.username,
        displayName: callResp.friend?.displayName || data.displayName || data.username,
        nativeLanguage: callResp.friend?.nativeLanguage,
        avatarKey: callResp.friend?.avatarKey,
        avatarUrl: callResp.friend?.avatarUrl,
        rankColor: callResp.friend?.rankColor,
        callId: callResp.call.id,
        isCaller: callResp.call.startedByMe,
        expiresAt: callResp.call.expiresAt,
        iceServers: callResp.call.iceServers,
      });
    } catch {
      // Fallback to Chat screen if call already ended
      navigationRef.navigate('Chat', {
        username: data.username,
        displayName: data.displayName || data.username,
      });
    }
  } else if (data.screen === 'Chat' && data.username) {
    navigationRef.navigate('Chat', {
      username: data.username,
      displayName: data.displayName || data.username,
    });
  } else if (data.screen === 'Friends') {
    navigationRef.navigate('Friends');
  } else if (data.screen === 'AudioSpace' && data.spaceId) {
    navigationRef.navigate('AudioSpace', {
      spaceId: data.spaceId,
      title: data.title || 'Live Space',
    });
  } else if (data.screen === 'Notifications') {
    navigationRef.navigate('Notifications');
  }
}

export function usePushNotifications(
  isAuthenticated: boolean,
  navigationRef: NavigationContainerRefWithCurrent<any>,
  onRefreshSummary?: () => void
) {
  const handledColdStartRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;

    (async () => {
      try {
        await setupAndroidChannels();

        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;
        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }
        if (finalStatus !== 'granted') return;

        await scheduleDailyStreakReminder();

        const projectId =
          Constants.expoConfig?.extra?.eas?.projectId ||
          (Constants as any).easConfig?.projectId;

        if (!projectId) return;

        const tokenResp = await Notifications.getExpoPushTokenAsync({ projectId });
        if (tokenResp?.data) {
          await apiClient.post('/progress/push-token', { token: tokenResp.data });
        }
      } catch {
        // Silently ignore if FCM isn't configured yet
      }
    })();

    // Handle cold-start notification tap (app was closed when user tapped notification)
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        const notifId = response.notification.request.identifier;
        if (handledColdStartRef.current === notifId) return;
        handledColdStartRef.current = notifId;
        const data = response.notification.request.content.data as Record<string, string> | undefined;
        void handleNotificationNavigation(data, navigationRef, onRefreshSummary);
      })
      .catch(() => {});

    // Refresh badges & incoming call immediately when notification arrives in foreground
    const recvSub = Notifications.addNotificationReceivedListener(() => {
      onRefreshSummary?.();
    });

    // Direct deep-link when user taps a notification (WhatsApp / Instagram style)
    const tapSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, string> | undefined;
      void handleNotificationNavigation(data, navigationRef, onRefreshSummary);
    });

    return () => {
      recvSub.remove();
      tapSub.remove();
    };
  }, [isAuthenticated, navigationRef, onRefreshSummary]);
}
