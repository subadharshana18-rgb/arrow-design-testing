export type LegalSection = {
  heading: string;
  paragraphs: string[];
};

export const LEGAL_UPDATED = '4 October 2026';

export const termsOfService: LegalSection[] = [
  {
    heading: 'Agreement',
    paragraphs: [
      'Dual Dart: Multiplayer Arrow is a puzzle game. These terms cover the Dual Dart: Multiplayer Arrow app and website.',
      'Creating an account, playing as a guest, or continuing to play means you accept these terms and the Privacy Policy.',
    ],
  },
  {
    heading: 'The game',
    paragraphs: [
      'You can play solo levels, a daily puzzle, and online matches with another player.',
      'Boards, levels, coins, hints, and other features can change when the game is updated.',
    ],
  },
  {
    heading: 'Accounts and guests',
    paragraphs: [
      'An account is a username, email, and password stored on the device where you create it. A forgotten password cannot be emailed. Create a new account on that device if you cannot sign in.',
      'A username is 6 to 20 characters. Letters, numbers, and underscores are allowed. If another account already has that username, choose a different one.',
      'A guest receives a guest ID on that device. You can change the username shown in the game. The first username stays on record, and a later one is stored as the username you chose to show.',
      'You are responsible for the phone or browser you play on.',
      'Delete account in Settings removes that account from this device, ends the session, and clears the play data stored with it. This cannot be undone on the device.',
    ],
  },
  {
    heading: 'Coins and hints',
    paragraphs: [
      'Coins and hints are part of the game. They have no cash value, cannot be sold, and cannot be redeemed outside Dual Dart: Multiplayer Arrow.',
      'A new account and a first-time guest each receive a starting coin balance once. Daily play, streaks, and matches can add or remove coins. Online play spends coins before the match begins. Without enough coins, that match cannot start.',
      'Signing out leaves the coin balance in place. Delete account clears the play data stored with that account.',
    ],
  },
  {
    heading: 'Online play',
    paragraphs: [
      'An online match connects you with another player. Each player spends the entry amount. The winner receives the match payout. A draw returns the entry to each player. Leaving a match can count as a loss.',
      'Play fairly. Do not cheat, disrupt a match, or harass another player.',
    ],
  },
  {
    heading: 'Acceptable use',
    paragraphs: [
      'Do not misuse the game, try to break it, or interfere with another player’s game.',
      'Do not use a name that is abusive or that pretends to be someone else.',
    ],
  },
  {
    heading: 'Your progress',
    paragraphs: [
      'Level progress, stars, streaks, coins, and daily puzzles are kept on this device for each account separately. A new account starts with a new game. Signing out does not give that game to the next account. Delete account clears that account’s game. Uninstalling the app, or clearing site data in a browser, can remove them.',
      'Dual Dart: Multiplayer Arrow does not promise that progress on a device can be restored.',
    ],
  },
  {
    heading: 'The service',
    paragraphs: [
      'Dual Dart: Multiplayer Arrow is provided as it is. Online play needs a connection to the game server and may be unavailable. The game can be updated, paused, or stopped.',
    ],
  },
  {
    heading: 'Changes',
    paragraphs: [
      'These terms can be updated. The date at the top of this page is the latest version. Continuing to play after an update means you accept the new terms.',
    ],
  },
  {
    heading: 'Contact',
    paragraphs: [
      'Questions about these terms can be sent to contact@sharedboxchess.com.',
    ],
  },
];

