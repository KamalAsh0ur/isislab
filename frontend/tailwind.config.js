/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        'sans': ['Inter', 'system-ui', 'sans-serif'],
        'mono': ['JetBrains Mono', 'Roboto Mono', 'Courier New', 'monospace'],
      },
      colors: {
        'navy': '#083D91',
        'blue': '#2E86F7',
        'teal': '#00C2A8',
        'light-bg': '#E8F4FF',
        'dark-text': '#1F2937',
        'dark': {
          bg: '#0D0E12',
          surface: '#16181D',
          text: '#E0E0E0',
        },
      },
    },
  },
  plugins: [],
}
