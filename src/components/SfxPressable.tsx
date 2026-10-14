import { Pressable, type PressableProps } from 'react-native';

import { playSfx, type SfxName } from '../audio/sfx';

type Props = PressableProps & {
  /** `click` for primary actions, `option` for tabs/toggles/menus. */
  sfx?: SfxName | 'none';
};

/** Pressable that plays a retro UI blip unless `sfx="none"`. */
export function SfxPressable({ sfx = 'click', onPress, ...rest }: Props) {
  return (
    <Pressable
      {...rest}
      onPress={(event) => {
        if (sfx !== 'none') playSfx(sfx);
        onPress?.(event);
      }}
    />
  );
}
