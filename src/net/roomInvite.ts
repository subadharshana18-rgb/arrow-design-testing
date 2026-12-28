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

export function shareReferralInvite(code: string, rewardCoins = 100) {
  const normalized = code.trim().toUpperCase();

  return Share.share(
    {
      title: 'Invite & Earn on Dual Dart',
      message: `Play Dual Dart: Multiplayer Arrow with me!\nDownload the app:\n${PLAY_STORE_APP_URL}\n\nUse my referral code: ${normalized}\nWe both earn ${rewardCoins} free coins after your first game!`,
      url: PLAY_STORE_APP_URL,
    },
    { dialogTitle: 'Share referral code' },
  );
}
