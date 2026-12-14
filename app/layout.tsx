import "./globals.css";
import { Providers } from "@/components/Providers";
import AppFrame from "@/components/AppFrame";
import type { Metadata } from "next";
import localFont from "next/font/local";

const anekMalayalam = localFont({
  src: "./fonts/AnekMalayalam-Regular.ttf",
  variable: "--font-anek",
  display: "swap",
});

export const metadata: Metadata = {
  title: "INDUCCION 5.0 | Camp Management",
  description: "Thaiba Garden College of Integrated Studies camp management portal",
  icons: {
    icon: "/logo.jpg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={anekMalayalam.variable}>
      <body className={anekMalayalam.className}>
        <Providers>
          <AppFrame>{children}</AppFrame>
        </Providers>
      </body>
    </html>
  );
}
