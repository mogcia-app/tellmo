import type { Metadata } from "next";
import "./globals.css";
import FirebaseAnalytics from "./firebase-analytics";

export const metadata: Metadata = {
  title: "Next App",
  description: "Generated Next.js App Router setup",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>
        <FirebaseAnalytics />
        {children}
      </body>
    </html>
  );
}
