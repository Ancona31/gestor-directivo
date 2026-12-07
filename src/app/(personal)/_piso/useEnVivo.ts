"use client";

/**
 * `useEnVivo`: la pantalla se pone al día sola cuando otra persona del MISMO servicio cambia algo
 * (u4; Ángel, 4 dic: «tendría que actualizarse solo en todos los dispositivos que estén viendo
 * esa pantalla»; l1, 6 dic: «la íbamos a aplicar para toda la app»).
 *
 *  - El canal es solo una señal: los avisos se juntan en ráfaga (400 ms, nunca más de 1.5 s) y se
 *    piden datos frescos por el camino de siempre (`router.refresh`, en una transición: nada se
 *    desmonta, no se pierde el desplazamiento ni lo que se escribe).
 *  - Con la pestaña oculta no se lee nada: se anota y se pone al día al volver.
 *  - Modo «cuidadoso» (toda la app): no se mueve la pantalla mientras alguien escribe, tiene una
 *    hoja o un diálogo abierto o un envío en curso (la definición única de
 *    `momento-seguro.ts`); se aplica al terminar. Modo «directo» (el pase de visita, como lo
 *    aprobó Ángel en u4): se aplica aunque haya una hoja abierta (se ve el renglón irse detrás).
 *  - `versiones`: cuántas veces se puso al día cada paciente. Las partes de la ficha que se leen
 *    aparte (historial, fotos, estudios, labs, registro) se vuelven a leer solo si cambió SU
 *    paciente (o llegó un «algo cambió» sin paciente): la ficha de otro no se recarga.
 *  - Sin canal (no conecta, se cayó, la red se fue): sondeo de la huella del servicio cada 6 s con
 *    la pestaña a la vista; al volver el canal, una lectura para lo que se haya perdido.
 *  - `sinConexion` se enciende solo tras unos segundos sin canal (no parpadea al entrar).
 *  - `deOtros`: los pacientes que otra persona cambió hace poco (para resaltar sus renglones).
 *
 * Una conexión por pestaña (`suscribirEnVivo`), se cierra al salir. Lo monta UNA vez por pantalla
 * `ProveedorEnVivo` (EnVivo.tsx), en el marco del piso; las piezas lo leen con `useEnVivoDelPiso`.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  suscribirEnVivo,
  transporteSoloSondeo,
  transporteSupabase,
  type TransporteEnVivo,
} from "@/lib/en-vivo/conexion";
import {
  crearAplicador,
  subirVersiones,
  VERSIONES_INICIALES,
  type Aplicador,
  type VersionesEnVivo,
} from "@/lib/en-vivo/aplicador";
import { crearRafaga } from "@/lib/en-vivo/rafaga";
import {
  alSoltarOcupacion,
  esMomentoSeguro,
  leerSenales,
  OPCIONES_EN_VIVO,
} from "@/lib/navegacion/momento-seguro";
import { canalEnVivoAccion, versionEnVivoAccion } from "./acciones-en-vivo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";

const SONDEO_MS = 6_000;
/** Cuánto sin canal antes de decir «Sin conexión en vivo». */
const GRACIA_MS = 5_000;
/** Cuánto dura un paciente como «lo cambió otra persona» (para resaltar al llegar los datos). */
const RECIENTE_MS = 12_000;
const VACIO: ReadonlyMap<string, number> = new Map();

export function transporteDeSiempre(): TransporteEnVivo {
  return process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteSupabase(canalEnVivoAccion);
}

/** «cuidadoso»: espera el momento seguro. «directo»: aplica aunque haya una hoja abierta. */
export type ModoEnVivo = "cuidadoso" | "directo";

export interface EnVivo {
  /** Lleva un rato sin canal: la pantalla lo dice, discreto. */
  sinConexion: boolean;
  /** Pacientes que otra persona cambió hace poco → cuántos avisos. */
  deOtros: ReadonlyMap<string, number>;
  /** Cuántas veces se puso al día cada paciente (ver `versionDe`). */
  versiones: VersionesEnVivo;
}

/** ¿Se puede mover la pantalla ahora? (la definición única, con los matices del en vivo). */
function momentoSeguroEnVivo(): boolean {
  return esMomentoSeguro(leerSenales(document, OPCIONES_EN_VIVO));
}

