import { logger } from './logger';

interface PushPayload {
  to: string | null | undefined;
  title: string;
  body: string;
  channelId?: 'calls' | 'messages' | 'social';
  priority?: 'default' | 'normal' | 'high';
  data?: Record<string, string>;
}

/**
 * Sends a real push notification via Expo's Push API (backed by FCM on Android).
 * Non-blocking and safe: never throws into API route handlers.
 */
export async function sendExpoPush(payload: PushPayload): Promise<void> {
  const token = payload.to?.trim();
  if (!token || (!token.startsWith('ExponentPushToken[') && !token.startsWith('ExpoPushToken['))) {
    return;
  }

  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: token,
        sound: 'default',
        title: payload.title,
        body: payload.body,
        channelId: payload.channelId || 'messages',
        priority: payload.priority || 'high',
        data: payload.data || {},
      }),
    });

    if (!response.ok) {
      logger.warn({ status: response.status }, 'Expo push API returned non-OK status');
    }
  } catch (err) {
    logger.warn({ err }, 'Failed to send Expo push notification');
  }
}
