import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: "#123D35",
          dark: "#0B2923",
          light: "#1B574C",
        },
        mint: {
          DEFAULT: "#DCEBE5",
          soft: "#EEF5F1",
        },
        gold: {
          DEFAULT: "#B99A52",
          light: "#E5D5AC",
        },
      },
      fontFamily: {
        sans: ["var(--font-anek)", "system-ui", "sans-serif"],
        serif: ["var(--font-anek)", "system-ui", "sans-serif"],
        mono: ["var(--font-anek)", "monospace"],
      },
      boxShadow: {
        soft: "0 10px 30px -5px rgba(18, 61, 53, 0.06), 0 4px 10px -4px rgba(18, 61, 53, 0.03)",
        elevated: "0 20px 45px -12px rgba(18, 61, 53, 0.12), 0 6px 18px -6px rgba(18, 61, 53, 0.05)",
      },
    },
  },
  plugins: [],
} satisfies Config;
