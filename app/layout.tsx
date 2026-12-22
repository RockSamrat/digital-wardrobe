import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Forma | Personal Wardrobe",
  description: "A private catalogue for the clothes you own and the outfits you put together.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem("forma-theme")||"system"}catch{}` }} /></head>
    <body>{children}</body>
  </html>;
}
