import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import { ShutterProvider } from "@/components/aperture";
import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Appy",
  description: "Your private photo library.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Appy", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf7ee" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

// Runs before the first paint, so the page never flashes the wrong look.
const themeScript = `(function(){var t;try{t=localStorage.getItem("theme")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",t);try{["sidebar","accent","motion"].forEach(function(k){var v=localStorage.getItem(k);if(v)document.documentElement.setAttribute("data-"+k,v)})}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${nunito.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col overflow-x-hidden">
        <ShutterProvider>{children}</ShutterProvider>
      </body>
    </html>
  );
}
