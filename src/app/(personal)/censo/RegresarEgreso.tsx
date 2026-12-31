"use client";

/**
 * «Deshacer» un egreso desde «Egresos de hoy» (1376). Quién puede y cómo lo dice la base en cada renglón (`deshacer`):
 * el propio, de un toque; el que registró otra persona, enseñando quién y a qué hora, con un toque más; pasado el corte,
 * solo el jefe y con motivo. Va el egreso que se veía al tocar: si ya es otro, no se toca y se enseña lo que hay.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alerta, Boton, Campo, FilaLista, Lista, Modal, clases } from "@/componentes/ui";
import {
  camaQuePerdio,
  claveEgreso,
  egresoVisto,
  MOTIVOS_DESHACER_EGRESO,
  soloSeFueronLosMios,
  textoQuienEgreso,
  textoTipoEgreso,
  type EgresoDeHoy,
  type EgresosDeHoy,
} from "@/lib/dominio/censo";
import { loQueRegreso } from "@/lib/dominio/censo/egreso-con-cirugia";
import { guardarAccion } from "@/lib/navegacion/acciones";
import { usePiso } from "../_piso/contexto";
import { mostrarResultado } from "../_piso/resultado-egreso";
import { deshacerEseEgresoAccion } from "./[estancia]/acciones-salidas";

/** Los que regresó quien mira desde esta lista: al irse de ella, no es un cambio ajeno. */
function crearMios() {
  const mios = new Set<string>();
  return {
    va: (e: EgresoDeHoy) => void mios.add(claveEgreso(e)),
    /** No se guardó o no se sabe: si se va, pudo ser otra persona. */
    noFue: (e: EgresoDeHoy) => void mios.delete(claveEgreso(e)),
    soloEsos: (antes: EgresosDeHoy | null, ahora: EgresosDeHoy | null) =>
      soloSeFueronLosMios(antes, ahora, mios),
  };
}

