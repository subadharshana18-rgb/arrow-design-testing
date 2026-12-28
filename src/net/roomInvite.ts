import * as Linking from 'expo-linking';
import { Share } from 'react-native';

export function shareRoomInvite(code: string) {
  const inviteUrl = Linking.createURL('online', {
    queryParams: { code: code.toUpperCase() },
  });

  return Share.share(
    {
      title: 'Join my Arrow Rush room',
      message: `Join my Arrow Rush multiplayer room. Room code: ${code.toUpperCase()}\n${inviteUrl}`,
      url: inviteUrl,
    },
    { dialogTitle: 'Share room invite' },
  );
}

export function shareRoomWatchLink(code: string) {
  const watchUrl = Linking.createURL('watch', {
    queryParams: { code: code.toUpperCase() },
  });

  return Share.share(
    {
      title: 'Watch my Dual Dart match',
      message: `Watch my Arrow Rush multiplayer match.\n${watchUrl}`,
      url: watchUrl,
    },
    { dialogTitle: 'Share live watch link' },
  );
}

const PLAY_STORE_APP_URL =
  'https://play.google.com/store/apps/details?id=com.dualdartmultiplayerarrow.app';

export function shareReferralInvite(
  code: string,
  referrerRewardCoins = 500,
  refereeRewardCoins = 100,
) {
  const normalized = code.trim().toUpperCase();

  return Share.share(
    {
      title: 'Invite & Earn on Dual Dart',
      message: `Play Dual Dart: Multiplayer Arrow with me!\nShare ID: ${normalized}\nApp Link: ${PLAY_STORE_APP_URL}\n\nUse my Share ID to get ${refereeRewardCoins} coins after your first game (I get ${referrerRewardCoins} coins too)!`,
      url: PLAY_STORE_APP_URL,
    },
    { dialogTitle: 'Share referral code' },
  );
}
