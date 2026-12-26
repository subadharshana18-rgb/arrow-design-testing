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

export function shareReferralInvite(code: string, rewardCoins = 100) {
  const normalized = code.trim().toUpperCase();
  const inviteUrl = Linking.createURL('signup', {
    queryParams: { ref: normalized },
  });

  return Share.share(
    {
      title: 'Invite & Earn on Dual Dart',
      message: `Play Dual Dart with me! Use my referral code ${normalized} and we both earn ${rewardCoins} free coins after your first game.\n${inviteUrl}`,
      url: inviteUrl,
    },
    { dialogTitle: 'Share referral code' },
  );
}
