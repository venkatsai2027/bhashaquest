import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ShopCatalogResponse, ShopItem } from '../types';

export const ShopScreen: React.FC = () => {
  const { refreshProfile } = useAuth();
  const { palette } = useTheme();
  const [catalog, setCatalog] = useState<ShopCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [buyingId, setBuyingId] = useState<string | null>(null);

  const loadShop = useCallback(async () => {
    try {
      const { data } = await apiClient.get<ShopCatalogResponse>('/shop/catalog');
      setCatalog(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadShop();
    }, [loadShop])
  );

  const handleBuy = async (item: ShopItem) => {
    setBuyingId(item.id);
    try {
      const { data } = await apiClient.post('/shop/buy', { itemId: item.id });
      Alert.alert('Purchased! 🎉', data.message);
      await Promise.all([loadShop(), refreshProfile()]);
    } catch (err: any) {
      Alert.alert('Cannot purchase', err?.response?.data?.error || 'Please try again.');
    } finally {
      setBuyingId(null);
    }
  };

  if (loading || !catalog) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.content}
    >
      <View
        style={[
          styles.balanceCard,
          { backgroundColor: palette.infoBg, borderColor: palette.infoBorder },
        ]}
      >
        <Text style={[styles.balanceLabel, { color: palette.blue }]}>YOUR GEM BALANCE</Text>
        <Text style={[styles.balanceVal, { color: palette.textPrimary }]}>💎 {catalog.gems}</Text>
        <View style={styles.statusRow}>
          <Text
            style={[
              styles.statusPill,
              { backgroundColor: palette.surface, color: palette.textPrimary },
            ]}
          >
            ❤️ {catalog.hearts}/{catalog.maxHearts}
          </Text>
          <Text
            style={[
              styles.statusPill,
              { backgroundColor: palette.surface, color: palette.textPrimary },
            ]}
          >
            🧊 {catalog.streakFreezes}/2 Freezes
          </Text>
          {catalog.xpBoostActive ? (
            <Text
              style={[
                styles.statusPill,
                { backgroundColor: palette.warningBg, color: palette.gold },
              ]}
            >
              ⚡ 2x XP Active!
            </Text>
          ) : null}
        </View>
      </View>

      {catalog.items.map((item) => {
        const canAfford = catalog.gems >= item.costGems;
        const isBuying = buyingId === item.id;
        return (
          <View
            key={item.id}
            style={[
              styles.itemCard,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
          >
            <Text style={styles.itemIcon}>{item.icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: palette.textPrimary }]}>{item.name}</Text>
              <Text style={[styles.itemDesc, { color: palette.textSecondary }]}>
                {item.description}
              </Text>
            </View>
            <Pressable
              disabled={!canAfford || isBuying}
              onPress={() => handleBuy(item)}
              style={[
                styles.buyBtn,
                {
                  backgroundColor: canAfford ? palette.primary : palette.locked,
                  borderBottomColor: canAfford ? palette.primaryDark : palette.lockedDark,
                },
              ]}
            >
              <Text style={styles.buyBtnText}>{isBuying ? '...' : `💎 ${item.costGems}`}</Text>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 16, gap: 14 },
  balanceCard: { borderRadius: 22, padding: 20, alignItems: 'center', borderWidth: 1.5 },
  balanceLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  balanceVal: { fontSize: 34, fontWeight: '900', marginTop: 4 },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, justifyContent: 'center' },
  statusPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, fontSize: 12, fontWeight: '800', overflow: 'hidden' },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    gap: 12,
  },
  itemIcon: { fontSize: 32 },
  itemTitle: { fontSize: 15, fontWeight: '900' },
  itemDesc: { fontSize: 12, marginTop: 3 },
  buyBtn: { borderBottomWidth: 3, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  buyBtnText: { color: '#FFF', fontWeight: '900', fontSize: 13 },
});
