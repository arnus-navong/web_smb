/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './*.html',
    './assets/*.js'
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#071426',
          900: '#0D213D',
          800: '#143157',
          700: '#1D4273',
          600: '#27538C'
        },
        steel: {
          700: '#244A6B',
          600: '#2F5B82',
          500: '#467395',
          400: '#6592B4',
          300: '#92B5D0',
          200: '#C5DAEA',
          100: '#E8F0F7',
          50: '#F3F7FB'
        }
      },
      fontFamily: {
        sans: ['"IBM Plex Sans Thai"', '"Plus Jakarta Sans"', 'sans-serif']
      }
    }
  },
  plugins: []
};
