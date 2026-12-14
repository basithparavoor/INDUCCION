import "./globals.css";import {Providers} from "@/components/Providers";import AppFrame from "@/components/AppFrame";import type {Metadata} from "next";
export const metadata:Metadata={title:"INDUCCION 5.0 | Camp Management",description:"Thaiba Garden College of Integrated Studies camp management portal"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><Providers><AppFrame>{children}</AppFrame></Providers></body></html>}
