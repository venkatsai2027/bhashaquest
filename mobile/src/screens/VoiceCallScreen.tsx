import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { API_BASE_URL } from '../config/api';
import { apiClient } from '../services/apiClient';
import { getAccessToken } from '../services/secureStorage';
import { useTheme } from '../context/ThemeContext';
import { AvatarView } from '../components/AvatarView';

interface RouteParams {
  username: string;
  displayName: string;
  nativeLanguage?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  rankColor?: string;
  callId: string;
  isCaller: boolean;
  expiresAt: string;
  iceServers: Array<Record<string, unknown>>;
  isMatchCall?: boolean;
  matchLanguage?: string;
  isPlus?: boolean;
}

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const VoiceCallScreen: React.FC = () => {
  const { palette } = useTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const params: RouteParams = route.params;

  const webViewRef = useRef<WebView>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const endedRef = useRef(false);

  const [permissionGranted, setPermissionGranted] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<
    'mic' | 'ringing' | 'connecting' | 'reconnecting' | 'connected' | 'ended'
  >(params.isCaller ? 'ringing' : 'connecting');
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [micReady, setMicReady] = useState(false);
  const [remoteReady, setRemoteReady] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.floor((new Date(params.expiresAt).getTime() - Date.now()) / 1000))
  );

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.12, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  useEffect(() => {
    (async () => {
      if (Platform.OS === 'android') {
        const res = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Microphone Permission',
            message: 'BhashaQuest needs microphone access for private voice practice calls with friends.',
            buttonPositive: 'Allow',
            buttonNegative: 'Cancel',
          }
        );
        if (res !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('Microphone required', 'Enable microphone permission to start a voice call.');
          navigation.goBack();
          return;
        }
      }
      // Ensure access token is fresh before starting WebRTC signaling
      try {
        await apiClient.get('/progress/me');
      } catch {
        // use existing token
      }
      const accessToken = await getAccessToken();
      if (!accessToken) {
        navigation.goBack();
        return;
      }
      setToken(accessToken);
      setPermissionGranted(true);
    })();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (status === 'connected') {
        setElapsedSec((prev) => prev + 1);
      }
      const left = Math.max(0, Math.floor((new Date(params.expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0 && !endedRef.current) {
        Alert.alert(
          params.isMatchCall ? 'Practice Match Ended' : 'Daily Free Limit Reached',
          params.isMatchCall
            ? 'Your 5-minute free Speaking Partner match ended. Upgrade to BhashaQuest Plus for unlimited calls!'
            : 'Your daily free voice allowance ended. Claim +15 extra minutes with a quick ad or upgrade to Plus!',
          [
            { text: 'OK' },
            { text: 'Get +15m / Plus', onPress: () => navigation.navigate('PlusUpgrade') },
          ]
        );
        void handleHangUp();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [status, params.expiresAt]);

  const handleHangUp = async () => {
    if (endedRef.current) return;
    endedRef.current = true;
    try {
      webViewRef.current?.injectJavaScript('window.stopBhashaVoice && window.stopBhashaVoice(); true;');
      await apiClient.post(`/chat/${params.username}/call/end`);
    } catch {
      // ignore network error on hangup
    } finally {
      if (params.isMatchCall && params.username) {
        Alert.alert(
          'Great Practice Call! 🤝',
          `Want to send a Friend Request to ${params.displayName} (@${params.username})?`,
          [
            {
              text: 'No Thanks',
              style: 'cancel',
              onPress: () => {
                if (navigation.canGoBack()) navigation.goBack();
              },
            },
            {
              text: 'Add Friend',
              onPress: async () => {
                try {
                  await apiClient.post(`/social/follow/${params.username}`);
                } catch {}
                if (navigation.canGoBack()) navigation.goBack();
              },
            },
          ]
        );
      } else if (navigation.canGoBack()) {
        navigation.goBack();
      }
    }
  };

  useEffect(() => {
    return () => {
      if (!endedRef.current) {
        endedRef.current = true;
        apiClient.post(`/chat/${params.username}/call/end`).catch(() => {});
      }
    };
  }, [params.username]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    webViewRef.current?.injectJavaScript(
      `window.setBhashaMuted && window.setBhashaMuted(${next ? 'true' : 'false'}); true;`
    );
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    webViewRef.current?.injectJavaScript(
      `window.setBhashaSpeaker && window.setBhashaSpeaker(${next ? 'true' : 'false'}); true;`
    );
  };

  const handleWebViewMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready' && token) {
        const cfg = JSON.stringify({
          apiBaseUrl: API_BASE_URL,
          token,
          username: params.username,
          callId: params.callId,
          isCaller: params.isCaller,
          iceServers: params.iceServers,
        });
        webViewRef.current?.injectJavaScript(`window.startBhashaVoice(${cfg}); true;`);
      } else if (msg.type === 'audio') {
        if (msg.micReady) setMicReady(true);
        if (msg.remoteReady) setRemoteReady(true);
      } else if (msg.type === 'status') {
        if (msg.state === 'connected') setStatus('connected');
        else if (msg.state === 'ringing') setStatus('ringing');
        else if (msg.state === 'connecting') setStatus('connecting');
        else if (msg.state === 'reconnecting') setStatus('reconnecting');
        else if (msg.state === 'ended') {
          if (!endedRef.current) {
            endedRef.current = true;
            if (navigation.canGoBack()) navigation.goBack();
          }
        }
      } else if (msg.type === 'error') {
        Alert.alert('Voice Call Error', msg.message || 'Could not access microphone.');
        void handleHangUp();
      }
    } catch {
      // ignore malformed messages
    }
  };

  const statusLabel =
    status === 'connected'
      ? `🔒 Connected • ${formatDuration(elapsedSec)}`
      : status === 'reconnecting'
        ? '🔄 Reconnecting audio...'
        : status === 'ringing'
          ? 'Ringing friend... Waiting for them to answer'
          : 'Connecting encrypted audio...';

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <View style={styles.topInfo}>
        <View
          style={[
            styles.secureBadge,
            { backgroundColor: palette.successBg, borderColor: palette.primary },
          ]}
        >
          <Text style={[styles.secureText, { color: palette.primary }]}>
            🔒 Private In-App Voice • No Phone # Shared
          </Text>
        </View>
        <Text style={[styles.quotaText, { color: palette.textSecondary }]}>
          {params.isPlus ? '👑 Plus Unlimited Voice Call' : `${params.isMatchCall ? '🤝 Match time left' : 'Free practice time left today'}: ${formatDuration(remainingSec)}`}
        </Text>
      </View>

      <View style={styles.centerStage}>
        <Animated.View
          style={[
            styles.pulseRing,
            {
              borderColor: status === 'connected' ? palette.primary : palette.blue,
              transform: [{ scale: pulseAnim }],
            },
          ]}
        >
          <AvatarView
            avatarKey={params.avatarKey}
            avatarUrl={params.avatarUrl}
            size={128}
            borderColor={params.rankColor || palette.primary}
          />
        </Animated.View>

        <Text style={[styles.name, { color: palette.textPrimary }]}>{params.displayName}</Text>
        <Text style={[styles.handle, { color: palette.textSecondary }]}>
          @{params.username}
          {params.nativeLanguage ? ` • 🗣️ Native: ${params.nativeLanguage}` : ''}
        </Text>
        <Text
          style={[
            styles.statusText,
            { color: status === 'connected' ? palette.primary : palette.gold },
          ]}
        >
          {statusLabel}
        </Text>
        <Text style={[styles.qualityPill, { color: palette.textSecondary }]}>
          {micReady ? '🎙️ Mic Live' : '🎙️ Starting Mic...'} •{' '}
          {remoteReady ? '🔊 Two-Way Audio Active' : '⏳ Waiting for friend audio'}
        </Text>
      </View>

      <View style={styles.controlsRow}>
        <Pressable
          style={[
            styles.controlBtn,
            {
              backgroundColor: muted ? palette.warningBg : palette.surfaceElevated,
              borderColor: muted ? palette.gold : palette.border,
            },
          ]}
          onPress={toggleMute}
        >
          <Text style={styles.controlEmoji}>{muted ? '🔇' : '🎙️'}</Text>
          <Text style={[styles.controlLabel, { color: palette.textPrimary }]}>
            {muted ? 'Unmute' : 'Mute'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.endBtn, { backgroundColor: palette.danger }]}
          onPress={handleHangUp}
        >
          <Text style={styles.endEmoji}>📞</Text>
          <Text style={styles.endLabel}>End</Text>
        </Pressable>

        <Pressable
          style={[
            styles.controlBtn,
            {
              backgroundColor: speakerOn ? palette.infoBg : palette.surfaceElevated,
              borderColor: speakerOn ? palette.blue : palette.border,
            },
          ]}
          onPress={toggleSpeaker}
        >
          <Text style={styles.controlEmoji}>{speakerOn ? '🔊' : '🔈'}</Text>
          <Text style={[styles.controlLabel, { color: palette.textPrimary }]}>
            {speakerOn ? 'Speaker' : 'Soft'}
          </Text>
        </Pressable>
      </View>

      {permissionGranted && token ? (
        <View style={styles.hiddenEngine} pointerEvents="none">
          <WebView
            ref={webViewRef}
            source={{ uri: `${API_BASE_URL}/chat/voice-bridge` }}
            javaScriptEnabled
            domStorageEnabled
            mediaPlaybackRequiresUserAction={false}
            allowsInlineMediaPlayback
            mediaCapturePermissionGrantType="grant"
            originWhitelist={['https://*']}
            onMessage={handleWebViewMessage}
          />
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 58,
    paddingBottom: 46,
  },
  topInfo: { alignItems: 'center', gap: 8 },
  secureBadge: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  secureText: { fontSize: 12, fontWeight: '800' },
  quotaText: { fontSize: 12, fontWeight: '700' },
  centerStage: { alignItems: 'center', gap: 10 },
  pulseRing: {
    width: 156,
    height: 156,
    borderRadius: 78,
    borderWidth: 3,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  name: { fontSize: 26, fontWeight: '900' },
  handle: { fontSize: 14, fontWeight: '700' },
  statusText: { fontSize: 15, fontWeight: '800', textAlign: 'center', marginTop: 6 },
  qualityPill: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 20,
  },
  controlBtn: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  controlEmoji: { fontSize: 22 },
  controlLabel: { fontSize: 11, fontWeight: '800' },
  endBtn: {
    width: 88,
    height: 88,
    borderRadius: 44,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    elevation: 6,
  },
  endEmoji: { fontSize: 24, transform: [{ rotate: '135deg' }] },
  endLabel: { color: '#FFF', fontSize: 12, fontWeight: '900' },
  hiddenEngine: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -10,
    top: -10,
  },
});
