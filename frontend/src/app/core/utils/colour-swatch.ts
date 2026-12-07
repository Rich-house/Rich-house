/** Display swatches for common garment colour names. Unknown names fall back to a text chip. */
const SWATCHES: Record<string, string> = {
  black: '#1c1c1c',
  white: '#f7f7f5',
  ivory: '#efe8d8',
  ecru: '#e4dbc6',
  cream: '#eee3cc',
  beige: '#d8c7a8',
  stone: '#c9bfae',
  sand: '#d6c6a5',
  taupe: '#8f8174',
  camel: '#b08a5a',
  'camel brown': '#8f6a44',
  brown: '#6b4a32',
  mocha: '#6f5546',
  tobacco: '#7a5534',
  chocolate: '#4a3226',
  grey: '#8e8e8c',
  gray: '#8e8e8c',
  'light grey': '#c4c4c0',
  'heather grey': '#a6a5a1',
  'slate grey': '#6a7178',
  graphite: '#474747',
  charcoal: '#36383a',
  navy: '#25304a',
  blue: '#3f5f8a',
  'blue marl': '#5d7594',
  sage: '#9aa58b',
  olive: '#6b6a45',
  green: '#4f6b4f',
  pistachio: '#b9c49a',
  burgundy: '#6d2633',
  plum: '#5c3a4f',
  mauve: '#9c7f8b',
  'dusty rose': '#c49a98',
  mustard: '#c4993a',
  'mustard marl': '#b7924a',
  red: '#9a2f2a',
};

/** CSS background for a colour name; compound names ("Charcoal / Sage") become a split swatch. */
export const colourSwatch = (name: string | null | undefined): string | null => {
  const parts = (name ?? '')
    .split('/')
    .map((part) => SWATCHES[part.trim().toLowerCase()])
    .filter((value): value is string => !!value);

  if (parts.length === 0) {
    return null;
  }

  return parts.length === 1
    ? parts[0]
    : `linear-gradient(135deg, ${parts[0]} 0 50%, ${parts[1]} 50% 100%)`;
};