export const privacyPolicy: LegalSection[] = [
  {
    heading: 'Overview',
    paragraphs: [
      'This policy explains what Dual Dart: Multiplayer Arrow stores when you play.',
      'On mobile, the game may show ads through Google AdMob. It may use Meta (Facebook) App Events to measure installs from advertising campaigns. Play information is not sold.',
    ],
  },
  {
    heading: 'Information on your device',
    paragraphs: [
      'When you create an account, the device stores your username, email, and a salted hash of your password. The password itself is not stored. A username is 6 to 20 characters and can use letters, numbers, and underscores.',
      'If you continue with Google, Google shares your name and email with Dual Dart: Multiplayer Arrow. Those are used to open the account on this device. Dual Dart: Multiplayer Arrow does not receive your Google password.',
      'A guest stores a guest ID. After you change a guest name, the game shows the new name.',
      'The game also stores play data on the device: level, stars, coins, hints, streak, daily puzzle days, theme, and the sound, haptics, colour, and reminder settings.',
      'On a phone this stays in the device secure store. On the website it stays in the browser’s local storage.',
    ],
  },
  {
    heading: 'Information sent for online play',
    paragraphs: [
      'While you play online, the game sends what the match needs to the game server: your display name, the room, and the moves in that match. A live room is kept while the match runs.',
      'A watch link lets other players view the live match without making moves. If you choose “Notify me when it starts,” the app sends your Expo push token and the room to the game server. The server keeps that subscription until the match starts or the room closes, then sends one alert through Expo Push Service. Expo and the Apple or Google notification services process the token and alert to deliver it. You can decline alerts or turn them off in your device settings.',
      'Signing in also sends the account id, username, email, and password hash to the game server so the account can be managed. The password itself is not stored there.',
      'If you edit your name, the new name can be sent to the game server. The first name you chose stays on record, and the edited name is stored separately.',
    ],
  },
  {
    heading: 'How the information is used',
    paragraphs: [
      'The information is used to sign you in, show your name, save your progress, run coins and streaks, play online matches, and deliver match-start alerts you requested.',
    ],
  },
  {
    heading: 'How long it stays',
    paragraphs: [
      'On-device information stays until you delete the account, clear the browser storage, or uninstall the app.',
      'A live-match push token is removed after its one-time alert is sent, when the room closes, or when the game server restarts and clears inactive rooms.',
      'Delete account in Settings removes the account and the play data stored on this device. Sign out ends the session and leaves the account on the device.',
      'What Delete account removes, on the device and on the game server, is explained at https://arrow.sharedboxchess.com/delete-account.',
    ],
  },
  {
    heading: 'Children',
    paragraphs: [
      'Dual Dart: Multiplayer Arrow is a puzzle game for a general audience. If you are under the age required where you live to agree to these terms, review them with a parent or guardian before creating an account.',
    ],
  },
  {
    heading: 'Changes',
    paragraphs: [
      'This policy can be updated. The date at the top of this page is the latest version.',
    ],
  },
  {
    heading: 'Contact',
    paragraphs: [
      'Privacy questions can be sent to contact@sharedboxchess.com.',
      'To remove an account from a device, use Delete account in Settings. The steps and the result are on https://arrow.sharedboxchess.com/delete-account.',
    ],
  },
];

export const deleteAccountPage: LegalSection[] = [
  {
    heading: 'Where to delete',
    paragraphs: [
      'Open Dual Dart: Multiplayer Arrow on the phone or at the website, then sign in.',
      'Go to Settings and tap Delete account. A prompt asks if you are sure. Delete removes the account. Cancel leaves it in place.',
    ],
  },
  {
    heading: 'Removed on this device',
    paragraphs: [
      'The account is removed from this phone or this browser. That includes the username, email, and the stored password hash. The password itself was never saved.',
      'A guest ID is removed in the same way.',
      'You are signed out. The deletion cannot be undone on this device. To play again, create a new account or play as a new guest.',
    ],
  },
  {
    heading: 'Play data that is cleared',
    paragraphs: [
      'Delete account also clears the play data stored with that account on this device: level, stars, coins, hints, streak, daily puzzle record, theme, and the sound, haptics, colour, and reminder settings.',
      'Sign out is different. Sign out ends the session and leaves the account and the play data on the device.',
    ],
  },
  {
    heading: 'What changes on the game server',
    paragraphs: [
      'The username is released, so another player can choose it. The name stored for that account on the game server is cleared.',
      'The email and password hash already sent for sign-in can remain on the game server. Past matches can still show the name that was used in that match.',
      'To ask for that remaining server record to be removed, email contact@sharedboxchess.com from the address on the account.',
      'If the game server cannot be reached, the account is still deleted on this device.',
    ],
  },
];
