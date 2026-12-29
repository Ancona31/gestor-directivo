"use client";

/**
 * Egresar a quien tiene cirugía programada (1464, maqueta aprobada docs/maquetas/egresar-con-cirugia): la alerta dice el día y pide
 * el motivo; con él, la hoja «Egreso» dice qué se cancela y se confirma. Lo que falte (unidad, servicio, pendientes) se pregunta en
 * medio, en el embudo de siempre. Cancelar no cambia nada: la base quita la cirugía en el mismo guardado del egreso, y no antes.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import { useReloj } from "@/componentes/RelojDelHospital";
import {
  Aviso,
  Boton,
  CampoEmbudo,
  FilaLista,
  Icono,
  Lista,
  TarjetaModal,
  clases,
  clasesBoton,
  type NombreIcono,
} from "@/componentes/ui";
import { egresarAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { mostrarResultado } from "@/app/(personal)/_piso/resultado-egreso";
import { textoEgresoCambioServicio } from "@/lib/dominio/censo";
import {
  alCancelar,
  cirugiaPrincipal,
  cambiosDeSuCirugia,
  loVistoDeSuCirugia,
  conElMotivo,
  detalleDeLaAlerta,
  LARGO_CAUSA_EGRESO,
  loQueSeCancela,
  loQueSeCancelo,
  OTRA_CAUSA,
  planConCirugia,
  respuestasPrevistas,
  textoConfirmarConCirugia,
  textoMotivo,
  tituloDeLaAlerta,
  type CirugiaDelEgreso,
  type LoVistoDeSuCirugia,
  type MotivoPrevisto,
} from "@/lib/dominio/censo/egreso-con-cirugia";
import { fechaLarga } from "@/lib/dominio/quirofano/dia";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import { noSabemos } from "@/lib/navegacion/acciones";
import type { LoVistoDelEmbudo } from "@/lib/dominio/censo/lo-visto";
import { YA_ESTABA_EGRESADO } from "@/lib/dominio/censo/salidas";
import {
  aGuardado,
  ConHecho,
  hechoSinAmbulancia,
  Resuelto,
  useBorradorSalida,
  type PacienteSalida,
} from "./EmbudosSalida";
import { EmbudoPasos, type ControlDelPaso, type ResultadoGuardado } from "./EmbudoPasos";
import { FotoFormato } from "./FotoFormato";
import { RenglonesCirugia } from "./RenglonesCirugia";
import {
  AHORA_EGRESO,
  egresaDeVerdad,
  notaPrioritarioAlEgreso,
  pasosEgreso,
  pasosEgresoConCirugia,
  PASOS_DE_LA_ALERTA,
  preguntaAmbulancia,
  RESUMEN,
  textoConfirmarEgreso,
  textoHoraEgreso,
  textoRespuesta,
  type ContextoEgreso,
  type OpcionPaso,
  type Respuestas,
} from "./flujo-salidas";

const ICONOS: Record<string, NombreIcono> = {
  no_quiere: "error",
  alta_voluntaria: "lapiz",
  no_necesita: "estetoscopio",
  traslado: "edificio",
  defuncion: "cruz",
  [OTRA_CAUSA]: "mas-opciones",
  cambio_servicio: "edificio",
  otra: "lapiz",
};
const EN_LA_TARJETA: readonly string[] = [...PASOS_DE_LA_ALERTA, RESUMEN];
/** Sin nombre propio en el resumen de la hoja: ya se dicen en su lugar. */
const YA_DICHO = /^(qx|hora)|_txt$/;

export const BORRADOR_CON_CIRUGIA = "egreso-con-cirugia";

