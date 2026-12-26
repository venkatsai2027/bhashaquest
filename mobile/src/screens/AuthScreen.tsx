import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

function formatAuthError(err: any): string {
  const serverMsg = err?.response?.data?.error;
  if (typeof serverMsg === 'string' && serverMsg.trim()) return serverMsg;
  const status = err?.response?.status;
  if (status === 429) return 'Too many attempts. Please wait a minute and try again.';
  if (status && status >= 500) return 'Server is waking up. Please tap Sign In again in a few seconds.';
  if (err?.code === 'ECONNABORTED' || String(err?.message || '').toLowerCase().includes('timeout')) {
    return 'Server took a moment to wake up. Please tap Sign In once more.';
  }
  if (String(err?.message || '').toLowerCase().includes('network')) {
    return 'No internet connection or server unreachable. Please check your network and retry.';
  }
  return 'Could not sign in right now. Please check your email and password.';
}

export const AuthScreen: React.FC = () => {
  const { login, register } = useAuth();
  const { palette, isDark, toggleTheme } = useTheme();
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSubmit = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Missing details', 'Please enter your email and password.');
      return;
    }
    if (isRegister && (!displayName.trim() || !username.trim())) {
      Alert.alert('Missing details', 'Please enter your display name and username.');
      return;
    }
    setSubmitting(true);
    setSlowNotice(false);
    slowTimerRef.current = setTimeout(() => setSlowNotice(true), 3500);
    try {
      if (isRegister) {
        await register({
          email: email.trim().toLowerCase(),
          username: username.trim(),
          displayName: displayName.trim(),
          password,
        });
      } else {
        await login(email.trim().toLowerCase(), password);
      }
    } catch (err: any) {
      Alert.alert('Unable to continue', formatAuthError(err));
    } finally {
      if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
      setSlowNotice(false);
      setSubmitting(false);
    }
  };

  const inputStyle = [
    styles.input,
    {
      backgroundColor: palette.surfaceMuted,
      borderColor: palette.border,
      color: palette.textPrimary,
    },
  ];

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: palette.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          style={[
            styles.themeToggle,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
          onPress={toggleTheme}
        >
          <Text style={[styles.themeToggleText, { color: palette.textPrimary }]}>
            {isDark ? '☀️ Light' : '🌙 Dark'}
          </Text>
        </Pressable>

        <View
          style={[
            styles.card,
            { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
          ]}
        >
          <Text style={styles.logoEmoji}>🔥</Text>
          <Text style={[styles.brand, { color: palette.primary }]}>BhashaQuest</Text>
          <Text style={[styles.tagline, { color: palette.textSecondary }]}>
            Master 6 Indian Languages • Shinobi Path
          </Text>
          <View
            style={[
              styles.langStrip,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.langStripText, { color: palette.accent }]}>
              ಕನ್ನಡ • తెలుగు • தமிழ் • हिन्दी • മലയാളം • मराठी
            </Text>
          </View>

          {isRegister && (
            <>
              <Text style={[styles.label, { color: palette.textSecondary }]}>Display Name</Text>
              <TextInput
                style={inputStyle}
                placeholder="e.g. Venkat"
                placeholderTextColor={palette.textSecondary}
                value={displayName}
                onChangeText={setDisplayName}
                autoCapitalize="words"
              />

              <Text style={[styles.label, { color: palette.textSecondary }]}>Username</Text>
              <TextInput
                style={inputStyle}
                placeholder="letters, numbers, underscore"
                placeholderTextColor={palette.textSecondary}
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
              />
            </>
          )}

          <Text style={[styles.label, { color: palette.textSecondary }]}>Email Address</Text>
          <TextInput
            style={inputStyle}
            placeholder="you@example.com"
            placeholderTextColor={palette.textSecondary}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <Text style={[styles.label, { color: palette.textSecondary }]}>Password</Text>
          <View style={styles.passwordWrap}>
            <TextInput
              style={[...inputStyle, styles.passwordInput]}
              placeholder={isRegister ? 'Min 10 chars (Aa1!)' : 'Enter your password'}
              placeholderTextColor={palette.textSecondary}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <Pressable
              style={styles.eyeBtn}
              onPress={() => setShowPassword((prev) => !prev)}
            >
              <Text style={[styles.eyeText, { color: palette.textSecondary }]}>
                {showPassword ? 'Hide' : 'Show'}
              </Text>
            </Pressable>
          </View>

          {isRegister && (
            <Text style={[styles.hint, { color: palette.textSecondary }]}>
              Use 10+ characters with uppercase, lowercase, number, and symbol (e.g. Shinobi@2026).
            </Text>
          )}

          <Pressable
            style={[
              styles.primaryBtn,
              { backgroundColor: palette.primary, borderBottomColor: palette.primaryDark },
            ]}
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {isRegister ? 'CREATE ACCOUNT' : 'SIGN IN'}
              </Text>
            )}
          </Pressable>

          {slowNotice ? (
            <Text style={[styles.slowText, { color: palette.gold }]}>
              ⏳ Waking up BhashaQuest server... almost there!
            </Text>
          ) : null}

          <Pressable onPress={() => setIsRegister((prev) => !prev)} style={styles.toggleBtn}>
            <Text style={[styles.toggleText, { color: palette.blue }]}>
              {isRegister
                ? 'Already have an account? Sign In'
                : 'New to BhashaQuest? Create an account'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
    paddingTop: 52,
  },
  themeToggle: {
    alignSelf: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 14,
  },
  themeToggleText: { fontSize: 12, fontWeight: '800' },
  card: {
    borderRadius: 24,
    padding: 22,
    borderWidth: 1.5,
  },
  logoEmoji: { fontSize: 38, textAlign: 'center', marginBottom: 4 },
  brand: {
    fontSize: 30,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  tagline: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4,
  },
  langStrip: {
    marginTop: 12,
    marginBottom: 20,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  langStripText: {
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 5,
    marginLeft: 2,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    marginBottom: 12,
  },
  passwordWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 64,
  },
  eyeBtn: {
    position: 'absolute',
    right: 14,
    top: 13,
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  eyeText: { fontSize: 13, fontWeight: '800' },
  hint: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: -4,
    marginBottom: 12,
  },
  primaryBtn: {
    borderBottomWidth: 4,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryBtnText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  slowText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 10,
  },
  toggleBtn: {
    marginTop: 16,
    alignItems: 'center',
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
