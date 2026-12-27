import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto, MarcaAutoria } from "@/componentes/ui";
import {
  destinoTrasCanje,
  RUTA_BIENVENIDA,
  RUTA_DESBLOQUEAR,
  RUTA_SIN_ACCESO,
} from "@/lib/acceso/canje";
import { leerMiFotoVigente, leerMiPrimerDia, leerMiTransicion } from "@/lib/datos/mi-cuenta";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoDispositivo } from "@/lib/datos/sesion";
import { Bienvenida, type ModoBienvenida } from "./Bienvenida";

export const metadata: Metadata = { title: "Bienvenida" };

/**
 * Primer ingreso (docs/especificacion/acceso.md §3.4 y §6; maqueta C1 y «Foto de perfil»): quien
 * entró con el código de su hoja crea su PIN de 6, pone su foto (obligatoria para residentes),
 * activa su huella o cara y listo. También:
 * · la transición (§8, maqueta L): el teléfono que abrió su enlace de antes y aún no tiene PIN de 6
 *   ve el aviso, crea su PIN (y queda en el acceso nuevo), su foto y su huella;
 * · el residente del acceso nuevo sin foto vigente (se la quitaron): solo «Tu foto».
 * · quien aún no llega a su primer día (1601): solo crea su PIN y ve cuándo entra.
 * El proxy trae aquí a toda sesión del acceso nuevo sin PIN de 6 o (residente) sin foto, y el canje
 * del enlace (/e/…) al teléfono de la transición.
 */
export default function PaginaBienvenida() {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-gutter py-10">
        <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
          <Contenido />
        </Suspense>
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function Contenido() {
  await connection();
  const cliente = await clienteServidor();
  const estado = await estadoDispositivo(cliente);
  if (!estado?.nombreFijo || estado.compartida || estado.estado === "cerrada")
    redirect(RUTA_SIN_ACCESO);
  if (estado.estado === "por_empezar")
    return (
      <Bienvenida
        modo={estado.tienePin6 ? "por_empezar" : "primer_ingreso"}
        nombre={estado.personaNombre ?? ""}
        destino={RUTA_BIENVENIDA}
        recordado={estado.recordado}
        tienePasskey
        foto={null}
        empieza={await leerMiPrimerDia(cliente)}
      />
    );
  if (estado.estado !== "vigente") redirect(RUTA_DESBLOQUEAR);
  const destino = destinoTrasCanje(estado.ambito, estado.personaId);

  const [transicion, foto] = await Promise.all([
    leerMiTransicion(cliente),
    // La foto vigente según la base (su ruta), no según si se pudo firmar su URL.
    leerMiFotoVigente(cliente),
  ]);

  let modo: ModoBienvenida;
  if (estado.porPersona && !estado.tienePin6) modo = "primer_ingreso";
  else if (transicion?.migrable && transicion.vigente && !estado.tienePin6) modo = "transicion";
  else if (estado.porPersona && foto?.obligatoria && !foto.ruta) modo = "foto";
  else redirect(destino);

  return (
    <Bienvenida
      modo={modo}
      nombre={estado.personaNombre ?? ""}
      personaId={estado.personaId ?? undefined}
      destino={destino}
      recordado={estado.recordado}
      tienePasskey={estado.tienePasskey}
      // Solo la gente de Piso tiene foto (0809), y el paso solo si aún no tiene una.
      foto={foto && !foto.ruta ? { obligatoria: foto.obligatoria } : null}
      enlacesHasta={transicion?.enlaces_hasta ?? null}
      sinPiso={estado.ambito === "colegiada" || estado.ambito === "proveedor"}
    />
  );
}
