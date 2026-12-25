import { useEffect, useRef } from 'react';
import { Alert, AppState, AppStateStatus } from 'react-native';
import * as Updates from 'expo-updates';

/**
 * Checks for Expo EAS over-the-air updates on launch and when returning to foreground.
 * Downloads silently and prompts the user with an in-app "Update Ready" restart alert.
 */
export function useOtaUpdates() {
  const checkingRef = useRef(false);
  const promptedRef = useRef(false);

  const checkForUpdate = async () => {
    if (__DEV__ || !Updates.isEnabled || checkingRef.current || promptedRef.current) {
      return;
    }
    checkingRef.current = true;
    try {
      const update = await Updates.checkForUpdateAsync();
      if (!update.isAvailable) return;

      const result = await Updates.fetchUpdateAsync();
      if (result.isNew) {
        promptedRef.current = true;
        Alert.alert(
          'Update Ready ✨',
          'A new version of BhashaQuest has been downloaded. Restart now to apply the latest improvements?',
          [
            {
              text: 'Later',
              style: 'cancel',
              onPress: () => {
                promptedRef.current = false;
              },
            },
            {
              text: 'Restart Now',
              onPress: () => {
                Updates.reloadAsync().catch(() => {
                  promptedRef.current = false;
                });
              },
            },
          ]
        );
      }
    } catch {
      // Ignore transient network or update check errors silently
    } finally {
      checkingRef.current = false;
    }
  };

  useEffect(() => {
    checkForUpdate();

    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        checkForUpdate();
      }
    });
    return () => sub.remove();
  }, []);
}