export function useRegresarEgreso(zona: string | null | undefined) {
  const piso = usePiso();
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  const [mios] = useState(crearMios);
  // Lo que se veía al tocar: si la lista cambia debajo, la pregunta sigue siendo de ese egreso.
  const [pedido, setPedido] = useState<EgresoDeHoy | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [otro, setOtro] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [aviso, setAviso] = useState<{ titulo: string; mensaje: string } | null>(null);
  const [avisoAbierto, setAvisoAbierto] = useState(false);
  // Al cerrar, si el renglón que se tocó ya no está, el foco va a la lista y no se pierde.
  const lugar = useRef<HTMLDivElement>(null);
  const alaVista = abierto || avisoAbierto || ocupado;
  useEffect(() => {
    if (alaVista || !pedido) return;
    // Mientras la hoja termina de irse no se puede enfocar lo de abajo: se intenta hasta 2 s.
    let veces = 0;
    const t = window.setInterval(() => {
      const f = document.activeElement;
      if (!f || f === document.body) lugar.current?.focus({ preventScroll: true });
      if (++veces >= 8) window.clearInterval(t);
    }, 250);
    return () => window.clearInterval(t);
  }, [alaVista, pedido]);

  const avisar = (titulo: string, mensaje: string) => {
    setAviso({ titulo, mensaje });
    setAvisoAbierto(true);
  };

  function regresar(e: EgresoDeHoy, porque?: string) {
    setPedido(e);
    setAbierto(false);
    guardarAccion(
      iniciar,
      {
        nombre: "Deshacer el egreso",
        sobre: `estancia:${e.estancia_id}`,
        accion: (...a: Parameters<typeof deshacerEseEgresoAccion>) => {
          mios.va(e);
          return deshacerEseEgresoAccion(...a);
        },
        args: () => [
          e.estancia_id,
          {
            egreso: egresoVisto(e),
            desde: "egresos_de_hoy" as const,
            // El propio va sin confirmar: si resulta de otra persona, la base no lo deshace y dice de quién es.
            deOtraPersona: e.deshacer !== "directo",
            motivo: porque,
          },
        ],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          mios.noFue(e);
          avisar("No se regresó al censo", r.error);
          router.refresh();
          return;
        }
        setOtro(false);
        setMotivo("");
        const perdida = camaQuePerdio(e, r.valor.cama);
        const cirugia = loQueRegreso(r.valor.cirugias);
        if (cirugia)
          mostrarResultado({
            tipo: "regreso",
            paciente: e.nombre,
            cama: r.valor.cama,
            perdida,
            cirugia,
          });
        else if (perdida)
          avisar(
            "Regresó al censo, sin cama",
            `${e.nombre} quedó en espera de cama: la ${perdida} ya la ocupa otro paciente.`,
          );
        else
          piso.avisar({
            titulo: "Regresó al censo",
            mensaje: r.valor.cama ? `${e.nombre} · cama ${r.valor.cama}` : e.nombre,
            icono: "deshacer",
            tono: "acento",
          });
      },
      () => mios.noFue(e),
    );
  }

  function pedir(e: EgresoDeHoy) {
    if (e.deshacer === "directo") return regresar(e);
    // Siempre se abre en la lista de motivos. Escape o la X no pierden el que se escribió: en el mismo egreso, sigue en «Otro».
    setOtro(false);
    if (pedido?.estancia_id !== e.estancia_id || egresoVisto(pedido) !== egresoVisto(e))
      setMotivo("");
    setPedido(e);
    setAbierto(true);
  }

  const boton = (e: EgresoDeHoy, className?: string) =>
    e.deshacer ? (
      <button
        type="button"
        data-deshacer-egreso={e.deshacer}
        aria-label={`Deshacer el egreso de ${e.nombre}`}
        disabled={ocupado}
        onClick={(ev) => {
          ev.stopPropagation();
          pedir(e);
        }}
        // Con el renglón recién movido el toque todavía no cuenta (`_piso/recien-movido.tsx`): no se ve listo.
        // En la tabla, Enter y Espacio son de la fila: aquí son del botón.
        onKeyDown={(ev) => {
          if (ev.key === "Enter" || ev.key === " ") ev.stopPropagation();
        }}
        className={clases(
          "boton-resorte relative inline-flex shrink-0 items-center rounded-full bg-relleno px-3 text-pie font-semibold whitespace-nowrap text-acento in-data-de-paso:opacity-50 disabled:opacity-50 [@media(hover:hover)]:hover:bg-relleno-suave",
          className,
        )}
      >
        Deshacer
      </button>
    ) : null;

  const cerrar = () => setAbierto(false);
  const pregunta = pedido ? `¿Regresar a ${pedido.nombre} al censo?` : "";
  const detalle = pedido ? `${textoTipoEgreso(pedido)}. ${textoQuienEgreso(pedido, zona)}` : "";
  const conMotivo = pedido?.deshacer === "motivo";
  const hoja = (
    <>
      <Alerta
        abierto={abierto && !conMotivo}
        alCerrar={cerrar}
        titulo={pregunta}
        mensaje={detalle}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: cerrar },
          { etiqueta: "Regresar", alElegir: () => pedido && regresar(pedido) },
        ]}
      />
      <Modal
        abierto={abierto && conMotivo}
        alCerrar={cerrar}
        titulo={pregunta}
        descripcion={`${detalle} Ya pasó el corte: elige el motivo.`}
        tamano="chico"
        cerrarConVelo={!otro || !motivo}
        acciones={
          otro ? (
            <Boton
              ancho="completo"
              disabled={!motivo.trim()}
              onClick={() => pedido && regresar(pedido, motivo.trim())}
            >
              Regresar al censo
            </Boton>
          ) : undefined
        }
      >
        {otro ? (
          <Campo
            etiqueta="Motivo"
            value={motivo}
            maxLength={120}
            onChange={(ev) => setMotivo(ev.target.value)}
            autoFocus
          />
        ) : (
          <Lista>
            {MOTIVOS_DESHACER_EGRESO.map((m) => (
              <FilaLista
                key={m}
                titulo={m}
                chevron={false}
                onClick={() => pedido && regresar(pedido, m)}
              />
            ))}
            <FilaLista titulo="Otro" chevron onClick={() => setOtro(true)} />
          </Lista>
        )}
      </Modal>
      <Alerta
        abierto={avisoAbierto}
        alCerrar={() => setAvisoAbierto(false)}
        titulo={aviso?.titulo ?? ""}
        mensaje={aviso?.mensaje}
        acciones={[
          { etiqueta: "Entendido", estilo: "cancelar", alElegir: () => setAvisoAbierto(false) },
        ]}
      />
    </>
  );
  return { boton, hoja, lugar, propio: mios.soloEsos };
}
