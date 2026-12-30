import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Aviso, Esqueleto, Pantalla } from "@/componentes/ui";
import { leerMaterialUsado } from "@/lib/datos/material/usado";
import { leerCierre } from "@/lib/datos/quirofano/cierre";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../../../_piso/datos";
import { MarcoPiso } from "../../../_piso/MarcoPiso";
import { MaterialUsadoDe } from "../../../_material/MaterialUsadoDe";
import { AnularCierre } from "../_cierre/AnularCierre";
import { ComoSale } from "../_cierre/ComoSale";
import { DestinoRegistrado } from "../_cierre/Destino";
import { FormularioCierre } from "../_cierre/FormularioCierre";
import { SuspendidaOperada } from "../_cierre/SuspendidaOperada";
import { Registrado } from "../_cierre/Registrado";

export const metadata: Metadata = {
  title: "Cierre de la cirugía",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Cierre de una cirugía (Q3B; quirofano-dia.md §3): al escanear el QR de la hoja (`/q/<token>` trae
 * aquí con `?via=qr`) o con «Cerrar a mano» desde Quirófano. Jefe, suplente, médicos de base y
 * residentes del servicio; la base comprueba que la cirugía sea de su servicio. Ya registrada, se ve
 * cómo terminó; si es de un internado y se cerró sin decir cómo sale (antes de 0964), pide solo eso.
 */
export default function PaginaCierre({
  params,
  searchParams,
}: PageProps<"/quirofano/cierre/[cirugia]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-xl flex-col gap-4 p-gutter py-8">
          <Esqueleto forma="bloque" className="h-12 w-2/3" />
          <Esqueleto forma="bloque" className="h-96 w-full" />
        </main>
      }
    >
      <Contenido params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({
  params,
  searchParams,
}: {
  params: Promise<{ cirugia: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const [{ cirugia }, busqueda, { cliente }, quien] = await Promise.all([
    params,
    searchParams,
    capturaDeLaPeticion(),
    leerQuien(),
  ]);
  const via = busqueda.via === "qr" ? "qr" : "mano";
  const c = await leerCierre(cliente, cirugia).catch(() => null);
  const leido =
    c && (c.cerrable || c.estado === "realizada")
      ? await leerMaterialUsado(cliente, cirugia).catch(() => null)
      : null;
  const usado = leido?.resultado.ok ? leido.resultado.valor : null;
  const abierta =
    c && (c.estado === "programada" || (c.origen === "urgencia" && c.estado === "en_cola"));
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien} pantallaCompleta>
      <Pantalla
        titulo={abierta ? "¿Cómo terminó?" : "Cierre de la cirugía"}
        volver={{ href: RUTA_QUIROFANO, etiqueta: "Mi servicio" }}
      >
        {!c ? (
          <Aviso tono="atencion" titulo="No encontramos esa cirugía">
            Puede ser de otro servicio o ya no existir.
          </Aviso>
        ) : abierta ? (
          <FormularioCierre
            c={c}
            via={via}
            ahora={Date.parse(c.ahora)}
            nombre={quien.nombre}
            usado={usado}
          />
        ) : (
          <Registrado
            c={c}
            antes={
              <>
                {c.estado === "realizada" ? <DestinoRegistrado c={c} /> : null}
                {c.estado === "realizada" && c.origen === "urgencia" ? (
                  <SuspendidaOperada cirugiaId={c.cirugia_id} suspendida={c.suspendida_operada} />
                ) : null}
                {c.estado === "realizada" && c.internado === true ? (
                  <ComoSale c={c} nombre={quien.nombre} pendiente={!c.cierre?.sale} />
                ) : null}
              </>
            }
            despues={
              <>
                {c.estado === "realizada" ? (
                  <div className="mt-3">
                    <MaterialUsadoDe
                      cirugiaId={c.cirugia_id}
                      vista={usado}
                      pedidoEscrito={c.material[0]?.descripcion}
                    />
                  </div>
                ) : null}
                <AnularCierre c={c} />
              </>
            }
          />
        )}
      </Pantalla>
    </MarcoPiso>
  );
}
