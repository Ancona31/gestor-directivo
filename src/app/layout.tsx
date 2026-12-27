import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { RastreadorRuta, ResortePresion } from "@/componentes/ui";
import { guionApariencia } from "@/lib/apariencia/apariencia";
import { guionEfectos } from "@/lib/apariencia/efectos";
import { guionBarraLateral } from "@/lib/navegacion/barra-lateral";
import { AplicadorApariencia } from "./AplicadorApariencia";
import { AplicadorEfectos } from "./AplicadorEfectos";
import { AvisoSinRed, LecturasSinRed } from "./AvisoSinRed";
import { AvisoSinRespuesta } from "./AvisoSinRespuesta";
import { AvisoVersionNueva, VigiaRuta } from "./AvisoVersionNueva";
import { RegistroServicio } from "./RegistroServicio";
import { NOMBRE_PRODUCTO } from "@/lib/marca";
import "./globals.css";

export const metadata: Metadata = {
  // Cada pantalla pone solo su nombre («Censo»); la plantilla le agrega el del producto.
  title: { default: NOMBRE_PRODUCTO, template: `%s · ${NOMBRE_PRODUCTO}` },
  description: "Plataforma de gestión de servicio hospitalario",
  applicationName: NOMBRE_PRODUCTO,
  appleWebApp: {
    capable: true,
    title: NOMBRE_PRODUCTO,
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
  // Los del tema de fábrica; el guion de apariencia los ajusta al de cada persona.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  colorScheme: "light dark",
};

// Se arma una vez: es el mismo para todos (la preferencia la trae la cookie, no el HTML).
const GUION_APARIENCIA = guionApariencia();
// Nivel de efectos del dispositivo (completo, ligero o mínimo): localStorage, sin servidor.
const GUION_EFECTOS = guionEfectos();
// Barra lateral plegada o abierta en este aparato (localStorage), antes del primer pintado.
const GUION_BARRA = guionBarraLateral();

/**
 * El <html> es estático (con Cache Components, leer cookies aquí volvería dinámica toda la app).
 * La apariencia de cada persona la pone el guion del <head> antes del primer pintado, leyendo la
 * cookie espejo que el proxy mantiene al día (src/lib/apariencia/apariencia.ts). Por eso <html>
 * lleva suppressHydrationWarning: React acepta los atributos que puso el guion.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script id="guion-apariencia" dangerouslySetInnerHTML={{ __html: GUION_APARIENCIA }} />
        <script id="guion-efectos" dangerouslySetInnerHTML={{ __html: GUION_EFECTOS }} />
        <script id="guion-barra" dangerouslySetInnerHTML={{ __html: GUION_BARRA }} />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        <RegistroServicio />
        <AvisoVersionNueva />
        <AvisoSinRespuesta />
        <AvisoSinRed />
        <ResortePresion />
        <AplicadorEfectos />
        <Suspense fallback={null}>
          <RastreadorRuta />
          <AplicadorApariencia />
          <VigiaRuta />
          <LecturasSinRed />
        </Suspense>
      </body>
    </html>
  );
}
