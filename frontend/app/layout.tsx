import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OrbitDesk — AI Customer Support",
  description: "A multi-tenant AI customer support helpdesk."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
