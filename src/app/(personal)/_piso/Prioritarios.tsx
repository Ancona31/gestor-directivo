"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Aviso, Boton, clases, EnlaceTransicion, Icono, Modal } from "@/componentes/ui";
import { RUTA_ENTREGA_GUARDIA } from "@/lib/navegacion/bloques";
import { abreMaterial, destinoDePendiente, esPendienteDeDiagnostico } from "@/lib/dominio/censo";
import {
  colaDe,
  corto,
  dondeEsta,
  elQueSeMuestra,
  estadoCorto,
  haceCuanto,
  lineaAviso,
  MOTIVOS_NO_SE_PUDO,
  TEXTO_MOTIVO,
  textoDe,
  tituloAvisos,
  type AvisoPrioritario,
  type BotonPrioritario,
  type LecturaPrioritarios,
  type MotivoNoSePudo,
  type Prioritario,
} from "@/lib/dominio/prioritarios";
import { enteradoAccion, noSePudoAccion, tomarPrioritarioAccion } from "./acciones-prioritarios";
import { parteDelJefe } from "@/lib/dominio/pendientera/esperados";
import { BajoElDedo, useCambios, useRecorrida, type Cambios } from "./recien-movido";
import { avisosDelJefe, useAvisosLeidos } from "./avisos-del-jefe";
import { useLlegando } from "./AlInstante";
import { useDeshacerALaVista } from "./deshacer-a-la-vista";
import { usePiso } from "./contexto";
import { noSePudo as colaDeNoSePudo, useNoSePudoEnHoja } from "./en-camino";
import { GrupoAjustes, ListaDeOpciones, RenglonCampo, TituloDeGrupo } from "./AjustesDelPendiente";
import {
  enSegundoPlano,
  fallaDeAccionCallada,
  siFallaLaAccion,
  TEXTO_SIN_RESPUESTA,
} from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";

/**
 * Prioritarios del jefe en las pantallas del piso (0380; decisiones del 2-dic, puntos 6–9;
 * entrevista del 2-dic, puntos 13 y 14):
 *  - `FranjaPrioritarios`: fija arriba del modo pendientes (en Resumen de piso, lo mismo va dentro de
 *    `hoy/EntradaPendientes.tsx`). Muestra UNO (el mío; si no, el primero
 *    libre; si no, el más antiguo) y «y N más», que despliega la cola completa con quién tiene cuál.
 *    Cuando a quien mira le toca hacer algo, la franja ES la tarjeta «Ahora» (escalón 1): un solo
 *    botón relleno en la pantalla. Si no, es una línea roja que informa, sin botón relleno.
 *  - `MarcaPrioritario`: el chip rojo «Prioritario del jefe» de ficha, censo y listas (el gris
 *    «Del jefe» es otra cosa: etiqueta, no urgente).
 *  - `BloquePrioritarioFicha`: en la ficha, arriba de los pendientes, con sus botones.
 *  - `VigiaPrioritarios`: el aviso dentro de la app (hoja con «Enterado», una sola por persona) y
 *    el sondeo ligero que trae datos frescos cuando algo cambia.
 */

const LEYENDA = "El jefe marcó esto como prioritario";

