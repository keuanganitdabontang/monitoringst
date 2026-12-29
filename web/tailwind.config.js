/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#091A2B',
          900: '#0F2942',
          800: '#163A5C',
          700: '#1F4E79',
          100: '#E6EEF6',
          50: '#F2F6FA',
        },
        maritime: {
          600: '#0E6BA8',
          700: '#0A5587',
          50: '#EDF6FC',
        },
        overlap: {
          700: '#9B1C1C',
          600: '#C81E1E',
          200: '#FECACA',
          100: '#FEE2E2',
          50: '#FEF2F2',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
