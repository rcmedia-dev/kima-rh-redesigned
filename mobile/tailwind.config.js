/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ds: {
          canvas: 'var(--ds-canvas)',
          surface: 'var(--ds-surface)',
          'surface-muted': 'var(--ds-surface-muted)',
          rail: 'var(--ds-rail)',

          line: 'var(--ds-line)',
          'line-soft': 'var(--ds-line-soft)',
          'line-strong': 'var(--ds-line-strong)',

          ink: 'var(--ds-ink)',
          body: 'var(--ds-body)',
          muted: 'var(--ds-muted)',
          subtle: 'var(--ds-subtle)',
          faint: 'var(--ds-faint)',

          brand: 'var(--ds-brand)',
          'brand-strong': 'var(--ds-brand-strong)',
          'brand-ink': 'var(--ds-brand-ink)',
          'brand-soft': 'var(--ds-brand-soft)',
          'brand-tint': 'var(--ds-brand-tint)',
          'on-brand': 'var(--ds-on-brand)',
          'on-brand-soft': 'var(--ds-on-brand-soft)',
          'on-brand-chip': 'var(--ds-on-brand-chip)',
          indigo: 'var(--ds-indigo)',

          success: 'var(--ds-success)',
          'success-ink': 'var(--ds-success-ink)',
          'success-soft': 'var(--ds-success-soft)',

          info: 'var(--ds-info)',
          'info-ink': 'var(--ds-info-ink)',
          'info-soft': 'var(--ds-info-soft)',

          warning: 'var(--ds-warning)',
          'warning-ink': 'var(--ds-warning-ink)',
          'warning-soft': 'var(--ds-warning-soft)',

          danger: 'var(--ds-danger)',
          'danger-ink': 'var(--ds-danger-ink)',
          'danger-soft': 'var(--ds-danger-soft)',

          ring: 'var(--ds-ring)',
        },
      },
      fontFamily: {
        sans: ['Roboto', 'Segoe UI', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        'ds-sm': '12px',
        ds: '16px',
        'ds-lg': '20px',
        'ds-xl': '28px',
      },
      backgroundImage: {
        'ds-brand-gradient': 'var(--ds-gradient)',
      },
    },
  },
  plugins: [],
};
