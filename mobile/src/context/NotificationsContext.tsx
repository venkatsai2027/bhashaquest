import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { apiClient } from '../services/apiClient';
import { useAuth } from './AuthContext';

export interface IncomingCallPayload {
  callId: string;
  username: string;
  displayName: string;
  nativeLanguage?: string | null;
  avatarKey?: string;
  avatarUrl?: string | null;
  rankColor?: string;
  expiresAt: string;
  iceServers: Array<Record<string, unknown>>;
}

interface NotificationsContextValue {
  unreadNotifications: number;
  unreadMessages: number;
  pendingFriendRequests: number;
  liveSpacesCount: number;
  incomingCall: IncomingCallPayload | null;
  dismissIncomingCall: (callId: string) => void;
  refreshSummary: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue>({
  unreadNotifications: 0,
  unreadMessages: 0,
  pendingFriendRequests: 0,
  liveSpacesCount: 0,
  incomingCall: null,
  dismissIncomingCall: () => {},
  refreshSummary: async () => {},
});

export const NotificationsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [pendingFriendRequests, setPendingFriendRequests] = useState(0);
  const [liveSpacesCount, setLiveSpacesCount] = useState(0);
  const [incomingCall, setIncomingCall] = useState<IncomingCallPayload | null>(null);
  const dismissedCallsRef = useRef<Set<string>>(new Set());
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const dismissIncomingCall = useCallback((callId: string) => {
    dismissedCallsRef.current.add(callId);
    setIncomingCall((prev) => (prev?.callId === callId ? null : prev));
  }, []);

  const refreshSummary = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await apiClient.get('/notifications/summary');
      setUnreadNotifications(Number(data.unreadNotifications || 0));
      setUnreadMessages(Number(data.unreadMessages || 0));
      setPendingFriendRequests(Number(data.pendingFriendRequests || 0));
      setLiveSpacesCount(Number(data.liveSpacesCount || 0));
      const inc: IncomingCallPayload | null = data.incomingCall || null;
      if (inc && !dismissedCallsRef.current.has(inc.callId)) {
        setIncomingCall(inc);
      } else {
        setIncomingCall(null);
      }
    } catch {
      // silently ignore transient network errors
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      setPendingFriendRequests(0);
      setLiveSpacesCount(0);
      setIncomingCall(null);
      return;
    }

    void refreshSummary();
    const timer = setInterval(() => {
      if (appStateRef.current === 'active') {
        void refreshSummary();
      }
    }, 6000);

    const sub = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState;
      if (nextState === 'active') {
        void refreshSummary();
      }
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [user, refreshSummary]);

  return (
    <NotificationsContext.Provider
      value={{
        unreadNotifications,
        unreadMessages,
        pendingFriendRequests,
        liveSpacesCount,
        incomingCall,
        dismissIncomingCall,
        refreshSummary,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
};

export function useNotifications() {
  return useContext(NotificationsContext);
}
