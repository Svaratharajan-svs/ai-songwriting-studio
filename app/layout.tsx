import type { Metadata } from "next";
import "./globals.css";
import { NavigationLoader } from "@/components/loader/NavigationLoader";
export const metadata: Metadata = {
  title: "Songcraft — AI Songwriting Studio",
  description:
    "Turn a creative spark into lyrics and music-generation prompts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <NavigationLoader />
        {children}
      </body>
    </html>
  );
}