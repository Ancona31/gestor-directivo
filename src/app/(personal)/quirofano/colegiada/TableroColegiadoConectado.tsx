"use client";

import { usePathname, useRouter } from "next/navigation";
import { useMemo, useTransition, type ReactNode } from "react";
import type { VistaTablero } from "@/componentes/quirofano";
import { TableroColegiado, type ListosDelServicio } from "@/componentes/quirofano/TableroColegiado";
import type { PendientesTablero } from "@/componentes/quirofano/pendientes/CajonPendientes";
import type { PanelColegiada } from "@/lib/dominio/quirofano/colegiada/panel";
import type { TableroColegiado as DatosTablero } from "@/lib/dominio/quirofano/colegiada/tablero";
import {
  pacientePisoDeLaBase,
  type PacientePisoBd,
  type ReferenciaCola,
} from "@/lib/dominio/quirofano/tablero/adaptador";
import {
  pacienteDeColaExterna,
  type FilaColaExterna,
} from "@/lib/dominio/quirofano/solicitud-externa";
import type { FaseCiclo } from "@/lib/dominio/quirofano/tipos";
import { useQuirofanoEnVivo } from "../TableroConectado";

/**
 * El tablero colegiado con datos reales (E4B): lo que leyó el servidor, «leer de nuevo» tras cada
 * cambio y en vivo por el tema `quirofano:<unidad>` (sin canal, por el sondeo de la huella). La
 * lista de listos (solo la del servicio del jefe o su suplente) se adapta como en «Mi servicio».
 */
export function TableroColegiadoConectado({
  tablero,
  panel,
  momento,
  huella,
  centro,
  vistaInicial,
  piso,
  externa,
  solicitadas,
  titulo,
  inicioBarra,
  pendientes,
  pendienteInicial,
  cajonPendientesInicial,
}: {
  tablero: DatosTablero;
  panel: PanelColegiada | null;
  momento: { fase: FaseCiclo; texto: string } | null;
  huella: string | null;
  centro: string;
  vistaInicial?: VistaTablero;
  piso?: PacientePisoBd[] | null;
  externa?: FilaColaExterna[] | null;
  /** Cirugías de su cola con una solicitud de «agregar» pendiente (1007). */
  solicitadas?: string[] | null;
  titulo?: string;
  inicioBarra?: ReactNode;
  /** E4K: las cirugías pendientes (las de su servicio, o las de todos para el moderador). */
  pendientes?: PendientesTablero | null;
  pendienteInicial?: string | null;
  cajonPendientesInicial?: boolean;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const [, iniciar] = useTransition();
  useQuirofanoEnVivo(huella, tablero.desde, tablero.hasta);
  const zona = tablero.zona;
  const listos = useMemo<ListosDelServicio | null>(() => {
    if (!piso && !externa) return null;
    const referencias = new Map<string, ReferenciaCola>();
    for (const p of piso ?? [])
      referencias.set(p.estancia_id, {
        origen: "piso",
        estanciaId: p.estancia_id,
        sinProtocolo: !!p.sin_protocolo || !!p.labs_alterados,
      });
    for (const p of externa ?? []) referencias.set(p.id, { origen: "externa", cirugiaId: p.id });
    const pedidas = new Set(solicitadas ?? []);
    return {
      piso: (piso ?? []).map((p) => pacientePisoDeLaBase(p, zona)),
      externa: (externa ?? []).map(pacienteDeColaExterna),
      referencias,
      solicitados: new Set((externa ?? []).filter((p) => pedidas.has(p.id)).map((p) => p.id)),
    };
  }, [piso, externa, solicitadas, zona]);
  return (
    <TableroColegiado
      tablero={tablero}
      panel={panel}
      momento={momento}
      listos={listos}
      fechaInicial={centro}
      vistaInicial={vistaInicial}
      titulo={titulo}
      inicioBarra={inicioBarra}
      pendientes={pendientes}
      pendienteInicial={pendienteInicial}
      cajonPendientesInicial={cajonPendientesInicial}
      alCambio={() => iniciar(() => router.refresh())}
      alIrA={(fecha, vista) => router.push(`${ruta}?fecha=${fecha}&vista=${vista}`)}
    />
  );
}