// ── Botones: «Voy yo», «Hecho», «No se pudo» ─────────────────────────────────────
/** También los usa el modo pendientes: el prioritario lo interrumpe con estos mismos botones. */
export function useAccionesPrioritario(
  alAbrirFicha?: (estanciaId: string, pendienteId?: string) => void,
  /** Desde la ficha: lo hecho sale en su barra «Sigue» (con «Imprimir» si aplica), como el renglón. */
  enFicha = false,
  /** ¿Lo que se toca es lo que la persona veía? Si acaba de cambiar solo, ninguna acción se hace. */
  puede: () => boolean = () => true,
  /** Para saber que se hizo desde esta pantalla (`pendientera/propio.ts`). */
  { alTocar, alGuardar }: Partial<Record<"alTocar" | "alGuardar", (p: Prioritario) => void>> = {},
) {
  const piso = usePiso();
  const router = useRouter();
  const [tomando, iniciar] = useTransition();
  const [mandando, setMandando] = useState(false);
  const ocupado = tomando || mandando;
  const [noSePudo, setNoSePudo] = useState<Prioritario | null>(null);

  function tomar(p: Prioritario) {
    if (!puede()) return;
    alTocar?.(p);
    iniciar(async () => {
      const espera = piso.esperados.esperar({ acto: "voy_yo", id: p.pendienteId });
      const r = await tomarPrioritarioAccion(p.id).catch(siFallaLaAccion(() => null));
      if (r?.ok && r.valor.tomada) espera.guardado();
      else espera.fallo();
      if (!r) {
        piso.avisar({
          titulo: "No hubo conexión",
          mensaje: "Toca «Voy yo» de nuevo.",
          icono: "atencion",
          tono: "naranja",
        });
        return;
      }
      if (!piso.revisar(r)) return;
      if (r.valor.tomada) alGuardar?.(p);
      piso.avisar(
        r.valor.tomada
          ? {
              titulo: "Es tuyo",
              mensaje: `${textoDe(p)} · ${dondeEsta(p)}`,
              icono: "bandera",
              tono: "rojo",
            }
          : {
              titulo: `Ya lo tomó ${r.valor.loTiene ?? "otra persona"}`,
              mensaje: "Sigue a la vista de todos hasta que se resuelva.",
              icono: "persona",
              tono: "acento",
            },
      );
    });
  }

  /** «Hecho» por el camino de siempre: su embudo, su hoja de respuesta o el toque normal. */
  function hecho(p: Prioritario) {
    if (!puede()) return;
    alTocar?.(p);
    // Su embudo o, «Cerrar la cirugía», el cierre de Quirófano (p1: no se palomea).
    const embudo = destinoDePendiente(p, p.estanciaId);
    if (embudo) {
      router.push(embudo.href);
      return;
    }
    if (esPendienteDeDiagnostico(p.tipo)) {
      // El código y el complemento se cierran corrigiendo el diagnóstico, en la ficha.
      alAbrirFicha?.(p.estanciaId, p.pendienteId);
      return;
    }
    piso.resolver(p.pendienteId, textoDe(p), {
      estanciaId: p.estanciaId,
      tipo: p.tipo,
      paciente: p.paciente,
      ...(enFicha ? { enFicha: true } : {}),
    });
  }

  const hoja = (
    <HojaNoSePudo
      p={noSePudo}
      alCerrar={() => setNoSePudo(null)}
      alEnviar={(motivo, nota) =>
        new Promise<string | null>((listo) => {
          const p = noSePudo;
          if (!p) return listo(null);
          setMandando(true);
          // Con la red caída no detiene a la navegación: una transición sí (`enSegundoPlano`).
          enSegundoPlano(async () => {
            const espera = piso.esperados.esperar({ acto: "no_se_pudo", id: p.pendienteId });
            const id = `prioritario:${p.id}`;
            const desde = piso.versionCenso(p.estanciaId) ?? p.marcadaEn;
            const r = await colaDeNoSePudo.decir({
              id,
              pendientes: [p.pendienteId],
              cuales: [{ id: p.pendienteId, estanciaId: p.estanciaId, tipo: p.tipo }],
              de: p.cama ? `la ${p.cama}` : p.paciente,
              motivo:
                motivo === "otro" && nota
                  ? nota
                  : [TEXTO_MOTIVO[motivo], nota].filter(Boolean).join(" · "),
              mandar: async ({ otraVez }) => {
                const x = await noSePudoAccion(p.id, motivo, nota, otraVez ? desde : null).catch(
                  siFallaLaAccion(() => null),
                );
                if (x && !x.ok && x.sesionVencida) piso.revisar({ ...x, ok: false });
                return x;
              },
            });
            setMandando(false);
            if (r === "guardado") espera.guardado();
            else espera.fallo();
            if (r === "otra-persona") return listo(null);
            if (r !== "guardado" && r.abiertos.length && colaDeNoSePudo.hojaAbierta(id))
              return listo(r.razon ?? TEXTO_SIN_RESPUESTA);
            // La hoja se pudo cerrar antes de que contestara la base, y abrirse la de otro.
            setNoSePudo((x) => (x?.id === p.id ? null : x));
            // No se guardó y su hoja ya no está, o ya lo cerró otra persona: lo dice el aviso.
            if (r !== "guardado") return listo(null);
            alGuardar?.(p);
            piso.avisar({
              titulo: "Le avisamos al jefe",
              mensaje: "Sigue fijo hasta que él decida qué hacer.",
              icono: "enviar",
              tono: "acento",
            });
            listo(null);
          });
        })
      }
    />
  );

  const pedirNoSePudo = (p: Prioritario) => {
    if (!puede()) return;
    alTocar?.(p);
    setNoSePudo(p);
  };
  return { tomar, hecho, pedirNoSePudo, ocupado, hoja };
}

