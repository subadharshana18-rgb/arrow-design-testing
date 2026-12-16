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
