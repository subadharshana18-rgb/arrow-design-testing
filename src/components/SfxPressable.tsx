import { Platform, Pressable, type PressableProps } from 'react-native';

import { playSfx, type SfxName } from '../audio/sfx';

type Props = PressableProps & {
  /** `click` for primary actions, `option` for tabs/toggles/menus. */
  sfx?: SfxName | 'none';
};

/** Pressable that plays a retro UI blip unless `sfx="none"`. */
export function SfxPressable({ sfx = 'click', onPress, style, disabled, ...rest }: Props) {
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      style={(state) => {
        const resolved = typeof style === 'function' ? style(state) : style;
        if (Platform.OS !== 'web' || disabled) return resolved;
        return [resolved, { cursor: 'pointer' as const }];
      }}
      onPress={(event) => {
        onPress?.(event);
        if (sfx !== 'none') playSfx(sfx);
      }}
    />
  );
}