export function BotonesPrioritario({
  p,
  boton,
  relleno,
  acciones,
  compacto = false,
  enPanel = false,
}: {
  p: Prioritario;
  boton: BotonPrioritario;
  /** El único botón relleno de la pantalla (escalón 1); si no, tintado. */
  relleno: boolean;
  acciones: ReturnType<typeof useAccionesPrioritario>;
  compacto?: boolean;
  /** Dentro del panel rojo del Resumen de piso: blanco con el texto en rojo. */
  enPanel?: boolean;
}) {
  if (!boton) return null;
  const clase = clases(
    "boton-resorte inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full font-semibold disabled:opacity-60",
    enPanel
      ? "h-11 px-[18px] text-subencabezado"
      : compacto
        ? "h-9 px-3.5 text-subencabezado"
        : "h-11 px-5 text-encabezado lg:h-9 lg:px-4 lg:text-subencabezado",
    enPanel
      ? "bg-superficie text-rojo-texto"
      : relleno
        ? "bg-acento-solido text-sobre-acento"
        : "bg-acento-suave text-acento",
  );
  // «No se pudo» solo para quien lo tiene o a quien se lo asignaron (la base lo exige igual).
  const puedeNoSePudo = p.loTengo || (p.paraMi && !p.loTiene);
  // Lo que se cumple en su pantalla (embudo, cierre de la cirugía) no dice «Hecho»: la abre (p1).
  const destino = destinoDePendiente(p, p.estanciaId);
  // El material tampoco: se elige en su panel.
  const elige = abreMaterial(p);
  return (
    <div
      className={
        enPanel
          ? // El botón principal se queda en su punto, haya o no «No se pudo».
            "flex shrink-0 flex-col items-end @min-[840px]:flex-row-reverse @min-[840px]:items-center"
          : "flex flex-wrap items-center gap-2"
      }
      data-botones-prioritario=""
    >
      {boton === "voy_yo" ? (
        <button
          type="button"
          className={clase}
          disabled={acciones.ocupado}
          data-voy-yo=""
          onClick={() => acciones.tomar(p)}
        >
          Voy yo
        </button>
      ) : (
        <button
          type="button"
          className={clase}
          disabled={acciones.ocupado}
          data-hecho-prioritario=""
          onClick={() => acciones.hecho(p)}
        >
          {enPanel ? null : (
            <Icono
              nombre={destino || elige ? "chevron-derecha" : "cheque"}
              tamano={16}
              grosor={2.4}
            />
          )}
          {destino ? destino.etiqueta : elige ? "Elegir material" : "Hecho"}
        </button>
      )}
      {puedeNoSePudo ? (
        <button
          type="button"
          className={clases(
            "boton-resorte inline-flex items-center rounded-full px-3 text-subencabezado font-semibold",
            enPanel ? "h-11 text-rojo-texto" : "h-9 text-acento",
          )}
          onClick={() => acciones.pedirNoSePudo(p)}
          disabled={acciones.ocupado}
        >
          No se pudo
        </button>
      ) : null}
    </div>
  );
}

