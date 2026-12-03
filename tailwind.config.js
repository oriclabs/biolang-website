/** @type {import('tailwindcss').Config} */
const colors = require('tailwindcss/colors');
const plugin = require('tailwindcss/plugin');

// The pages are written with dark-theme classes: bg-slate-950, text-slate-300,
// text-violet-400. Light mode used to be a list of overrides for some of those
// classes, and every class the list missed kept its dark value on a light
// page. The palette itself is theme-aware instead: each colour below is a CSS
// variable with a light and a dark value, so every class, including the
// half-transparent ones, is right in both modes without naming it anywhere.
//
// The values are chosen to meet WCAG AA (4.5:1 for text); the audit in
// scripts/check-contrast.cjs measures the rendered pages against that.

const triplet = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};
const ref = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const s = colors.slate;

// Surfaces and borders. Dark is the slate scale as written; light mirrors it.
const surfaceLight = {
  950: '#ffffff', 900: s[50], 800: s[100], 700: s[200], 600: s[300], 500: s[400],
  400: s[500], 300: s[600], 200: s[700], 100: s[800], 50: s[900],
};
const borderLight = { ...surfaceLight, 800: s[200], 700: s[300], 600: s[400] };

// Text. Muted text is the part that failed in both modes: slate-500 and
// slate-600 on the dark surfaces, and their lightened versions on white.
const textDark = { ...s, 500: '#8b98ad', 600: '#8b98ad' };
const textLight = {
  50: s[900], 100: s[900], 200: s[900], 300: s[700], 400: s[600], 500: s[600], 600: s[600],
  // 700 and darker are written for light surfaces already (text on a bright
  // button), so they are the same in both modes.
  700: s[700], 800: s[800], 900: s[900], 950: s[950],
};

// Accent text. Written as the 200-500 shades, which read on dark and vanish on
// white; in light mode each becomes the 800 shade of the same hue, which also
// holds on the tinted chips (bg-emerald-500/20 and the like).
const HUES = ['violet', 'cyan', 'green', 'emerald', 'amber', 'yellow', 'teal', 'blue', 'orange',
  'fuchsia', 'sky', 'rose', 'red', 'purple', 'pink', 'lime', 'indigo', 'stone'];
const ACCENT_SHADES = [200, 300, 400, 500];

const light = { 't-white': triplet(s[900]) };
const dark = { 't-white': '255 255 255' };
for (const shade of SHADES) {
  light[`s-${shade}`] = triplet(surfaceLight[shade]);
  dark[`s-${shade}`] = triplet(s[shade]);
  light[`b-${shade}`] = triplet(borderLight[shade]);
  dark[`b-${shade}`] = triplet(s[shade]);
  light[`t-${shade}`] = triplet(textLight[shade]);
  dark[`t-${shade}`] = triplet(textDark[shade]);
}
const accentText = {};
for (const hue of HUES) {
  accentText[hue] = {};
  for (const shade of ACCENT_SHADES) {
    light[`t-${hue}-${shade}`] = triplet(colors[hue][800]);
    dark[`t-${hue}-${shade}`] = triplet(colors[hue][shade]);
    accentText[hue][shade] = ref(`t-${hue}-${shade}`);
  }
}
const scale = (prefix) => Object.fromEntries(SHADES.map((shade) => [shade, ref(`${prefix}-${shade}`)]));
// Dark tints behind callouts (bg-emerald-900/20, border-emerald-800/50) turn
// grey on white; in light mode they use the pale end of the same hue.
const tintBg = {}; const tintBorder = {};
for (const hue of HUES) {
  light[`s-${hue}-900`] = triplet(colors[hue][200]); dark[`s-${hue}-900`] = triplet(colors[hue][900]);
  light[`b-${hue}-800`] = triplet(colors[hue][300]); dark[`b-${hue}-800`] = triplet(colors[hue][800]);
  tintBg[hue] = { 900: ref(`s-${hue}-900`) }; tintBorder[hue] = { 800: ref(`b-${hue}-800`) };
}
const asVars = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [`--${k}`, v]));

// A label on a solid colour stays white in light mode: `text-white` means
// "strong text" everywhere else, where it has to turn dark.
const SOLID = ['violet-500', 'violet-600', 'violet-700', 'emerald-600', 'emerald-700', 'cyan-600', 'cyan-700',
  'teal-600', 'fuchsia-600', 'fuchsia-500', 'red-500', 'red-600', 'yellow-600', 'yellow-700', 'blue-600', 'indigo-600'];

module.exports = {
  content: [
    './*.html',
    './notebook/**/*.html',
    './js/**/*.js',
    './docs/**/*.html',
    './components/**/*.html',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      maxWidth: {
        '8xl': '90rem',
      },
      colors: { slate: scale('s') },
      // White labels sit on these, at rest (600) and on hover (500); the stock
      // shades give under 4.5:1, so both use the 700 shade.
      backgroundColor: {
        ...tintBg,
        emerald: { ...tintBg.emerald, 600: colors.emerald[700], 500: colors.emerald[700] },
        cyan: { ...tintBg.cyan, 600: colors.cyan[700], 500: colors.cyan[700] },
        teal: { ...tintBg.teal, 600: colors.teal[700], 500: colors.teal[700] },
        violet: { ...tintBg.violet, 500: colors.violet[600] },
      },
      borderColor: { slate: scale('b'), ...tintBorder },
      divideColor: { slate: scale('b') },
      ringColor: { slate: scale('b') },
      textColor: { white: ref('t-white'), slate: scale('t'), ...accentText },
      placeholderColor: { slate: scale('t') },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': asVars(light),
        'html.dark': asVars(dark),
        // Matches the class itself and its near-opaque forms (bg-emerald-600/90).
        [SOLID.flatMap((c) => [`html:not(.dark) [class~="bg-${c}"]`, `html:not(.dark) [class*="bg-${c}/9"]`, `html:not(.dark) [class*="bg-${c}/8"]`]).join(', ')]: { '--t-white': '255 255 255' },
      });
    }),
  ],
};
