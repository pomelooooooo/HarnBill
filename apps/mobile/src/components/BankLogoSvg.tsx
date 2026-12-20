import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import {
  Beer,
  Car,
  Coffee,
  Droplets,
  Home,
  Plane,
  ShoppingBag,
  Tv,
  Utensils,
  Wifi,
  Zap,
} from 'lucide-react-native';
import type {
  BillCategoryId,
  ChannelLogoCode,
  RecurringServiceId,
  ThaiBankCode,
} from '@harnbill/core';
import { isThaiBankCode } from '@harnbill/core';

const BANK_LOGOS: Record<ThaiBankCode, ImageSourcePropType> = {
  KBANK: require('../../assets/logos/kbank.png'),
  SCB: require('../../assets/logos/scb.png'),
  MAKE: require('../../assets/logos/make.png'),
  KTB: require('../../assets/logos/ktb.png'),
  BAY: require('../../assets/logos/bay.png'),
  BBL: require('../../assets/logos/bbl.png'),
  TTB: require('../../assets/logos/ttb.png'),
  GSB: require('../../assets/logos/gsb.png'),
  TRUEMONEY: require('../../assets/logos/truemoney.png'),
};

const PROMPTPAY_LOGO: ImageSourcePropType = require('../../assets/logos/promptpay.png');
const NETFLIX_LOGO: ImageSourcePropType = require('../../assets/logos/netflix.png');
const SPOTIFY_LOGO: ImageSourcePropType = require('../../assets/logos/spotify.png');
const YOUTUBE_LOGO: ImageSourcePropType = require('../../assets/logos/youtube.png');

export function BankLogoSvg({
  code,
  size = 38,
}: {
  code: ChannelLogoCode;
  size?: number;
}) {
  if (code === 'PROMPTPAY' || !isThaiBankCode(code)) {
    return <PromptPayLogoImage size={size} />;
  }
  const radius = Math.round(size * 0.26);
  return (
    <Image
      source={BANK_LOGOS[code]}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
      }}
      resizeMode="cover"
    />
  );
}

export function PromptPayLogoImage({
  size = 28,
}: {
  size?: number;
}) {
  return (
    <Image
      source={PROMPTPAY_LOGO}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.22),
      }}
      resizeMode="contain"
    />
  );
}

export function CategoryIconNative({
  categoryId,
  color = '#475569',
  size = 18,
}: {
  categoryId: BillCategoryId;
  color?: string;
  size?: number;
}) {
  switch (categoryId) {
    case 'food':
      return <Utensils size={size} color={color} />;
    case 'cafe':
      return <Coffee size={size} color={color} />;
    case 'party':
      return <Beer size={size} color={color} />;
    case 'transport':
      return <Car size={size} color={color} />;
    case 'home':
      return <Home size={size} color={color} />;
    case 'subscription':
      return <Tv size={size} color={color} />;
    case 'trip':
      return <Plane size={size} color={color} />;
    default:
      return <ShoppingBag size={size} color={color} />;
  }
}

export function ServiceLogoNative({
  serviceId,
  brandColor,
  size = 36,
}: {
  serviceId: RecurringServiceId;
  brandColor: string;
  size?: number;
}) {
  const radius = Math.round(size * 0.26);

  if (serviceId === 'netflix') {
    return (
      <Image
        source={NETFLIX_LOGO}
        style={{ width: size, height: size, borderRadius: radius }}
        resizeMode="cover"
      />
    );
  }
  if (serviceId === 'spotify') {
    return (
      <Image
        source={SPOTIFY_LOGO}
        style={{ width: size, height: size, borderRadius: radius }}
        resizeMode="cover"
      />
    );
  }
  if (serviceId === 'youtube') {
    return (
      <Image
        source={YOUTUBE_LOGO}
        style={{ width: size, height: size, borderRadius: radius }}
        resizeMode="cover"
      />
    );
  }
  if (serviceId === 'icloud') {
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Rect width="64" height="64" rx="16" fill="#007AFF" />
        <Path
          d="M22 42h21a8 8 0 0 0 1.4-15.8A11 11 0 0 0 23 24a9 9 0 0 0-1 18Z"
          fill="#FFFFFF"
        />
      </Svg>
    );
  }

  const iconSize = Math.round(size * 0.52);
  return (
    <View
      style={[
        styles.serviceBadge,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: brandColor,
        },
      ]}
    >
      {serviceId === 'rent' && <Home size={iconSize} color="#FFFFFF" />}
      {serviceId === 'electricity' && <Zap size={iconSize} color="#FFFFFF" />}
      {serviceId === 'water' && <Droplets size={iconSize} color="#FFFFFF" />}
      {serviceId === 'internet' && <Wifi size={iconSize} color="#FFFFFF" />}
    </View>
  );
}

const styles = StyleSheet.create({
  serviceBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