export function EgresoConCirugia({
  p,
  contexto,
  cirugias,
  previsto,
  aviso,
}: {
  p: PacienteSalida;
  contexto: ContextoEgreso;
  cirugias: readonly CirugiaDelEgreso[];
  /** El motivo que ya se dijo, si esperaba la ambulancia. */
  previsto: MotivoPrevisto | null;
  /** La programaron mientras se egresaba, o cambió después de guardar el motivo. */
  aviso?: ReactNode;
}) {
  const borrador = useBorradorSalida(p, BORRADOR_CON_CIRUGIA, "Egreso");
  const router = useRouter();
  // La misma al reintentar: si otra persona ya lo regresó, no lo vuelve a sacar (1376).
  const clave = useRef(crypto.randomUUID());
  const reloj = useReloj();
  const ctx = useMemo(
    () => ({ ...contexto, ahora: reloj.ahora(), zona: reloj.zona }),
    [contexto, reloj],
  );
  const principal = cirugiaPrincipal(cirugias)!;
  // Con una por cerrar no se sigue, aunque el motivo ya esté dicho.
  const dicho = principal.porCerrar ? null : previsto;
  const inicial = useMemo<Respuestas>(
    () => ({
      hora: AHORA_EGRESO,
      ...(contexto.servicioInicial ? { cs: contexto.servicioInicial } : {}),
      ...respuestasPrevistas(dicho, contexto),
    }),
    [contexto, dicho],
  );
  // Con qué a la vista se contesta: si otra persona lo cambia, se avisa donde se esté y el primer toque no guarda.
  const ademas = useMemo(() => {
    const ahora = loVistoDeSuCirugia(cirugias, previsto);
    return {
      ahora: JSON.stringify(ahora),
      cambios: (antes: string) =>
        cambiosDeSuCirugia(JSON.parse(antes) as LoVistoDeSuCirugia, ahora),
    };
  }, [cirugias, previsto]);
  const pasos = useCallback(
    (a: Respuestas) => pasosEgresoConCirugia(a, ctx, inicial, contexto.tipoInicial),
    [ctx, inicial, contexto.tipoInicial],
  );

  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => {
        const alGuardar = async (
          a: Respuestas,
          _: OpcionPaso | null,
          loVisto: LoVistoDelEmbudo | null,
        ): Promise<ResultadoGuardado> => {
          const plan = planConCirugia(a, ctx, cirugias, previsto);
          const r = await egresarAccion(p.estanciaId, plan, clave.current, loVisto).catch(
            noSabemos,
          );
          if (!r.ok) {
            // Lo que cambió (su cirugía, un pendiente, un prioritario) se vuelve a leer para enseñarlo.
            if (r.codigo === "regla" && !r.error.startsWith(YA_ESTABA_EGRESADO)) router.refresh();
            return aGuardado(r);
          }
          if (!r.valor.egresado || !egresaDeVerdad(plan)) {
            listo(hechoSinAmbulancia(p, plan, contexto.estado, true));
            return { ok: true };
          }
          const v = conElMotivo(a, ctx);
          const defuncion = plan.tipo === "defuncion";
          const cambio = plan.tipo === "cambio_servicio";
          mostrarResultado({
            tipo: "egresado",
            estanciaId: p.estanciaId,
            paciente: p.nombre,
            cama: p.cama,
            camaAjena: p.camaAjena,
            titulo: defuncion
              ? "Defunción registrada"
              : cambio
                ? "Egresado · Pasa a otro servicio"
                : `Egresado · ${textoConfirmarEgreso(v).replace("Egresar · ", "")}`,
            detalle:
              [
                p.cama && !p.camaAjena ? `Cama ${p.cama} libre` : null,
                cambio ? textoEgresoCambioServicio(plan.destino ?? null, plan.cama) : null,
                plan.destino && !cambio ? `A ${plan.destino}` : null,
                r.valor.registradoDespues && r.valor.egresoEn
                  ? `${defuncion ? "A las" : "Egresó"} ${textoHoraEgreso(r.valor.egresoEn, reloj.ahora(), reloj.zona)}, registrado después`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ") || null,
            icono: defuncion ? "documento" : cambio ? "edificio" : "puerta",
            color: defuncion ? "gris" : cambio ? "morado" : "verde",
            // Repetido (no llegó la respuesta): esta vez no quitó nada; se dice lo que se veía.
            seCancelo: loQueSeCancelo(
              r.valor.quitadas ??
                cirugias.map((c) => ({
                  ...c,
                  material: c.material && { que: c.material.que, cancelado: true },
                })),
              textoMotivo(a),
            ),
            egreso: r.valor.egreso,
            confirmados: cirugias.flatMap((c) => (c.material?.confirmado ? [c.material.que] : [])),
          });
          salir();
          return { ok: true };
        };
        return (
          <EmbudoPasos
            borrador={borrador}
            ademas={ademas}
            titulo={() => "Egreso"}
            resuelto={<Resuelto p={p} />}
            pasos={pasos}
            inicial={inicial}
            loMiraLaBase={(a) => (a.pend === "uno_por_uno" ? ["pendientes"] : [])}
            aparte={{
              pasos: EN_LA_TARJETA,
              pintar: (c) => (
                <Tarjeta
                  p={p}
                  ctx={ctx}
                  cirugias={cirugias}
                  previsto={previsto}
                  principal={principal}
                  c={
                    c.paso === "qx" && aviso && !c.hayCambios
                      ? {
                          ...c,
                          avisos: (
                            <>
                              {aviso}
                              {c.avisos}
                            </>
                          ),
                        }
                      : c
                  }
                />
              ),
            }}
            alGuardar={alGuardar}
            alSalir={salir}
          />
        );
      }}
    />
  );
}

