/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        void: '#06080d',
        panel: '#0d1117',
        elevated: '#161b22',
        surface: '#1c2128',
        swiggy: {
          DEFAULT: '#FF5200',
          light: '#FF7A3D',
          dark: '#CC4100',
        },
        'accent-purple': {
          DEFAULT: '#7C3AED',
          light: '#A78BFA',
        },
        emerald: {
          DEFAULT: '#10B981',
          light: '#34D399',
        },
        ink: {
          primary: '#E6EDF3',
          secondary: '#8B949E',
          tertiary: '#484F58',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'Menlo', 'Monaco', 'monospace'],
      },
      borderRadius: {
        'sm': '6px',
        'md': '10px',
        'lg': '16px',
        'xl': '24px',
      },
      animation: {
        'pulse-glow': 'node-pulse 2s ease-in-out infinite',
        'slide-up': 'slide-up 0.4s cubic-bezier(0.4, 0, 0.2, 1) forwards',
        'fade-in': 'fade-in 0.3s cubic-bezier(0.4, 0, 0.2, 1) forwards',
        'status-pulse': 'status-pulse 2s ease-in-out infinite',
      },
      boxShadow: {
        'glow-swiggy': '0 0 20px rgba(255,82,0,0.3), 0 0 60px rgba(255,82,0,0.1)',
        'glow-purple': '0 0 20px rgba(124,58,237,0.3), 0 0 60px rgba(124,58,237,0.1)',
        'glow-emerald': '0 0 20px rgba(16,185,129,0.3), 0 0 60px rgba(16,185,129,0.1)',
      },
    },
  },
  plugins: [],
}
