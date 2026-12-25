import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer, DarkTheme, DefaultTheme, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { useOtaUpdates } from './src/hooks/useOtaUpdates';
import { usePushNotifications } from './src/hooks/usePushNotifications';
import { AuthScreen } from './src/screens/AuthScreen';
import { MainTabsScreen } from './src/screens/MainTabsScreen';
import { LessonScreen } from './src/screens/LessonScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StoryScreen } from './src/screens/StoryScreen';
import { FriendsScreen } from './src/screens/FriendsScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { VoiceCallScreen } from './src/screens/VoiceCallScreen';

const Stack = createNativeStackNavigator();

function RootNavigator() {
  const { user, loading } = useAuth();
  const { palette, isDark } = useTheme();
  const navigationRef = useNavigationContainerRef();
  useOtaUpdates();
  usePushNotifications(Boolean(user), navigationRef);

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
              name="Friends"
              component={FriendsScreen}
              options={{ title: 'Friends & Chat' }}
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
          </>
        ) : (
          <Stack.Screen name="Auth" component={AuthScreen} options={{ headerShown: false }} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
