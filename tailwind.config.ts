import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        studio: {
          canvas: '#0B0D10',
          panel: '#13171D',
          elevated: '#191F27',
          border: '#232A34',
          text: '#F3F6FA',
          muted: '#8B98A9',
        },
        accent: {
          cyan: '#06B6D4',
          'cyan-hover': '#0891B2',
        },
        semantic: {
          success: '#10B981',
          warning: '#F59E0B',
          danger: '#EF4444',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
