import type { ComponentRef, RefObject } from 'react';
import { Alert, Linking, Platform, type View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as MediaLibrary from 'expo-media-library';
import { captureRef } from 'react-native-view-shot';
import {
  buildBankLaunchTarget,
  satangToBahtString,
  type ThaiBankCode,
} from '@harnbill/core';

export interface OneTapPayOptions {
  qrViewRef: RefObject<ComponentRef<typeof View> | null>;
  bankCode: ThaiBankCode;
  amountSatang: number;
  promptPayTarget: string;
}

export interface OneTapPayResult {
  savedToPhotos: boolean;
  copiedText: string;
  openedBankApp: boolean;
  scanGuideTh: string;
}

/**
 * Execute Native 1-Tap Pay Flow:
 * 1. Capture PromptPay QR view as PNG via react-native-view-shot
 * 2. Save PNG to Photos via expo-media-library
 * 3. Copy amount & PromptPay target via expo-clipboard
 * 4. Open Thai banking app via Linking using @harnbill/core buildBankLaunchTarget
 */
export async function executeOneTapPay(
  options: OneTapPayOptions,
): Promise<OneTapPayResult> {
  const { qrViewRef, bankCode, amountSatang, promptPayTarget } = options;
  const platform =
    Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web';
  const target = buildBankLaunchTarget(bankCode, platform);

  let savedToPhotos = false;

  // 1 & 2. Capture QR view and save to Photos
  if (qrViewRef.current) {
    try {
      const uri = await captureRef(qrViewRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });

      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (permission.granted) {
        await MediaLibrary.saveToLibraryAsync(uri);
        savedToPhotos = true;
      }
    } catch {
      // Non-fatal: continue to copy & launch bank app
      savedToPhotos = false;
    }
  }

  // 3. Copy amount (and target fallback info) to clipboard
  const amountText = satangToBahtString(amountSatang);
  await Clipboard.setStringAsync(amountText);

  // 4. Launch Thai bank app with graceful fallback alert
  let openedBankApp = false;
  try {
    const supported = target.primaryUrl
      ? await Linking.canOpenURL(target.primaryUrl)
      : false;
    if (supported) {
      await Linking.openURL(target.primaryUrl);
      openedBankApp = true;
    } else {
      Alert.alert(
        `ไม่สามารถเปิดแอป ${target.bank.nameTh}`,
        `${savedToPhotos ? 'บันทึก QR ลงอัลบั้มรูปแล้ว\n' : ''}คัดลอกยอด ${amountText} บาทแล้ว (PromptPay: ${promptPayTarget})\n\nคำแนะนำ: ${target.scanGuideTh}`,
        [
          { text: 'ปิด', style: 'cancel' },
          ...(target.fallbackUrl.startsWith('https://')
            ? [
                {
                  text:
                    Platform.OS === 'ios' ? 'เปิด App Store' : 'เปิด Play Store',
                  onPress: () => {
                    void Linking.openURL(target.fallbackUrl);
                  },
                },
              ]
            : []),
        ],
      );
    }
  } catch {
    Alert.alert(
      `เปิดแอป ${target.bank.nameTh} ไม่สำเร็จ`,
      `${savedToPhotos ? 'บันทึก QR ลงอัลบั้มรูปแล้ว\n' : ''}คัดลอกยอด ${amountText} บาทแล้ว\n\n${target.scanGuideTh}`,
    );
  }

  return {
    savedToPhotos,
    copiedText: amountText,
    openedBankApp,
    scanGuideTh: target.scanGuideTh,
  };
}
