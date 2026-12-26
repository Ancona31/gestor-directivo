import type { Metadata } from "next";
import { Suspense } from "react";
import { leerZonaDeLaUnidad } from "@/lib/datos/censo/zona";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { Reiniciable } from "@/componentes/censo/salidas/EmbudosSalida";
import { EntregaGuardia } from "@/componentes/censo/salidas/EntregaGuardia";
import { leerEgresosDeLaGuardia, leerEntregaDeGuardia } from "@/lib/datos/censo";
import { leerGuardiaEn, leerUltimaEntrega, relevoDeLaEntrega } from "@/lib/datos/guardias";
import { fotosDelServicio } from "@/lib/servidor/fotos-perfil";
import { capturaDeLaPeticion, cargarPrioritarios, leerQuien } from "../../_piso/datos";

export const metadata: Metadata = { title: "Entrega de guardia" };

/**
 * Entrega de guardia (`app.entrega_de_guardia()`): una tarjeta por paciente, graves primero, sin
 * portadas (entrevista del 2 dic, punto 10). Fuera del horario se lee, con la última entrega.
 */
export default function PaginaEntrega() {
  return (
    <Suspense
      fallback={
        <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
          <CargandoEmbudo />
        </main>
      }
    >
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const { cliente } = await capturaDeLaPeticion();
  const [quien, entrega, guardia, egresos, ultima, prioritarios, zona] = await Promise.all([
    leerQuien(),
    leerEntregaDeGuardia(cliente).catch(() => null),
    // De guardia a guardia (0185): la que entrega y la que recibe según la rotación (app.guardia_en).
    leerGuardiaEn(cliente).catch(() => null),
    // Egresos de la guardia con su hora real y la marca «registrado después» (0221).
    leerEgresosDeLaGuardia(cliente).catch(() => null),
    // Historial fuera del horario: la última entrega cerrada y su acuse (0330).
    leerUltimaEntrega(cliente).catch(() => null),
    // Prioritarios del jefe abiertos (0380): encabezan la entrega.
    cargarPrioritarios(),
    // Para leer «ayer 23:40» en la tarjeta: sin ella, las horas serían las de otro hospital.
    leerZonaDeLaUnidad(cliente).catch(() => null),
  ]);
  // Fotos de perfil de quien entrega y quien recibe, en un solo lote (0809); sin foto, iniciales.
  const relevo = relevoDeLaEntrega(guardia);
  const fotos = relevo
    ? await fotosDelServicio(
        cliente,
        [relevo.entrega, relevo.recibe].flatMap((e) =>
          [...e.presentes, ...e.ausentes].map((x) => x.id),
        ),
      )
    : {};
  if (!entrega || !zona)
    return (
      <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
        <ErrorAlCargar mensaje="No se pudo cargar la entrega. Revisa la conexión e intenta de nuevo." />
      </main>
    );
  return (
    <ProveedorReloj instante={entrega.generado_en} zona={zona}>
      <Reiniciable>
        <EntregaGuardia
          entrega={entrega}
          relevo={relevo}
          fotos={fotos}
          // Solo la guardia que entrega la cierra (0187); todos los demás la recorren en lectura.
          // Lo dice la base (app.estado_entrega) con la misma regla que exige al cerrar.
          estado={guardia?.entrega ?? null}
          esJefe={quien.esJefe}
          egresos={egresos}
          ultima={ultima}
          prioritarios={prioritarios.activos}
        />
      </Reiniciable>
    </ProveedorReloj>
  );
}
