import type { Metadata, Viewport } from "next";

import { ServiceWorkerManager } from "@/components/ServiceWorkerManager";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";

import ReactQueryProvider from "@/lib/client/providers/ReactQueryProvider";
import SessionProvider from "@/lib/client/providers/SessionProvider";
import { LocaleProvider } from "@/lib/client/providers/LocaleProvider";

import "./globals.css";
import { defaultLocale } from "@/core/locale/i18n";

const APP_NAME = "Placarr - Inventory Management";
const APP_DESCRIPTION = "All your inventory, always in your pocket.";

export const metadata: Metadata = {
  applicationName: APP_NAME,
  title: {
    default: "Placarr",
    template: "%s · Placarr",
  },
  description: APP_DESCRIPTION,
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_NAME,
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    shortcut: "/favicon.ico",
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // Suppress hydration warning for the html tag due to the theme provider
    <html lang={defaultLocale} dir="ltr" suppressHydrationWarning>
      <body>
        <SessionProvider>
          <ReactQueryProvider>
            <LocaleProvider>
              <ThemeProvider
                attribute="class"
                defaultTheme="system"
                enableSystem
                disableTransitionOnChange
              >
                <ServiceWorkerManager />
                {children}
                <Toaster />
              </ThemeProvider>
            </LocaleProvider>
          </ReactQueryProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