// ── Hoja «No se pudo» ────────────────────────────────────────────────────────────
function HojaNoSePudo({
  p,
  alCerrar,
  alEnviar,
}: {
  p: Prioritario | null;
  alCerrar: () => void;
  alEnviar: (motivo: MotivoNoSePudo, nota: string | null) => Promise<string | null>;
}) {
  const [motivo, setMotivo] = useState<MotivoNoSePudo | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [de, setDe] = useState<string | null>(null);
  useNoSePudoEnHoja(p ? `prioritario:${p.id}` : null);
  if ((p?.id ?? null) !== de) {
    setDe(p?.id ?? null);
    setMotivo(null);
    setNota("");
    setError(null);
  }
  async function enviar() {
    if (!motivo || enviando) return;
    setEnviando(true);
    const e = await alEnviar(motivo, nota.trim() || null);
    setEnviando(false);
    setError(e);
  }
  return (
    <Modal
      abierto={p !== null}
      alCerrar={alCerrar}
      titulo="No se pudo"
      descripcion={
        p ? `${textoDe(p)} · ${dondeEsta(p)} · le llega al jefe y sigue fijo` : undefined
      }
      tamano="chico"
      acciones={
        <>
          <Boton onClick={enviar} cargando={enviando} disabled={!motivo}>
            Avisar al jefe
          </Boton>
          <Boton variante="gris" onClick={alCerrar}>
            Cerrar
          </Boton>
        </>
      }
    >
      {/* «¿Por qué?» como lista titulada con palomita y la nota en el mismo grupo (m3). */}
      <div className="flex flex-col gap-3 pb-1" data-hoja-no-se-pudo="">
        <TituloDeGrupo>¿Por qué?</TituloDeGrupo>
        <GrupoAjustes>
          <ListaDeOpciones
            etiqueta="Motivo"
            aRas
            opciones={MOTIVOS_NO_SE_PUDO.map((m) => ({ valor: m.clave, titulo: m.texto }))}
            elegida={motivo}
            alElegir={(v) => setMotivo(v as MotivoNoSePudo)}
            deshabilitado={enviando}
          />
          <RenglonCampo
            etiqueta="Nota (opcional)"
            placeholder="Ej. está en tomografía"
            value={nota}
            maxLength={200}
            onChange={(e) => setNota(e.target.value)}
            enterKeyHint="done"
          />
        </GrupoAjustes>
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </div>
    </Modal>
  );
}

// ── Chip ─────────────────────────────────────────────────────────────────────────
/** Chip rojo «Prioritario del jefe» (nunca solo color: lleva la palabra). */
export function MarcaPrioritario({
  p,
  ahora,
  className,
  breve = false,
}: {
  p: Prioritario;
  ahora?: string;
  className?: string;
  /** Solo la palabra (celdas angostas). */
  breve?: boolean;
}) {
  return (
    <span
      data-marca-prioritario=""
      title={`${LEYENDA} · ${estadoCorto(p, ahora ?? new Date())}`}
      className={clases(
        "inline-flex items-center gap-1 rounded-[5px] bg-rojo-suave px-1.5 py-[1px] text-pie font-semibold whitespace-nowrap text-rojo-texto",
        className,
      )}
    >
      <Icono nombre="bandera" tamano={11} grosor={2.6} />
      {breve ? "Prioritario" : "Prioritario del jefe"}
    </span>
  );
}

// ── Franja del modo pendientes ────────────────────────────────────────────────────
type PropsFranja = {
  lectura: LecturaPrioritarios;
  ahora: string;
  alAbrirFicha: (estanciaId: string, pendienteId?: string) => void;
  /** El jefe la ve en lectura (su acción vive en el tablero y la ficha). */
  soloLectura?: boolean;
  alTocar?: (p: Prioritario) => void;
};

/** Lo que cambia de los prioritarios: lo ajeno y lo que se hizo aquí. */
export function useCambiosPrioritarios(activos: readonly Prioritario[], entrega = "") {
  const piso = usePiso();
  const [ocupado, alOcuparse] = useState(false);
  const cambios = useCambios(
    Object.fromEntries([
      ["entrega", entrega],
      ...activos.flatMap((p) => [
        [`p:${p.pendienteId}`, `${p.estanciaId} ${p.cama} ${textoDe(p)}`],
        [`j:${p.pendienteId}`, parteDelJefe(p)],
      ]),
    ]),
    activos
      .map((p) => p.pendienteId)
      .filter(piso.oculto)
      .join(),
    ocupado,
  );
  return { cambios, alOcuparse };
}
type CambiosPrioritarios = ReturnType<typeof useCambiosPrioritarios>;

