import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { CopiaMiServicio } from "@/componentes/quirofano/copia/CopiaMiServicio";
import { Pantalla } from "@/componentes/ui";
import {
  leerDiaGuardado,
  leerVecinasDelDia,
  registrarConsultaDeCopia,
} from "@/lib/datos/quirofano/copias";
import {
  diaDeRuta,
  diaVecino,
  rutaDelDiaAnterior,
  rutaDelMesAnterior,
  tituloDelDia,
} from "@/lib/dominio/quirofano/copias";
import { mayuscula, MESES } from "@/lib/dominio/quirofano/dia";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { FallaLectura } from "../../../../../jefatura/_componentes/FallaLectura";
import { EsperaDeRuta } from "../../../../../jefatura/_componentes/MarcoJefatura";
import { capturaDeLaPeticion, leerQuien } from "../../../../../_piso/datos";
import { MarcoPiso } from "../../../../../_piso/MarcoPiso";

export const metadata: Metadata = { title: "Programación anterior" };

/**
 * La copia de un día de Mi servicio (1572), como estaba a las 23:59 de la noche anterior. De la ruta
 * solo llega la fecha: el servicio sale de la sesión (RLS). La consulta queda en la bitácora.
 */
export default function PaginaDiaAnterior({
  params,
}: PageProps<"/quirofano/anteriores/[anio]/[mes]/[dia]">) {
  return (
    <Suspense fallback={<EsperaDeRuta />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({
  params,
}: {
  params: Promise<{ anio: string; mes: string; dia: string }>;
}) {
  const p = await params;
  const fecha = diaDeRuta(p.anio, p.mes, p.dia);
  if (!fecha) notFound();
  const [quien, { cliente }] = await Promise.all([leerQuien(), capturaDeLaPeticion()]);
  const mes = Number(p.mes);
  const volver = {
    href: rutaDelMesAnterior(Number(p.anio), mes),
    texto: mayuscula(MESES[mes - 1]),
  };
  let leido: Awaited<ReturnType<typeof leerDelDia>> | undefined;
  try {
    leido = await leerDelDia(cliente, fecha);
  } catch (e) {
    unstable_rethrow(e);
  }
  if (leido === null) notFound();
  const enlace = (f: string | null) =>
    f ? { href: rutaDelDiaAnterior(f), texto: diaVecino(f) } : null;
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien}>
      {leido ? (
        <div className="qy-pantalla" data-ms-pantalla="">
          <CopiaMiServicio
            copia={leido.dia.copia}
            lectura={leido.dia.lectura}
            volver={volver}
            anterior={enlace(leido.vecinas.anterior)}
            siguiente={enlace(leido.vecinas.siguiente)}
          />
        </div>
      ) : (
        <Pantalla
          titulo={tituloDelDia(fecha)}
          volver={{ href: volver.href, etiqueta: volver.texto }}
        >
          <FallaLectura que="la copia de ese día" className="px-4" />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}

async function leerDelDia(cliente: Parameters<typeof leerDiaGuardado>[0], fecha: string) {
  const [dia, vecinas] = await Promise.all([
    leerDiaGuardado(cliente, fecha),
    leerVecinasDelDia(cliente, fecha),
  ]);
  if (!dia) return null;
  await registrarConsultaDeCopia(cliente, "programacion_guardada", dia.copia.id);
  return { dia, vecinas };
}
