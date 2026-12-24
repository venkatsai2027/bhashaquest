import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { getAvatarSource } from '../utils/shinobiRank';

interface Props {
  avatarKey?: string;
  avatarUrl?: string | null;
  size?: number;
  borderColor?: string;
}

export const AvatarView: React.FC<Props> = ({
  avatarKey,
  avatarUrl,
  size = 56,
  borderColor = '#E65100',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const useRemote = Boolean(avatarUrl && avatarUrl.startsWith('https://') && !imgFailed);

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor,
        },
      ]}
    >
      <Image
        source={useRemote ? { uri: avatarUrl! } : getAvatarSource(avatarKey)}
        style={{ width: size - 4, height: size - 4, borderRadius: (size - 4) / 2 }}
        resizeMode="cover"
        onError={() => setImgFailed(true)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 2.5,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0F172A',
  },
});
