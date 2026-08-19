import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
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
      },
      fontFamily: {
        sans: ["Inter", "Geist", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        ember: "0 0 32px rgba(224, 164, 88, 0.18)",
      },
    },
  },
  plugins: [],
};

export default config;