/** Una sola tarjeta para la alerta, «Otra causa» y la hoja: cambia lo de adentro. */
function Tarjeta({
  p,
  ctx,
  cirugias,
  previsto,
  principal,
  c,
}: {
  p: PacienteSalida;
  ctx: ContextoEgreso;
  cirugias: readonly CirugiaDelEgreso[];
  previsto: MotivoPrevisto | null;
  principal: CirugiaDelEgreso;
  c: ControlDelPaso;
}) {
  const idTitulo = useId();
  const cuerpo = useRef<HTMLDivElement>(null);
  const hoja = c.paso === RESUMEN && !principal.porCerrar;
  // Al cambiar de pregunta el foco va a su campo o a su título, para que se lea.
  useEffect(() => {
    if (!c.abierto) return;
    const d = cuerpo.current;
    (
      d?.querySelector<HTMLElement>("[data-autofocus]") ??
      d?.querySelector<HTMLElement>("[data-titulo]")
    )?.focus({ preventScroll: true });
  }, [c.abierto, c.paso]);
  return (
    <TarjetaModal
      abierto={c.abierto}
      alCerrar={c.cerrar}
      // La hoja ya tiene lo contestado: un toque afuera no lo tira.
      cerrarConGesto={!hoja}
      ancho={hoja ? 500 : 460}
      className="rounded-[1.75rem]"
      aria-labelledby={idTitulo}
    >
      <div
        ref={cuerpo}
        key={hoja ? "hoja" : c.paso}
        data-prueba={hoja ? "hoja-egreso-con-cirugia" : "alerta-cirugia-programada"}
        className="flex min-h-0 flex-1 flex-col motion-safe:animate-[fundir_var(--duracion-rapida)_both]"
      >
        {principal.porCerrar ? (
          <PorCerrar p={p} cirugia={principal} c={c} idTitulo={idTitulo} />
        ) : hoja ? (
          <Hoja p={p} ctx={ctx} cirugias={cirugias} c={c} idTitulo={idTitulo} />
        ) : (
          <Alerta
            p={p}
            ctx={ctx}
            cirugias={cirugias}
            cirugia={principal}
            previsto={previsto}
            c={c}
            idTitulo={idTitulo}
          />
        )}
      </div>
    </TarjetaModal>
  );
}

function Encabezado({
  id,
  titulo,
  grande,
  children,
}: {
  id: string;
  titulo: string;
  grande?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="px-1">
      <h2
        id={id}
        data-titulo
        tabIndex={-1}
        className={clases(
          "text-balance text-texto outline-none",
          grande ? "text-titulo-1" : "text-titulo-2",
        )}
      >
        {titulo}
      </h2>
      <p className="mt-1 text-subencabezado text-texto-secundario">{children}</p>
    </div>
  );
}

function Cancelar({ texto, c }: { texto: string; c: ControlDelPaso }) {
  return (
    <Boton
      variante="gris"
      ancho="completo"
      tamano="grande"
      forma="redondeada"
      onClick={c.cerrar}
      disabled={c.enviando}
    >
      <span className="flex flex-col items-center py-1">
        Cancelar
        <span className="text-pie font-normal text-texto">{texto}</span>
      </span>
    </Boton>
  );
}

