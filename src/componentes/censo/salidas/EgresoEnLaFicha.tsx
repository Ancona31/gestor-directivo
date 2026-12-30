"use client";

/**
 * El egreso sobre la ficha (1590, maqueta aprobada docs/maquetas/egresar-con-cirugia): a quien tiene cirugía programada, cualquier
 * enlace de su ficha que lleve a su egreso abre la alerta ahí mismo, y al cancelar se sigue en la ficha. Sin cirugía, o si no se
 * pudo leer o algo no lo deja salir, el enlace hace lo de siempre: su página, que también enseña la alerta.
 */
import { useRouter } from "next/navigation";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { navegarConTransicion } from "@/componentes/ui";
import { empezarActualizacion } from "@/app/(personal)/_piso/actualizando";
import { consultaDelEgreso } from "@/lib/dominio/censo";
import { leerApi } from "@/lib/navegacion/leer-api";
import type { EgresoSobreLaFicha } from "@/lib/datos/censo/egreso";

// Los embudos no se cargan con cada ficha: solo al egresar.
const traer = () => import("./EgresoSobreLaFicha");
const Egreso = lazy(traer);

const TOPE_MS = 8_000;

/**
 * `alTocar` va en la raíz de la ficha, en la captura; `egreso`, dentro de ella. `lectura`: algo que cambia cada vez que la pantalla
 * se vuelve a leer: con eso se relee también lo del egreso.
 */
export function useEgresoEnLaFicha(estanciaId: string, conCirugia: boolean, lectura: unknown) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<{ consulta: string; datos: EgresoSobreLaFicha } | null>(
    null,
  );
  const [leyendo, setLeyendo] = useState(false);
  const cancelar = useRef<AbortController | null>(null);
  const leer = async (consulta: string, señal: AbortSignal) => {
    const r = await leerApi(
      `/api/censo/egreso?${consulta}`,
      AbortSignal.any([señal, AbortSignal.timeout(TOPE_MS)]),
    );
    return ((await r.json()) as { valor: EgresoSobreLaFicha | null }).valor;
  };
  useEffect(() => () => cancelar.current?.abort(), []);

  const consulta = abierto?.consulta;
  useEffect(() => {
    if (!consulta) return;
    const c = new AbortController();
    // Un guardado espera a que esto llegue.
    const termino = empezarActualizacion();
    leer(consulta, c.signal)
      // Null: ya egresó o algo no lo deja salir. Se queda lo que se veía; al guardar, la base lo dice.
      .then((datos) => datos && setAbierto((x) => x && { ...x, datos }))
      .catch(() => undefined)
      .finally(termino);
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al abrir ya se leyó: solo cuando la pantalla se relee
  }, [lectura]);

  const alTocar = (e: MouseEvent<HTMLElement>) => {
    if (!conCirugia || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = (e.target as Element).closest?.("a[href]")?.getAttribute("href");
    const pedida = href && consultaDelEgreso(href, estanciaId);
    if (!pedida) return;
    e.preventDefault();
    e.stopPropagation();
    if (leyendo) return;
    const c = new AbortController();
    cancelar.current = c;
    setLeyendo(true);
    const aSuPagina = () => navegarConTransicion(() => router.push(href), "presentar", href);
    Promise.all([leer(pedida, c.signal), traer()])
      .then(
        ([datos]) => {
          if (datos?.cirugias.length) setAbierto({ consulta: pedida, datos });
          else aSuPagina();
        },
        () => {
          if (!c.signal.aborted) aSuPagina();
        },
      )
      .finally(() => setLeyendo(false));
  };

  const egreso: ReactNode = (
    <>
      <span role="status" className="sr-only">
        {leyendo ? "Abriendo su egreso" : ""}
      </span>
      {abierto ? (
        <Suspense>
          <Egreso datos={abierto.datos} alSalir={() => setAbierto(null)} />
        </Suspense>
      ) : null}
    </>
  );
  return { alTocar, leyendo, egreso };
}
