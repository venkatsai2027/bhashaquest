import { useEffect } from 'react';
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
    vibrationPattern: [0, 400, 250, 400],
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

export function usePushNotifications(
  isAuthenticated: boolean,
  navigationRef: NavigationContainerRefWithCurrent<any>
) {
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
        // Silently ignore if running on emulator or FCM isn't configured yet
      }
    })();

    // Deep-link straight to Chat or Friends when user taps a notification
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, string> | undefined;
      if (!data?.screen || !navigationRef.isReady()) return;

      if (data.screen === 'Chat' && data.username) {
        navigationRef.navigate('Chat', {
          username: data.username,
          displayName: data.displayName || data.username,
        });
      } else if (data.screen === 'Friends') {
        navigationRef.navigate('Friends');
      }
    });

    return () => sub.remove();
  }, [isAuthenticated, navigationRef]);
}