const cajaDesplazable =
  "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-5 pb-3";
const pieFijo = "flex shrink-0 flex-col gap-2 px-4 pt-2 pb-5";

function PorCerrar({
  p,
  cirugia,
  c,
  idTitulo,
}: {
  p: PacienteSalida;
  cirugia: CirugiaDelEgreso;
  c: ControlDelPaso;
  idTitulo: string;
}) {
  return (
    <>
      <div data-desplazable className={cajaDesplazable}>
        <Encabezado id={idTitulo} titulo={tituloDeLaAlerta(cirugia)}>
          {detalleDeLaAlerta(p.nombre, cirugia)}
        </Encabezado>
        <p className="px-1 text-cuerpo text-texto">
          Puede que ya lo operaran. Antes de egresarlo, cierra la cirugía. Si no se operó, ahí mismo
          lo dices.
        </p>
      </div>
      <div className={pieFijo}>
        <Link
          href={`${RUTA_CIERRE}/${cirugia.id}`}
          className={clasesBoton({ ancho: "completo", tamano: "grande", forma: "redondeada" })}
        >
          Cerrar la cirugía
        </Link>
        <Cancelar texto="No cambia nada" c={c} />
      </div>
    </>
  );
}

function Alerta({
  p,
  ctx,
  cirugias,
  cirugia,
  previsto,
  c,
  idTitulo,
}: {
  p: PacienteSalida;
  ctx: ContextoEgreso;
  cirugias: readonly CirugiaDelEgreso[];
  cirugia: CirugiaDelEgreso;
  previsto: MotivoPrevisto | null;
  c: ControlDelPaso;
  idTitulo: string;
}) {
  const paso = c.lista.find((x) => x.id === c.paso);
  if (!paso) return null;
  const primera = paso.id === "qx";
  const causa = c.a.qx_causa ?? "";
  const anterior = ctx.tipoInicial ?? previsto?.motivo;
  const motivoAnterior =
    anterior === "cambio_servicio" || anterior === "otra" ? OTRA_CAUSA : anterior;
  return (
    <>
      <div data-desplazable data-paso={c.paso} className={cajaDesplazable}>
        <Encabezado id={idTitulo} titulo={primera ? tituloDeLaAlerta(cirugia) : paso.pregunta}>
          {primera ? (
            <>
              {detalleDeLaAlerta(p.nombre, cirugia, cirugias)}
              <br />
              <b className="text-texto">{paso.pregunta}</b>
            </>
          ) : (
            [
              p.nombre,
              cirugia.esHoy
                ? "programado para hoy"
                : cirugia.fecha
                  ? `programado para el ${fechaLarga(cirugia.fecha)}`
                  : "cirugía por programar",
            ].join(" · ")
          )}
        </Encabezado>
        {c.avisos}
        {primera && cirugia.esHoy ? (
          <p className="rounded-[0.875rem] bg-naranja-suave px-3.5 py-2.5 text-pie text-texto">
            Si se egresa hoy, la cirugía queda como suspendida. La defunción no cuenta como
            suspensión.
          </p>
        ) : null}
        {paso.entrada ? (
          <CampoEmbudo
            etiqueta={paso.entrada.etiqueta}
            nombreCampo={paso.id}
            valor={causa}
            alCambiar={(t) => c.poner({ qx_causa: t })}
            contador={LARGO_CAUSA_EGRESO}
            enfocar
            alEnter={() => causa.trim() && c.continuar()}
          />
        ) : (
          <Lista aria-label={paso.pregunta}>
            {(paso.opciones ?? []).map((o) => (
              <FilaLista
                key={o.valor}
                id={`o-${paso.id}-${o.valor}`}
                inicio={
                  <Icono nombre={ICONOS[o.valor]} tamano={20} className="shrink-0 text-acento" />
                }
                titulo={o.titulo}
                detalle={o.descripcion}
                seleccionada={
                  c.a[paso.id] === o.valor || (primera && !c.a.qx && o.valor === motivoAnterior)
                }
                onClick={() => c.elegir(paso.id, o.valor)}
              />
            ))}
          </Lista>
        )}
      </div>
      <div className={pieFijo}>
        {paso.entrada ? (
          <Boton
            ancho="completo"
            tamano="grande"
            forma="redondeada"
            disabled={!causa.trim() || c.ocupado}
            onClick={c.continuar}
          >
            Continuar
          </Boton>
        ) : null}
        {primera ? null : (
          <Boton variante="plano" ancho="completo" onClick={c.atras}>
            Atrás
          </Boton>
        )}
        <Cancelar texto={alCancelar(cirugia)} c={c} />
      </div>
    </>
  );
}

