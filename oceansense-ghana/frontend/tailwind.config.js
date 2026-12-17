/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Syne"', '"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        navy: {
          950: "#040D1A",
          900: "#071324",
          800: "#0F2442",
        },
        ocean: {
          700: "#0284C7",
          600: "#06B6D4",
          100: "#CFFAFE",
        },
        teal: {
          700: "#0D9488",
          600: "#14B8A6",
          50: "#ECFEFF",
        },
        vivid: {
          cyan: "#00E5FF",
          seafoam: "#2EE59D",
          coral: "#FF5A36",
          amber: "#FFB020",
          violet: "#7C3AED",
        },
      },
    },
  },
  plugins: [],
};
