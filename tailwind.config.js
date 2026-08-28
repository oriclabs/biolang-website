/** @type {import('tailwindcss').Config} */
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
    },
  },
  plugins: [],
}
