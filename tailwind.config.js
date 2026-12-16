/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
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
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        'ds-display': ['25px', { lineHeight: '1.15', fontWeight: '700' }],
        'ds-title': ['22px', { lineHeight: '1.25', fontWeight: '700' }],
        'ds-heading': ['16px', { lineHeight: '1.35', fontWeight: '700' }],
        'ds-body': ['13.5px', { lineHeight: '1.55' }],
        'ds-label': ['13px', { lineHeight: '1.45' }],
        'ds-sm': ['12.5px', { lineHeight: '1.4' }],
        'ds-xs': ['11.5px', { lineHeight: '1.4' }],
        'ds-micro': ['11px', { lineHeight: '1.3', letterSpacing: '0.04em', fontWeight: '700' }],
      },
      borderRadius: {
        'ds-sm': '9px',
        ds: '12px',
        'ds-lg': '16px',
        'ds-xl': '20px',
      },
      backgroundImage: {
        'ds-brand-gradient': 'linear-gradient(135deg, #7C3AED, #6366F1)',
      },
    },
  },
  plugins: [],
}
