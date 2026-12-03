/** @type {import('tailwindcss').Config} */
const plugin = require('tailwindcss/plugin');
const tokens = require('./design/tokens.json').roles;

// The pages are written with Tailwind's dark-theme classes: bg-slate-950,
// text-slate-300, text-violet-400. Those names are kept, but each one is
// pointed at a role in the shared BioLang design (design/tokens.json), so the
// whole site takes its colours from the same place as the registry, the
// studio and the workbench, and follows light and dark without a second list
// of overrides.
//
// design/build.mjs holds the contrast rule for the roles themselves;
// scripts/check-contrast.cjs measures the rendered pages.

const triplet = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};
const role = (name) => `rgb(var(--bl-${name}-rgb) / <alpha-value>)`;
const fixed = (hex) => `rgb(${triplet(hex)} / <alpha-value>)`;
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const each = (shades, pick) => Object.fromEntries(shades.map((shade) => [shade, pick(shade)]));

// Neutrals. The slate scale is read three ways, as the pages use it.
const surface = each(SHADES, (n) => role(n >= 950 ? 'bg' : n >= 900 ? 'panel' : n >= 800 ? 'panel-soft' : n >= 700 ? 'border' : n >= 600 ? 'border-strong' : n >= 400 ? 'muted' : n >= 300 ? 'dim' : 'text'));
const border = each(SHADES, (n) => role(n >= 700 ? 'border' : 'border-strong'));
// 700 and darker are written for text on a bright fill, so they stay dark.
const text = each(SHADES, (n) => (n >= 700 ? fixed(tokens.text.light) : role(n >= 500 ? 'muted' : n >= 400 ? 'dim' : 'text')));

// Every Tailwind hue the pages use belongs to one of five roles: the brand
// violet, or one of the four chromatogram colours.
const HUES = {
  violet: 'accent', purple: 'accent', indigo: 'accent', fuchsia: 'accent', pink: 'accent',
  emerald: 'green', green: 'green', teal: 'green', lime: 'green',
  cyan: 'blue', sky: 'blue', blue: 'blue',
  amber: 'amber', yellow: 'amber', orange: 'amber', stone: 'amber',
  red: 'red', rose: 'red',
};
// A solid fill carries a white label in both modes, so it uses the role's
// darker (light-mode) value in both. A tinted form (bg-emerald-500/10) is a
// chip or callout behind text of the same hue, so it is the role's soft
// surface (fainter for the faintest tints), which the shared design pairs
// with that text.
const channels = (name) => (name === 'accent' ? 'var(--bl-accent-solid-rgb)' : triplet(tokens[name].light));
const solid = (name) => ({ opacityValue }) =>
  opacityValue !== undefined && !String(opacityValue).startsWith('var(') && Number(opacityValue) < 0.8
    ? `rgb(var(--bl-${name}-soft-rgb) / ${Math.min(1, Number(opacityValue) * 5)})`
    : `rgb(${channels(name)} / ${opacityValue === undefined ? 1 : opacityValue})`;
const hueText = {}, hueBg = {}, hueBorder = {};
for (const [hue, name] of Object.entries(HUES)) {
  hueText[hue] = each(SHADES, () => role(name));
  hueBg[hue] = each(SHADES, (n) => (n >= 800 || n <= 200 ? role(`${name}-soft`) : solid(name)));
  hueBorder[hue] = each(SHADES, () => role(name));
}

// Styles written inside individual pages read the colours as bare channels:
// rgb(var(--s-900) / 0.9), var(--t-violet-400). Those names are kept as
// aliases of the same roles.
const neutralRole = {
  s: (n) => (n >= 950 ? 'bg' : n >= 900 ? 'panel' : n >= 800 ? 'panel-soft' : n >= 700 ? 'border' : n >= 600 ? 'border-strong' : n >= 400 ? 'muted' : n >= 300 ? 'dim' : 'text'),
  b: (n) => (n >= 700 ? 'border' : 'border-strong'),
  t: (n) => (n >= 500 ? 'muted' : n >= 400 ? 'dim' : 'text'),
};
const aliases = { '--t-white': 'var(--bl-text-rgb)' };
for (const shade of SHADES) {
  for (const kind of ['s', 'b', 't']) aliases[`--${kind}-${shade}`] = `var(--bl-${neutralRole[kind](shade)}-rgb)`;
  for (const kind of ['t-700', 't-800', 't-900', 't-950']) aliases[`--${kind}`] = triplet(tokens.text.light);
}
for (const [hue, name] of Object.entries(HUES)) {
  for (const shade of SHADES) {
    aliases[`--t-${hue}-${shade}`] = `var(--bl-${name}-rgb)`;
    aliases[`--b-${hue}-${shade}`] = `var(--bl-${name}-rgb)`;
    aliases[`--s-${hue}-${shade}`] = `var(--bl-${name}-soft-rgb)`;
  }
}

// `text-white` means "strong text" on a page surface, where it has to follow
// the mode; on a solid fill it stays white.
const SOLID_FILL = Object.keys(HUES).flatMap((hue) => [300, 400, 500, 600, 700].map((shade) => `${hue}-${shade}`));

module.exports = {
  content: [
    './*.html',
    './notebook/**/*.html',
    './js/**/*.js',
    './docs/**/*.html',
    './src/**/*.astro',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      maxWidth: {
        '8xl': '90rem',
      },
      fontFamily: {
        sans: ['var(--bl-font-text)'],
        mono: ['var(--bl-font-code)'],
      },
      colors: { slate: surface, gray: surface, zinc: surface },
      backgroundColor: hueBg,
          borderColor: { slate: border, gray: border, zinc: border, ...hueBorder },
      divideColor: { slate: border },
      ringColor: { slate: border, ...hueBorder },
      textColor: { white: 'rgb(var(--t-white) / <alpha-value>)', slate: text, gray: text, zinc: text, ...hueText },
      placeholderColor: { slate: text },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': aliases,
        // The class itself and its near-opaque forms (bg-emerald-600/90).
        [SOLID_FILL.flatMap((c) => [`[class~="bg-${c}"]`, `[class*="bg-${c}/9"]`, `[class*="bg-${c}/8"]`]).join(', ')]: { '--t-white': '255 255 255' },
      });
    }),
  ],
};
