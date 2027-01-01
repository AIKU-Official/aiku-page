import type { KeyboardEvent } from "react";

/**
 * Whether a key only ends the Korean syllable being put together, and so does nothing else:
 * Enter above all. Safari ends the composition first and tells it by the key code alone.
 */
export const isComposing = (event: KeyboardEvent) =>
  event.nativeEvent.isComposing || event.keyCode === 229;
