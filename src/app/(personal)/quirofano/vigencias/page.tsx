import type { Metadata } from "next";
import { Suspense } from "react";
import { Aviso, Pantalla } from "@/componentes/ui";
import { leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import { RUTA_VIGENCIAS_EXTERNA } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { Vigencias } from "../_externa/Vigencias";

export const metadata: Metadata = { title: "Vigencias" };

/** «Vigencias» del protocolo de consulta externa (Q2B): las cambia el jefe o su suplente. */
export default function PaginaVigencias() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_VIGENCIAS_EXTERNA} quien={null}>
          <CargandoPiso titulo="Vigencias" />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const [{ cliente }, quien] = await Promise.all([capturaDeLaPeticion(), leerQuien()]);
  const v = await leerVigenciasExterna(cliente).catch(() => null);
  return (
    <MarcoPiso activo={RUTA_VIGENCIAS_EXTERNA} quien={quien}>
      <Pantalla
        titulo="Vigencias"
        subtitulo="Cuánto vale cada estudio del protocolo de consulta externa"
      >
        {v ? (
          <Vigencias
            inicial={{ ...v.vigencias, espera: v.espera }}
            puedeEditar={v.puedeEditar}
            prolongada={v.prolongada}
            hoy={v.hoy}
          />
        ) : (
          <Aviso tono="error" titulo="No se pudo cargar">
            Revisa la conexión y vuelve a intentarlo.
          </Aviso>
        )}
      </Pantalla>
    </MarcoPiso>
  );
}
