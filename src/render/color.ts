import { Color } from 'three';

/** Palette entry from a 0xRRGGBB number, converted to the linear space the lighting works in. */
export const hex = (value: number): Color => new Color(value);
