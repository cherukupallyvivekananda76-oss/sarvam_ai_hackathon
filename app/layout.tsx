import type { Metadata } from "next";
import "./globals.css";
import "./design.css";
export const metadata:Metadata={title:"AI Chief of Staff",description:"Private call reception and approval-based calendar scheduling"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
