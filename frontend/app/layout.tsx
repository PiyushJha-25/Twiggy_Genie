import type { ReactNode } from "react";
import "./globals.css";
import "@fontsource-variable/dm-sans";

export const metadata = {
  title: "Twiggy Genie | Indian food ordering",
  description:
    "Find Indian meals that fit your preferences and budget. Review your simulated order with Genie.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