export function FranjaPrioritarios(props: PropsFranja) {
  const { activos, entregaPedida: pedida } = props.lectura;
  const { cambios, ...suyos } = useCambiosPrioritarios(activos, pedida?.pedidaEn);
  return (
    <BajoElDedo cambios={cambios} className="contents">
      {pedida ? (
        <FranjaEntregaPedida pedida={pedida} ahora={props.ahora} soloLectura={props.soloLectura} />
      ) : null}
      <FranjaCola {...props} {...suyos} cambios={cambios} />
    </BajoElDedo>
  );
}

/**
 * El jefe pidió la entrega (0582): una línea fija, roja, para todos (los residentes y el jefe), que
 * lleva a la entrega. Se quita sola cuando la guardia entrega (o el jefe la da por entregada).
 */
export function FranjaEntregaPedida({
  pedida,
  ahora,
  soloLectura = false,
}: {
  pedida: NonNullable<LecturaPrioritarios["entregaPedida"]>;
  ahora: string;
  soloLectura?: boolean;
}) {
  return (
    <section
      data-franja-entrega-pedida=""
      aria-label="El jefe pidió la entrega de guardia"
      className="esquina-continua flex min-w-0 items-center gap-3 rounded-grupo border-l-4 border-rojo bg-rojo-suave px-3.5 py-2.5"
    >
      <Icono nombre="bandera" tamano={16} grosor={2.4} className="shrink-0 text-rojo-texto" />
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="text-subencabezado font-semibold text-rojo-texto">{pedida.nota}</b>
        <span className="text-pie text-texto-secundario">
          {[
            pedida.guardia ? `Guardia ${pedida.guardia}` : null,
            `pedida ${haceCuanto(pedida.pedidaEn, ahora)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      {soloLectura ? null : (
        <EnlaceTransicion
          href={RUTA_ENTREGA_GUARDIA}
          transicion="avanzar"
          className="inline-flex h-9 shrink-0 items-center rounded-full bg-rojo px-4 text-pie font-semibold text-sobre-rojo"
        >
          Entregar
        </EnlaceTransicion>
      )}
    </section>
  );
}

/**
 * Lo que cambió en su lugar. Sin tocarlo aquí: la lista, o «Voy yo» que pasa a «Hecho» en el mismo punto porque se tocó en
 * otro aparato. Y lo que trajo el toque propio: el siguiente prioritario, o «Hecho» donde estaba «Voy yo».
 * `prioritarios`: los que se ven.
 */
export const useCambioDePrioritarios = (prioritarios: readonly Prioritario[], cambios: Cambios) =>
  useRecorrida(
    prioritarios.map((p) => `${p.pendienteId}${p.loTengo ? ":mío" : ""}`).join(),
    cambios,
  );

function FranjaCola({
  lectura,
  ahora,
  alAbrirFicha: abrir,
  soloLectura = false,
  alTocar,
  cambios,
  alOcuparse,
}: PropsFranja & CambiosPrioritarios) {
  const { oculto } = usePiso();
  const activos = lectura.activos.filter((p) => !oculto(p.pendienteId));
  const { ajeno, propio } = useCambioDePrioritarios(activos, cambios);
  const recorrida = () => ajeno() || propio();
  const alAbrirFicha: PropsFranja["alAbrirFicha"] = (...a) => {
    if (!recorrida()) abrir(...a);
  };
  const acciones = useAccionesPrioritario(alAbrirFicha, false, () => !recorrida(), { alTocar });
  const { ocupado } = acciones;
  useLayoutEffect(() => alOcuparse(ocupado), [alOcuparse, ocupado]);
  const [abierta, setAbierta] = useState(false);
  const idCola = useId();
  const visibles = {
    ...lectura,
    activos,
    soyResidente: lectura.soyResidente && !soloLectura,
  };
  const sel = elQueSeMuestra(visibles);
  if (!sel) return null;
  const { p, boton, escalon } = sel;
  const cola = colaDe(visibles);
  const resto = cola.filter((x) => x.id !== p.id);
  const desde = haceCuanto(p.marcadaEn, ahora);
  const quien = estadoCorto(p, ahora);

  const listaCola = abierta ? (
    <ol id={idCola} className="flex list-none flex-col pl-0" data-cola-prioritarios="">
      {cola.map((x, i) => {
        const b =
          x.id === p.id
            ? null
            : visibles.soyResidente && !x.loTiene && !x.noSePudo && !x.para
              ? "voy_yo"
              : null;
        return (
          <li
            key={x.id}
            data-prioritario-cola={x.pendienteId}
            className={clases(
              "flex items-center gap-3 py-2",
              i > 0 && "shadow-[inset_0_0.5px_0_var(--color-separador)]",
            )}
          >
            <span className="w-5 shrink-0 text-center text-pie font-semibold text-rojo-texto tabular-nums">
              {i + 1}
            </span>
            <button
              type="button"
              className="flex min-w-0 flex-1 flex-col text-left"
              onClick={() => alAbrirFicha(x.estanciaId, x.pendienteId)}
            >
              <span className="truncate text-subencabezado font-semibold text-texto">
                {textoDe(x)} · {dondeEsta(x)}
              </span>
              <span className="truncate text-pie text-texto-secundario">
                {estadoCorto(x, ahora)} · prioritario {haceCuanto(x.marcadaEn, ahora)}
              </span>
            </button>
            {b ? (
              <BotonesPrioritario p={x} boton={b} relleno={false} acciones={acciones} compacto />
            ) : null}
          </li>
        );
      })}
    </ol>
  ) : null;

  const plegable =
    resto.length > 0 ? (
      <button
        type="button"
        aria-expanded={abierta}
        aria-controls={idCola}
        onClick={() => setAbierta(!abierta)}
        data-y-mas=""
        className="inline-flex items-center gap-1 self-start text-pie font-semibold text-rojo-texto"
      >
        {abierta
          ? "Ocultar la cola"
          : `y ${resto.length} más${
              resto.some((x) => x.loTiene)
                ? ` · ${resto
                    .filter((x) => x.loTiene)
                    .map((x) => corto(x.loTiene))
                    .join(", ")}`
                : ""
            }`}
        <Icono nombre={abierta ? "chevron-arriba" : "chevron-abajo"} tamano={12} grosor={2.6} />
      </button>
    ) : null;

  if (escalon) {
    // La franja ES la tarjeta «Ahora» (escalón 1): un solo botón relleno en la pantalla.
    return (
      <section
        key={p.id}
        data-ahora="prioritario"
        data-franja-prioritarios="tarjeta"
        aria-label="Prioritarios del jefe"
        className="esquina-continua flex min-w-0 flex-col gap-2.5 rounded-grupo border-l-4 border-rojo bg-superficie px-4 py-3.5 lg:py-3"
      >
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-rojo text-sobre-rojo"
            >
              <Icono nombre="bandera" tamano={18} grosor={2.4} />
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="text-pie font-semibold text-rojo-texto">
                Prioritarios del jefe{cola.length > 1 ? ` (${cola.length})` : ""} · {LEYENDA}
              </span>
              <button
                type="button"
                className="text-left text-encabezado font-semibold text-texto text-pretty"
                onClick={() => alAbrirFicha(p.estanciaId, p.pendienteId)}
              >
                {textoDe(p)} · {dondeEsta(p)}
              </button>
              <span className="text-subencabezado text-texto-secundario">
                {[quien, `prioritario ${desde}`, p.nota ? `«${p.nota}»` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          </div>
          <BotonesPrioritario p={p} boton={boton} relleno acciones={acciones} />
        </div>
        {plegable}
        {listaCola}
        {acciones.hoja}
      </section>
    );
  }

  // Línea fija que informa: lo lleva otra persona, espera al jefe o quien mira no toma.
  return (
    <section
      data-franja-prioritarios="linea"
      aria-label="Prioritarios del jefe"
      className="esquina-continua flex min-w-0 flex-col gap-1.5 rounded-grupo border-l-4 border-rojo bg-rojo-suave px-3.5 py-2.5"
    >
      <button
        type="button"
        onClick={() => alAbrirFicha(p.estanciaId, p.pendienteId)}
        className="flex min-w-0 items-start gap-2 text-left"
      >
        <Icono
          nombre="bandera"
          tamano={15}
          grosor={2.6}
          className="mt-0.5 shrink-0 text-rojo-texto"
        />
        <span className="min-w-0 text-subencabezado text-texto">
          <span className="font-semibold text-rojo-texto">
            Prioritario del jefe{cola.length > 1 ? ` (${cola.length})` : ""}
          </span>{" "}
          · {textoDe(p)} · {dondeEsta(p)} · {quien} · {desde}
        </span>
      </button>
      {plegable}
      {listaCola}
      {acciones.hoja}
    </section>
  );
}

// ── Ficha ─────────────────────────────────────────────────────────────────────────
/** Arriba de los pendientes de la ficha: los prioritarios de este paciente, con su botón. */
export function BloquePrioritarioFicha({
  prioritarios,
  soyResidente,
  ahora,
  extremo,
}: {
  prioritarios: Prioritario[];
  soyResidente: boolean;
  ahora: string;
  /** Acciones del jefe (quitar prioridad). */
  extremo?: (p: Prioritario) => ReactNode;
}) {
  const { cambios, alOcuparse } = useCambiosPrioritarios(prioritarios);
  const { oculto } = usePiso();
  const visibles = prioritarios.filter((p) => !oculto(p.pendienteId));
  const { ajeno, propio } = useCambioDePrioritarios(visibles, cambios);
  const acciones = useAccionesPrioritario(undefined, true, () => !ajeno() && !propio());
  const { ocupado } = acciones;
  useLayoutEffect(() => alOcuparse(ocupado), [alOcuparse, ocupado]);
  if (visibles.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-prioritarios-ficha="">
      {visibles.map((p) => {
        const b =
          soyResidente && !p.noSePudo && (p.loTengo || (!p.loTiene && (!p.para || p.paraMi)))
            ? p.loTengo
              ? "hecho"
              : "voy_yo"
            : null;
        return (
          <div
            key={p.id}
            data-prioritario-ficha={p.pendienteId}
            className="esquina-continua flex flex-col gap-2 rounded-grupo border-l-4 border-rojo bg-rojo-suave px-3.5 py-2.5"
          >
            <div className="flex items-start gap-2">
              <Icono
                nombre="bandera"
                tamano={15}
                grosor={2.6}
                className="mt-0.5 shrink-0 text-rojo-texto"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-pie font-semibold text-rojo-texto">{LEYENDA}</span>
                <span className="text-subencabezado font-semibold text-texto">{textoDe(p)}</span>
                <span className="text-pie text-texto-secundario">
                  {[
                    estadoCorto(p, ahora),
                    `prioritario ${haceCuanto(p.marcadaEn, ahora)}`,
                    p.nota ? `«${p.nota}»` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              {extremo?.(p)}
            </div>
            {/* En la ficha manda el botón azul de «qué sigue»: aquí, tintado. */}
            <BotonesPrioritario p={p} boton={b} relleno={false} acciones={acciones} compacto />
          </div>
        );
      })}
      {acciones.hoja}
    </div>
  );
}

// ── Aviso dentro de la app y sondeo ─────────────────────────────────────────────
/** Cada cuánto se pregunta la versión con la pestaña a la vista. */
const SONDEO_MS = 25_000;

/**
 * El aviso de prioritarios (una sola hoja por persona; si hay varios, una lista) y el sondeo de la
 * versión. No interrumpe una captura: si ya hay un diálogo abierto, espera a que se cierre.
 * «Enterado» registra el visto de cada aviso; la franja fija se queda.
 */
export function VigiaPrioritarios({
  version,
  ...pagina
}: {
  version: string | null;
  avisos: AvisoPrioritario[];
  activos: Prioritario[];
  ahora: string;
}) {
  const router = useRouter();
  // Lo que la pantalla leyó después que su página (avisos-del-jefe.ts) va primero.
  const leidos = useAvisosLeidos();
  const { avisos, activos } = leidos ?? pagina;
  const ahora = leidos?.generadoEn || pagina.ahora;
  const llegando = useLlegando();
  const deshacer = useDeshacerALaVista();
  const vista = useRef(version);
  const [cerrados, setCerrados] = useState<ReadonlySet<string>>(() => new Set());
  const [libre, setLibre] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sondeo: solo con la pestaña visible; si la versión cambió, datos frescos de la pantalla. Si ella sabe leer lo del
  // servicio sin su lista de pacientes, eso; si no, entera.
  useEffect(() => {
    // Con cada página, aunque diga la misma versión: pudo salir antes que lo último que se leyó suelto.
    vista.current = version;
  }, [version, pagina.ahora]);
  useEffect(() => {
    let vivo = true;
    async function preguntar() {
      if (document.visibilityState !== "visible") return;
      const v = await leerAparte("versionPrioritarios").catch(fallaDeAccionCallada);
      if (!vivo || v === null) return;
      if (vista.current !== null && v !== vista.current) {
        vista.current = v;
        const listo = await avisosDelJefe.releer()?.catch(() => false);
        if (vivo && !listo) router.refresh();
      } else vista.current = v;
    }
    const t = window.setInterval(preguntar, SONDEO_MS);
    const alVolver = () => {
      if (document.visibilityState === "visible") void preguntar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vivo = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [router]);

  const pendientes = avisos.filter((a) => !cerrados.has(clave(a)));
  const porId = new Map(activos.map((p) => [p.id, p]));
  const lista = pendientes
    .map((a) => ({ a, p: porId.get(a.prioridadId) }))
    .filter((x): x is { a: AvisoPrioritario; p: Prioritario } => Boolean(x.p));

  // No interrumpe un formulario o una hoja abiertos: espera a que no haya otro diálogo.
  const hay = lista.length > 0;
  useEffect(() => {
    if (!hay) return;
    const revisar = () =>
      setLibre(
        ![...document.querySelectorAll("dialog[open]")].some(
          (d) => !d.querySelector("[data-aviso-prioritario]"),
        ),
      );
    revisar();
    const t = window.setInterval(revisar, 1500);
    return () => window.clearInterval(t);
  }, [hay]);

  async function enterado() {
    if (enviando) return;
    setEnviando(true);
    setError(null);
    const claves = lista.flatMap((x) => x.a.claves);
    const r = await enteradoAccion(claves).catch(siFallaLaAccion(() => null));
    setEnviando(false);
    if (!r || !r.ok) {
      setError(r && !r.ok ? r.error : "No hubo conexión. Toca «Enterado» de nuevo.");
      return;
    }
    setCerrados(new Set([...cerrados, ...lista.map((x) => clave(x.a))]));
  }

  // Con lo último del módulo a la vista no se avisa: pudo decir «Enterado» desde entonces.
  // Ni encima de un «Deshacer», que se va solo: espera a que se use o se vaya, y sale.
  const abierta = hay && libre && !llegando && !deshacer;
  return (
    <Modal
      abierto={abierta}
      alCerrar={enterado}
      cerrarConVelo={false}
      tamano="chico"
      titulo={
        <span className="flex items-center gap-2.5" data-titulo-aviso-prioritario="">
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-rojo text-sobre-rojo"
          >
            <Icono nombre="bandera" tamano={16} grosor={2.4} />
          </span>
          {tituloAvisos(lista.map((x) => x.a))}
        </span>
      }
      acciones={
        <Boton onClick={enterado} cargando={enviando} data-enterado="">
          Enterado
        </Boton>
      }
    >
      <ul className="flex list-none flex-col gap-2.5 pb-1 pl-0" data-aviso-prioritario="">
        {lista.map(({ a, p }) => {
          const l = lineaAviso(a, p, textoDe(p), ahora);
          return (
            <li key={clave(a)} data-aviso={a.clase} className="flex flex-col">
              <span className="text-subencabezado font-semibold text-texto">{l.titulo}</span>
              <span className="text-pie text-texto-secundario">{l.detalle}</span>
            </li>
          );
        })}
        <li className="text-pie text-texto-secundario">
          Queda fijo arriba de Resumen de piso hasta que se resuelva.
        </li>
        {error ? (
          <li role="alert" className="text-pie text-rojo-texto">
            {error}
          </li>
        ) : null}
      </ul>
    </Modal>
  );
}

const clave = (a: AvisoPrioritario) =>
  `${a.prioridadId}:${a.ronda}:${a.claves.map((c) => c.desde).join(",")}`;
