const rawUrl = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:4000/api';

// Enforce HTTPS in production builds (Play Store compliance)
if (!__DEV__ && !rawUrl.startsWith('https://')) {
  throw new Error('Security Error: Production API URL must use HTTPS.');
}

export const API_BASE_URL = rawUrl.replace(/\/$/, '');
