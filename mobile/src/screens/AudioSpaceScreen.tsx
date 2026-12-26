import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { API_BASE_URL } from '../config/api';
import { apiClient } from '../services/apiClient';
import { getAccessToken } from '../services/secureStorage';
import { useAuth } from '../context/AuthContext';
import { AvatarView } from '../components/AvatarView';

interface SpaceUser {
  userId: string;
  username: string;
  displayName: string;
  nativeLanguage?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  rankColor?: string;
  role: 'HOST' | 'SPEAKER' | 'LISTENER';
  handRaised: boolean;
  isMuted: boolean;
}

export const AudioSpaceScreen: React.FC = () => {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const spaceId: string = route.params?.spaceId;

  const webViewRef = useRef<WebView>(null);
  const leftRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [spaceInfo, setSpaceInfo] = useState<any>(null);
  const [speakers, setSpeakers] = useState<SpaceUser[]>([]);
  const [listeners, setListeners] = useState<SpaceUser[]>([]);
  const [raisedHands, setRaisedHands] = useState<SpaceUser[]>([]);
  const [muted, setMuted] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [handRaised, setHandRaised] = useState(false);

  const isSpeaker = spaceInfo?.myRole === 'HOST' || spaceInfo?.myRole === 'SPEAKER';

  const requestMicIfNeeded = async () => {
    if (Platform.OS !== 'android') return true;
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
      title: 'Microphone Permission',
      message: 'Allow microphone access to speak on stage in this BhashaQuest Space.',
      buttonPositive: 'Allow',
      buttonNegative: 'Cancel',
    });
    return res === PermissionsAndroid.RESULTS.GRANTED;
  };

  const fetchState = useCallback(async () => {
    try {
      const { data } = await apiClient.get(`/groups/spaces/${spaceId}`);
      if (data.ended) {
        if (!leftRef.current) {
          leftRef.current = true;
          Alert.alert('Space Ended', 'The host ended this Live Voice Space.');
          if (navigation.canGoBack()) navigation.goBack();
        }
        return;
      }
      setSpaceInfo(data.space);
      setSpeakers(data.speakers || []);
      setListeners(data.listeners || []);
      setRaisedHands(data.raisedHands || []);
      setHandRaised(Boolean(data.space?.myHandRaised));
      if (data.space?.myRole === 'HOST' || data.space?.myRole === 'SPEAKER') {
        void requestMicIfNeeded();
      }
    } catch {
      // ignore transient poll errors
    } finally {
      setLoading(false);
    }
  }, [spaceId, navigation]);

  useEffect(() => {
    (async () => {
      try {
        const joinResp = await apiClient.post(`/groups/spaces/${spaceId}/join`);
        if (joinResp.data?.myRole === 'HOST' || joinResp.data?.myRole === 'SPEAKER') {
          await requestMicIfNeeded();
          setMuted(false);
        }
        const accessToken = await getAccessToken();
        setToken(accessToken);
        await fetchState();
      } catch (err: any) {
        Alert.alert('Space Unavailable', err?.response?.data?.error || 'This Space has ended.');
        if (navigation.canGoBack()) navigation.goBack();
      }
    })();

    const poll = setInterval(() => void fetchState(), 3500);
    return () => {
      clearInterval(poll);
      if (!leftRef.current) {
        leftRef.current = true;
        apiClient.post(`/groups/spaces/${spaceId}/leave`).catch(() => {});
      }
    };
  }, [spaceId, fetchState, navigation]);

  const handleLeave = async () => {
    if (leftRef.current) return;
    leftRef.current = true;
    webViewRef.current?.injectJavaScript('window.stopSpaceAudio && window.stopSpaceAudio(); true;');
    await apiClient.post(`/groups/spaces/${spaceId}/leave`).catch(() => {});
    if (navigation.canGoBack()) navigation.goBack();
  };

  const handleEndSpace = () => {
    Alert.alert('End Live Space?', 'This will close the audio room for all speakers and listeners.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Space',
        style: 'destructive',
        onPress: async () => {
          leftRef.current = true;
          webViewRef.current?.injectJavaScript('window.stopSpaceAudio && window.stopSpaceAudio(); true;');
          await apiClient.post(`/groups/spaces/${spaceId}/end`).catch(() => {});
          if (navigation.canGoBack()) navigation.goBack();
        },
      },
    ]);
  };

  const toggleMute = async () => {
    const next = !muted;
    setMuted(next);
    webViewRef.current?.injectJavaScript(`window.setSpaceMuted && window.setSpaceMuted(${next}); true;`);
    await apiClient.post(`/groups/spaces/${spaceId}/mute`, { isMuted: next }).catch(() => {});
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    webViewRef.current?.injectJavaScript(`window.setSpaceSpeaker && window.setSpaceSpeaker(${next}); true;`);
  };

  const toggleHand = async () => {
    const next = !handRaised;
    setHandRaised(next);
    await apiClient.post(`/groups/spaces/${spaceId}/hand`, { raised: next }).catch(() => {});
    void fetchState();
  };

  const setUserRole = async (username: string, role: 'SPEAKER' | 'LISTENER') => {
    try {
      await apiClient.post(`/groups/spaces/${spaceId}/role`, { username, role });
      await fetchState();
    } catch (err: any) {
      Alert.alert('Action failed', err?.response?.data?.error || 'Try again.');
    }
  };

  const handleWebViewMessage = (event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready' && token && spaceInfo && user) {
        const cfg = JSON.stringify({
          apiBaseUrl: API_BASE_URL,
          token,
          spaceId,
          myUserId: user.id,
          role: spaceInfo.myRole,
          iceServers: spaceInfo.iceServers || [],
        });
        webViewRef.current?.injectJavaScript(`window.startSpaceAudio(${cfg}); true;`);
      } else if (msg.type === 'status' && msg.state === 'ended') {
        if (!leftRef.current) {
          leftRef.current = true;
          if (navigation.canGoBack()) navigation.goBack();
        }
      }
    } catch {}
  };

  if (loading || !spaceInfo) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#818CF8" />
        <Text style={{ color: '#CBD5E1', marginTop: 12, fontWeight: '700' }}>
          Tuning into Live Space...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <View style={styles.livePill}>
          <Text style={styles.livePillText}>🔴 LIVE • {spaceInfo.languageLabel}</Text>
        </View>
        {spaceInfo.isHost ? (
          <Pressable style={styles.endBtn} onPress={handleEndSpace}>
            <Text style={styles.endBtnText}>End Space</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.leaveBtn} onPress={handleLeave}>
            <Text style={styles.leaveBtnText}>Leave quietly</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.titleBlock}>
        <Text style={styles.title}>{spaceInfo.title}</Text>
        <Text style={styles.subTitle}>
          in {spaceInfo.groupName} • {speakers.length} speaking • {listeners.length} listening
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.stageScroll} showsVerticalScrollIndicator={false}>
        {/* Host's Raised Hands Queue */}
        {spaceInfo.isHost && raisedHands.length > 0 ? (
          <View style={styles.requestsBox}>
            <Text style={styles.requestsTitle}>✋ Requests to Speak ({raisedHands.length})</Text>
            {raisedHands.map((p) => (
              <View key={p.username} style={styles.requestRow}>
                <AvatarView avatarKey={p.avatarKey} avatarUrl={p.avatarUrl} size={34} borderColor="#FBBF24" />
                <Text style={styles.requestName} numberOfLines={1}>{p.displayName}</Text>
                <Pressable
                  style={styles.inviteStageBtn}
                  onPress={() => setUserRole(p.username, 'SPEAKER')}
                >
                  <Text style={styles.inviteStageText}>+ Invite to Stage</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {/* Stage (Host & Speakers) */}
        <Text style={styles.sectionHeader}>🎙️ On Stage ({speakers.length})</Text>
        <View style={styles.grid}>
          {speakers.map((p) => (
            <Pressable
              key={p.username}
              style={styles.tile}
              onPress={() => {
                if (spaceInfo.isHost && p.role === 'SPEAKER') {
                  Alert.alert(p.displayName, 'Move this speaker back to the audience?', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Move to Audience', onPress: () => setUserRole(p.username, 'LISTENER') },
                  ]);
                }
              }}
            >
              <View
                style={[
                  styles.avatarRing,
                  { borderColor: p.isMuted ? '#475569' : '#22C55E' },
                ]}
              >
                <AvatarView
                  avatarKey={p.avatarKey}
                  avatarUrl={p.avatarUrl}
                  size={64}
                  borderColor={p.rankColor}
                />
                <View style={[styles.micBadge, { backgroundColor: p.isMuted ? '#334155' : '#22C55E' }]}>
                  <Text style={{ fontSize: 11 }}>{p.isMuted ? '🔇' : '🎙️'}</Text>
                </View>
              </View>
              <Text style={styles.tileName} numberOfLines={1}>{p.displayName}</Text>
              <Text style={styles.tileRole}>
                {p.role === 'HOST' ? '👑 Host' : 'Speaker'}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Audience (Listeners) */}
        <Text style={styles.sectionHeader}>🎧 Listeners ({listeners.length})</Text>
        {listeners.length === 0 ? (
          <Text style={styles.emptyListeners}>
            Invite group members to drop in and listen live!
          </Text>
        ) : (
          <View style={styles.grid}>
            {listeners.map((p) => (
              <Pressable
                key={p.username}
                style={styles.tile}
                onPress={() => {
                  if (spaceInfo.isHost) {
                    Alert.alert(p.displayName, 'Invite this listener to speak on stage?', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Invite to Stage', onPress: () => setUserRole(p.username, 'SPEAKER') },
                    ]);
                  }
                }}
              >
                <View style={[styles.avatarRing, { borderColor: p.handRaised ? '#FBBF24' : '#334155' }]}>
                  <AvatarView avatarKey={p.avatarKey} avatarUrl={p.avatarUrl} size={56} borderColor={p.rankColor} />
                  {p.handRaised ? (
                    <View style={[styles.micBadge, { backgroundColor: '#F59E0B' }]}>
                      <Text style={{ fontSize: 11 }}>✋</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.tileName} numberOfLines={1}>{p.displayName}</Text>
                <Text style={styles.tileRole}>
                  {p.handRaised ? 'Hand raised' : 'Listening'}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Bottom Controls */}
      <View style={styles.bottomBar}>
        {isSpeaker ? (
          <>
            <Pressable
              style={[styles.ctrlBtn, { backgroundColor: muted ? '#334155' : '#22C55E' }]}
              onPress={toggleMute}
            >
              <Text style={styles.ctrlEmoji}>{muted ? '🔇' : '🎙️'}</Text>
              <Text style={styles.ctrlLabel}>{muted ? 'Muted' : 'Mic On'}</Text>
            </Pressable>

            {spaceInfo.myRole === 'SPEAKER' ? (
              <Pressable
                style={[styles.ctrlBtn, { backgroundColor: '#1E293B' }]}
                onPress={() => user && setUserRole(user.username, 'LISTENER')}
              >
                <Text style={styles.ctrlEmoji}>🎧</Text>
                <Text style={styles.ctrlLabel}>Listen Only</Text>
              </Pressable>
            ) : null}
          </>
        ) : (
          <Pressable
            style={[styles.ctrlBtn, { backgroundColor: handRaised ? '#F59E0B' : '#312E81' }]}
            onPress={toggleHand}
          >
            <Text style={styles.ctrlEmoji}>✋</Text>
            <Text style={styles.ctrlLabel}>{handRaised ? 'Lower Hand' : 'Request Mic'}</Text>
          </Pressable>
        )}

        <Pressable
          style={[styles.ctrlBtn, { backgroundColor: speakerOn ? '#0284C7' : '#1E293B' }]}
          onPress={toggleSpeaker}
        >
          <Text style={styles.ctrlEmoji}>{speakerOn ? '🔊' : '🔈'}</Text>
          <Text style={styles.ctrlLabel}>{speakerOn ? 'Speaker' : 'Soft'}</Text>
        </Pressable>
      </View>

      {/* Hidden Multi-Peer WebRTC Space Engine */}
      {token ? (
        <View style={styles.hiddenEngine} pointerEvents="none">
          <WebView
            ref={webViewRef}
            source={{ uri: `${API_BASE_URL}/groups/space-bridge` }}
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
  container: { flex: 1, backgroundColor: '#0B1220', paddingTop: 50 },
  centered: { flex: 1, backgroundColor: '#0B1220', justifyContent: 'center', alignItems: 'center' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  livePill: {
    backgroundColor: 'rgba(34,197,94,0.16)',
    borderColor: '#22C55E',
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  livePillText: { color: '#4ADE80', fontSize: 11, fontWeight: '900' },
  endBtn: { backgroundColor: '#EF4444', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  endBtnText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
  leaveBtn: { backgroundColor: '#1E293B', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: '#334155' },
  leaveBtnText: { color: '#F87171', fontWeight: '800', fontSize: 12 },
  titleBlock: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10 },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  subTitle: { color: '#94A3B8', fontSize: 12, fontWeight: '700', marginTop: 4 },
  stageScroll: { paddingHorizontal: 16, paddingBottom: 24, gap: 14 },
  requestsBox: {
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  requestsTitle: { color: '#FCD34D', fontSize: 13, fontWeight: '900' },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  requestName: { color: '#FFF', fontSize: 14, fontWeight: '800', flex: 1 },
  inviteStageBtn: { backgroundColor: '#22C55E', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  inviteStageText: { color: '#FFF', fontSize: 11, fontWeight: '900' },
  sectionHeader: { color: '#CBD5E1', fontSize: 14, fontWeight: '900', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  tile: { width: '29%', alignItems: 'center', gap: 4 },
  avatarRing: { padding: 4, borderRadius: 42, borderWidth: 2.5, position: 'relative' },
  micBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tileName: { color: '#F8FAFC', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  tileRole: { color: '#94A3B8', fontSize: 10, fontWeight: '700' },
  emptyListeners: { color: '#64748B', fontSize: 13, fontStyle: 'italic' },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    gap: 12,
  },
  ctrlBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 16,
  },
  ctrlEmoji: { fontSize: 18 },
  ctrlLabel: { color: '#FFF', fontSize: 13, fontWeight: '900' },
  hiddenEngine: { position: 'absolute', width: 1, height: 1, opacity: 0, left: -10, top: -10 },
});
