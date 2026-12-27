import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { RUTA_ATENCION } from "@/lib/navegacion/bloques";
import { atencionDelJefe, enlaceDeLaTele } from "@/lib/servidor/atencion";
import { enlaceDeLaTele, enlaceDelPaciente } from "@/lib/servidor/atencion";
import { origenPublico } from "@/lib/servidor/origen";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { leerQuien } from "../../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { Atencion } from "./Atencion";

const TITULO = "Atención a pacientes";
export const metadata: Metadata = { title: TITULO };

/**
 * Administrativo · Atención a pacientes (docs/especificacion/atencion-a-pacientes.md §5 y §6): quién está afuera, por orden de
 * turno, y la tele de la sala. Solo el jefe y su suplente; la base lo vuelve a decidir.
 */
export default function PaginaAtencion() {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_ATENCION} quien={null}>
          <CargandoPiso titulo={TITULO} />
        </MarcoPiso>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const jefe = await jefeDeLaPeticion();
  // La huella del en vivo se lee antes que los turnos.
  const quien = await leerQuien();
  const origen = origenPublico(await headers());
  const [atencion, tele] = await Promise.all([
    atencionDelJefe(jefe),
  const [atencion, tele, paciente] = await Promise.all([
    leerAtencion(jefe),
    enlaceDeLaTele(jefe, "leer", null, origen)
      .then(({ resultado: r }) => (r.ok ? r.valor : null))
      .catch(() => null),
    enlaceDelPaciente(jefe, "leer", null, origen)
      .then(({ resultado: r }) => (r.ok ? r.valor : null))
      .catch(() => null),
  ]);
  return (
    <MarcoPiso activo={RUTA_ATENCION} quien={quien} enVivo={{}}>
      <Atencion atencion={atencion} tele={tele} paciente={paciente} />
    </MarcoPiso>
  );
}
