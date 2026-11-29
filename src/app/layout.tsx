import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { RastreadorRuta, ResortePresion } from "@/componentes/ui";
import { RegistroServicio } from "./RegistroServicio";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gestor Directivo",
  description: "Plataforma de gestión de servicio hospitalario",
  applicationName: "Gestor Directivo",
  appleWebApp: {
    capable: true,
    title: "Gestor",
    // El contenido pasa por debajo de la barra de estado; las áreas seguras lo protegen.
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Ocupa toda la pantalla (muesca, isla, indicador de inicio); el diseño usa env(safe-area-inset-*).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        {children}
        <RegistroServicio />
        <ResortePresion />
        <Suspense fallback={null}>
          <RastreadorRuta />
        </Suspense>
      </body>
    </html>
  );
}
