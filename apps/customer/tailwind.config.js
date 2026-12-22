/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'ice-blue': 'var(--color-ice-blue)',
        'deep-blue': 'var(--color-deep-blue)',
        fuchsia: 'var(--color-fuchsia)',
        ivory: 'var(--bg-ivory)',
        navy: 'var(--bg-navy)',
        'surface-navy': 'var(--surface-navy)',
        obsidian: 'var(--bg-black)',
        'accent-blue': 'var(--accent-blue)',
        'ink-primary': 'var(--ink-primary)',
        'ink-muted': 'var(--ink-muted)',
        'ink-ivory': 'var(--ink-ivory)',
      },
      fontFamily: {
        editorial: ['"Space Grotesk"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        none: '0px',
        sharp: '1px',
        arch: '2px',
      },
    },
  },
  plugins: [],
};
