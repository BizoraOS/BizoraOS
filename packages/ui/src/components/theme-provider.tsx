"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ComponentProps } from "react";

/** Read or set the theme ("light", "dark" or "system"), e.g. from the command palette. */
export { useTheme } from "next-themes";

/**
 * Light, dark and system themes via a class on <html>.
 * Light maps to "theme-light", not "light": globals.css reserves .light for scoped
 * light panels, which a page-level class must never override.
 */
export function ThemeProvider(
  props: ComponentProps<typeof NextThemesProvider>,
) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      value={{ light: "theme-light", dark: "dark" }}
      {...props}
    />
  );
}
