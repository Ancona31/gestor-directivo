import type { Metadata } from "next";
import { cuandoCorto } from "@/lib/dominio/tablero";
import { RUTA_SOLICITUDES } from "@/lib/navegacion/configuracion";
import { hora } from "../../_piso/formato";
import { AvisosAcceso } from "../../jefatura/_componentes/AvisosAcceso";
import { leerAvisosAcceso } from "../../jefatura/datos";
import { leerAccesos } from "../../jefatura/accesos/datos";
import { PaginaDelJefe } from "../_comun/piezas";
import { PantallaPersonas } from "./_personas/PantallaPersonas";
import { Solicitudes } from "./_personas/Solicitudes";

export const metadata: Metadata = { title: "Personas y acceso · Configuración" };

/**
 * Personas y acceso › Solicitudes (entrega 2A; propuesta configuracion-organizacion §3.1): quienes
 * se registraron con el enlace del servicio y esperan, con «Autorizar» de un toque, e «Invitar con
 * un enlace». El aviso del tablero («N personas esperan tu autorización») y la barra llevan aquí.
 * Autorizan el jefe titular y su suplente; «Cambiar enlace…» solo el titular (lo decide la pieza de
 * Acceso y, de nuevo, la base).
 */
export default function PaginaPersonas() {
  return (
    <PaginaDelJefe activo={RUTA_SOLICITUDES} titulo="Personas y acceso">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [lectura, accesos] = await Promise.all([leerAccesos(), leerAvisosAcceso()]);
  const ahora = new Date();
  const cuando: Record<string, string> = {};
  for (const a of accesos.avisos) cuando[a.id] = cuandoCorto(a.creado, ahora);
  for (const p of accesos.pinesSinAviso)
    cuando[`pin-${p.personaId}`] = `hasta las ${hora(p.hasta)}`;
  const esperan = lectura.solicitudes.filter((s) => s.estado === "pendiente").length;
  return (
    <PantallaPersonas actual="solicitudes" esperan={esperan}>
      <Solicitudes
        lectura={lectura}
        avisos={
          accesos.avisos.length + accesos.pinesSinAviso.length ? (
            <section
              aria-label="Avisos de acceso"
              className="esquina-continua overflow-hidden rounded-grupo bg-superficie py-1.5"
            >
              <AvisosAcceso avisos={accesos.avisos} pines={accesos.pinesSinAviso} cuando={cuando} />
            </section>
          ) : null
        }
      />
    </PantallaPersonas>
  );
}
