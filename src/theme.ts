export const colors = {
  bg: '#F6F3EC',
  /** Arrow ink on the board. The board reads this directly. */
  ink: '#16161A',
  text: '#16161A',
  muted: '#8D8A82',
  card: '#FFFDF8',
  line: '#E9E5DA',
  accent: '#FF5A3C',
  accentInk: '#FFFDF8',
  /** Hint color on the board. The board reads this directly. */
  teal: '#1F6F5B',
  blue: '#8EBEFF',
  rocket: '#3D8BFF',
  red: '#D0122D',
  danger: '#FF8B7A',
  dot: '#E4DCD0',
  win: '#14352C',
  mint: '#9BE7CB',
};

export const EMOJIS = ['🚀', '🐯', '👑', '🐸', '🦊', '🐼'] as const;
export const REACTIONS = ['🔥', '😱', '👏', '🚀', '😂', '💀'] as const;
export const MOVE_SECONDS = [0, 8, 12] as const;

export type Seat = 1 | 2;
export type WinReason = 'rocket' | 'clear' | 'hearts' | 'stuck' | 'leave' | 'draw';

/** Solo levels — blocked tap costs one heart. */
export const SOLO_HEARTS = 3;
/** 1v1 Battle & Speed Race — five wrong taps before heart loss ends the run. */
export const MULTIPLAYER_HEARTS = 5;
export type MatchMode = 'rocket' | 'rocket3' | 'duel';
