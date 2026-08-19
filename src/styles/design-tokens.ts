export const forgedCopperColors = {
  forgeBlack: "#171717",
  iron: "#292929",
  moltenCopper: "#C76B32",
  emberGold: "#E0A458",
  forgedSteel: "#A7A9AC",
  ashWhite: "#F2EFEA",
  coalGray: "#3A3A3A",
  successGreen: "#6FA36F",
} as const;

export const designTokens = {
  colors: forgedCopperColors,
  radius: {
    panel: "0.5rem",
    control: "0.375rem",
  },
  typography: {
    sans: "Inter, Geist, ui-sans-serif, system-ui, sans-serif",
  },
} as const;
