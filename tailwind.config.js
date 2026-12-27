/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        mintos: {
          bg: '#05080F',
          card: '#0B1220',
          border: '#1E3A5F',
          cyan: '#38BDF8',
          emerald: '#10B981',
        },
      },
      boxShadow: {
        'glow-cyan': '0 0 24px rgba(56, 189, 248, 0.22)',
        'card-circuit': 'inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 12px 32px rgba(0, 0, 0, 0.55)',
      },
    },
  },
  plugins: [],
};
