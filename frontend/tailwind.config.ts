import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  // Class-based dark mode — ThemeProvider sets/removes `dark` on <html>
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        forge: {
          black: "#171717",
          iron: "#292929",
          copper: "#C76B32",
          ember: "#E0A458",
          steel: "#A7A9AC",
          ash: "#F2EFEA",
          coal: "#3A3A3A",
          success: "#6FA36F",
        },
        // Light theme surface tokens — only used via the `light:` variant
        // or explicit `dark:` overrides on components.
        light: {
          bg: "#F5F3F0",
          surface: "#FFFFFF",
          border: "#E2DDD8",
          muted: "#7A7672",
          text: "#1A1816",
        },
      },
      fontFamily: {
        sans: ["Inter", "Geist", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        ember: "0 0 32px rgba(224, 164, 88, 0.18)",
        "ember-sm": "0 0 12px rgba(224, 164, 88, 0.12)",
      },
    },
  },
  plugins: [],
};

export default config;