export function useEnVivo({
  yo,
  modo = "cuidadoso",
}: {
  yo: string | null;
  modo?: ModoEnVivo;
}): EnVivo {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [vivo, setVivo] = useState<boolean | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [deOtros, setDeOtros] = useState<ReadonlyMap<string, number>>(VACIO);
  const [versiones, setVersiones] = useState<VersionesEnVivo>(VERSIONES_INICIALES);
  const yoRef = useRef(yo);
  useEffect(() => {
    yoRef.current = yo;
  }, [yo]);
  /** Lo anotado y cuándo aplicarlo (lo usan el canal y el sondeo). */
  const aplicadorRef = useRef<Aplicador | null>(null);

  // Canal: avisos → se anotan → en ráfaga, una lectura fresca cuando sea buen momento.
  useEffect(() => {
    const aplicador = crearAplicador({
      visible: () => document.visibilityState === "visible",
      seguro: modo === "directo" ? () => true : momentoSeguroEnVivo,
      aplicar: (lote) => {
        iniciar(() => router.refresh());
        setVersiones((v) => subirVersiones(v, lote));
      },
    });
    aplicadorRef.current = aplicador;
    const rafaga = crearRafaga(() => aplicador.intentar());
    const olvidos = new Set<ReturnType<typeof setTimeout>>();
    let yaConecto = false;
    const quitar = suscribirEnVivo(
      {
        alAviso: (a) => {
          const { estancia, por } = a;
          aplicador.anotar(estancia);
          rafaga.avisar();
          if (!estancia || (por !== null && por === yoRef.current)) return;
          setDeOtros((m) => new Map(m).set(estancia, (m.get(estancia) ?? 0) + 1));
          const t = setTimeout(() => {
            olvidos.delete(t);
            setDeOtros((m) => {
              if (!m.has(estancia)) return m;
              const n = new Map(m);
              n.delete(estancia);
              return n;
            });
          }, RECIENTE_MS);
          olvidos.add(t);
        },
        alEstado: (v) => {
          setVivo(v);
          // Reconectó: lo que pasó mientras no había canal no llegó como aviso.
          if (v && yaConecto) {
            aplicador.anotar(null);
            rafaga.avisar();
          }
          if (v) yaConecto = true;
        },
      },
      transporteDeSiempre,
    );
    // Momentos en que puede volverse seguro (o visible): si ya se intentó y espera, se intenta en
    // el acto, sin esperar el reintento. Mientras la ráfaga junta avisos, no se adelanta (un foco
    // que se suelta no debe pedir datos dos veces). Al cerrar una hoja, el <dialog> tarda un
    // cuadro en soltar `open`.
    const yaMismo = () => {
      if (aplicador.esperando()) setTimeout(aplicador.intentar, 0);
    };
    const dejarDeOir = alSoltarOcupacion(yaMismo);
    document.addEventListener("visibilitychange", yaMismo);
    document.addEventListener("close", yaMismo, true);
    document.addEventListener("focusout", yaMismo, true);
    return () => {
      quitar();
      rafaga.cancelar();
      aplicador.cancelar();
      aplicadorRef.current = null;
      dejarDeOir();
      document.removeEventListener("visibilitychange", yaMismo);
      document.removeEventListener("close", yaMismo, true);
      document.removeEventListener("focusout", yaMismo, true);
      olvidos.forEach(clearTimeout);
    };
  }, [router, modo]);

  // «Sin conexión en vivo», con gracia.
  useEffect(() => {
    if (vivo) {
      const t = setTimeout(() => setSinConexion(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setSinConexion(true), GRACIA_MS);
    return () => clearTimeout(t);
  }, [vivo]);

  // Respaldo: sin canal, sondeo de la huella con la pestaña a la vista.
  useEffect(() => {
    if (vivo) return;
    let ultima: string | null | undefined;
    let vigente = true;
    let reloj: ReturnType<typeof setTimeout> | null = null;
    const revisar = async () => {
      reloj = null;
      if (document.visibilityState === "visible") {
        const v = await versionEnVivoAccion().catch(fallaDeAccionCallada);
        if (!vigente) return;
        if (v !== null) {
          if (ultima !== undefined && ultima !== v) {
            aplicadorRef.current?.anotar(null);
            aplicadorRef.current?.intentar();
          }
          ultima = v;
        }
      }
      if (vigente) reloj = setTimeout(revisar, SONDEO_MS);
    };
    reloj = setTimeout(revisar, vivo === null ? GRACIA_MS : 0);
    return () => {
      vigente = false;
      if (reloj) clearTimeout(reloj);
    };
  }, [vivo]);

  return { sinConexion, deOtros, versiones };
}