/** Dos o tres respuestas a la vista, con una elegida (la maqueta: «¿Cómo se va?»). */
function Eleccion({
  titulo,
  opciones,
  valor,
  alElegir,
}: {
  titulo: string;
  opciones: readonly { valor: string; titulo: string; detalle?: string }[];
  valor: string | undefined;
  alElegir: (v: string) => void;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="mx-1.5 text-pie font-semibold text-texto-secundario">{titulo}</h3>
      <div role="group" aria-label={titulo} className="flex gap-2">
        {opciones.map((o) => (
          <button
            key={o.valor}
            type="button"
            aria-pressed={valor === o.valor}
            onClick={() => alElegir(o.valor)}
            className={clases(
              "boton-resorte esquina-continua flex min-h-[60px] min-w-0 flex-1 flex-col items-center justify-center rounded-[1rem] border-2 px-1.5 py-1.5 text-center text-subencabezado font-semibold text-texto",
              valor === o.valor
                ? "border-acento bg-acento-suave"
                : "border-transparent bg-superficie",
            )}
          >
            {o.titulo}
            {o.detalle ? <span className="text-pie font-normal">{o.detalle}</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}

const AMBULANCIA = [
  { valor: "disponible", titulo: "Sí, ya está" },
  { valor: "no_solicitada", titulo: "Hay que pedirla" },
  { valor: "solicitada", titulo: "Ya se pidió, no hay" },
] as const;

function Hoja({
  p,
  ctx,
  cirugias,
  c,
  idTitulo,
}: {
  p: PacienteSalida;
  ctx: ContextoEgreso;
  cirugias: readonly CirugiaDelEgreso[];
  c: ControlDelPaso;
  idTitulo: string;
}) {
  const v = conElMotivo(c.a, ctx);
  const plan = planConCirugia(c.a, ctx, cirugias);
  const defuncion = plan.tipo === "defuncion";
  const conMedio = pasosEgreso(v, ctx, {}).some((x) => x.id === "medio");
  const faltaAmbulancia = conMedio && preguntaAmbulancia(v, ctx) && !v.amb;
  const seVa = faltaAmbulancia || egresaDeVerdad(plan);
  const hora = c.lista.find((x) => x.id === "hora");
  const nota = ctx.pendientes.some((x) => x.prioritario)
    ? notaPrioritarioAlEgreso(plan.tipo)
    : null;
  const sugerido = ctx.ambulanciaSugerida ? "ambulancia" : "propios_medios";
  const cambiar = (id: string, que: string) => (
    <Boton
      variante="plano"
      tamano="compacto"
      disabled={c.ocupado}
      aria-label={`Cambiar ${que.toLowerCase()}`}
      onClick={() => c.editar(id)}
    >
      Cambiar
    </Boton>
  );
  const renglon = (id: string, etiqueta: string, valor: string) => (
    <FilaLista
      key={id}
      className="[&>div]:py-0"
      titulo={<span className="text-pie text-texto-secundario">{etiqueta}</span>}
      detalle={<span className="text-cuerpo font-semibold text-texto">{valor}</span>}
      extremo={cambiar(id, etiqueta)}
    />
  );
  return (
    <>
      <div className="flex shrink-0 items-center justify-between px-3 pt-3 pb-1">
        <button
          type="button"
          onClick={c.atras}
          disabled={c.ocupado}
          className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio inline-flex h-11 items-center gap-0.5 rounded-full pr-4 pl-2.5 text-cuerpo font-semibold text-acento disabled:opacity-40"
        >
          <Icono nombre="chevron-derecha" tamano={20} grosor={2.4} className="rotate-180" />
          Atrás
        </button>
        <button
          type="button"
          onClick={c.cerrar}
          disabled={c.enviando}
          aria-label="Cerrar"
          className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio inline-flex size-11 items-center justify-center rounded-full text-texto disabled:opacity-40"
        >
          <Icono nombre="cruz" tamano={18} grosor={2.4} />
        </button>
      </div>
      <div data-desplazable data-paso={c.paso} className={clases(cajaDesplazable, "pt-1!")}>
        <Encabezado id={idTitulo} titulo={defuncion ? "Egreso por defunción" : "Egreso"} grande>
          {[p.nombre, p.cama ? `cama ${p.cama}` : null].filter(Boolean).join(" · ")}
        </Encabezado>
        {c.avisos}
        <Lista>
          {renglon("qx", "Motivo", textoMotivo(c.a))}
          {c.lista
            .filter((x) => !YA_DICHO.test(x.id) && !x.sinResumen)
            .map((x) => renglon(x.id, x.resumen, textoRespuesta(x, c.a)))}
          {conMedio && ctx.yaSeFue && v.medio === "ambulancia" ? (
            // Ya contestada con «Ya se fue»: no se pregunta, pero se ve.
            <FilaLista
              className="[&>div]:py-0"
              titulo={<span className="text-pie text-texto-secundario">Ambulancia</span>}
              detalle={
                <span className="text-cuerpo font-semibold text-texto">Ya se fue en ella</span>
              }
            />
          ) : null}
        </Lista>
        {conMedio ? (
          <Eleccion
            titulo="¿Cómo se va?"
            valor={v.medio}
            opciones={[
              { valor: "propios_medios", titulo: "Por sus medios" },
              { valor: "ambulancia", titulo: "En ambulancia" },
            ].map((o) => ({ ...o, detalle: o.valor === sugerido ? "Sugerido" : undefined }))}
            alElegir={(medio) => c.poner({ medio, amb: undefined })}
          />
        ) : null}
        {conMedio && preguntaAmbulancia(v, ctx) ? (
          <Eleccion
            titulo="¿Ya está la ambulancia?"
            valor={v.amb}
            opciones={AMBULANCIA}
            alElegir={(amb) => c.poner({ amb })}
          />
        ) : null}
        {seVa ? (
          <RenglonesCirugia
            titulo="Al egresar se cancela"
            renglones={loQueSeCancela(cirugias)}
            tono="rojo"
          />
        ) : (
          <Aviso tono="info" titulo="Todavía no se cancela nada">
            Se queda en alta demorada, sin ambulancia. La cirugía, su sala y su material se cancelan
            cuando se vaya; el motivo queda anotado.
          </Aviso>
        )}
        {plan.tipo === "alta_voluntaria" ? <FotoFormato estanciaId={p.estanciaId} /> : null}
        {nota ? (
          <p className="mx-1.5 text-pie text-texto-secundario">
            Lo que el jefe marcó como prioritario se cierra como «{nota}» y él lo ve.
          </p>
        ) : null}
      </div>
      <div className={clases(pieFijo, "gap-1")}>
        <Boton
          variante={seVa && !defuncion ? "peligro" : "primario"}
          ancho="completo"
          tamano="grande"
          forma="redondeada"
          disabled={faltaAmbulancia || c.ocupado}
          aria-busy={c.enviando || undefined}
          className={defuncion ? "bg-texto! text-fondo!" : undefined}
          onClick={c.guardar}
        >
          {c.enviando
            ? "Guardando…"
            : faltaAmbulancia
              ? "Di si ya está la ambulancia"
              : textoConfirmarConCirugia(plan, cirugias.length > 1)}
        </Boton>
        {seVa && hora ? (
          <div className="flex items-center justify-center gap-1 text-pie text-texto-secundario">
            {hora.resumen}: {c.a.hora === AHORA_EGRESO ? "ahora" : textoRespuesta(hora, c.a)}
            {cambiar("hora", hora.resumen)}
          </div>
        ) : null}
      </div>
    </>
  );
}
