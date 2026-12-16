"use client";

/**
 * La tarjeta de un paciente en el pase de visita (propuesta §2.4; maqueta
 * docs/maquetas/pase-de-visita-y-modo-pendientes.html, `.tj` y `.tarjE`). La misma para residente,
 * médico de base y jefe: solo cambia el botón del renglón. «Le falta» se resume («… y 2 más»). Usa
 * las piezas de la ficha (chip de estado, «Sigue igual», `piso.resolver` con las hojas del ciclo,
 * corregir diagnóstico) para no divergir de ella.
 *
 * n2 (Ángel, 8 dic; maqueta docs/especificacion/origen/maquetas/tarjeta-del-pase.html):
 *  - «Evidencia reciente» bajo los laboratorios (Evidencia.tsx): solo si hay fotos.
 *  - Los pendientes ya no se cortan con «y N más · abrir ficha»: la lista COMPLETA va en un
 *    recuadro que se desplaza por dentro (CajaDesplaza): en el teléfono, al menos 3 renglones y un
 *    asomo (menos con «Sigue igual», con la tira de evidencia o en pantallas bajas) y crece hasta
 *    ocupar el alto libre de la tarjeta; 5 en el iPad y la computadora. Prioritarios arriba y luego
 *    lo más reciente.
 *  - «Lo último» completo en el iPad y la computadora (recuadro de 5); en el teléfono, 2 renglones.
 *
 * En el teléfono la tarjeta tiene el alto que le deja la pantalla. Sus bloques NUNCA se encogen
 * (`shrink-0`): con alturas fijas y bloques encogibles, en un iPhone con la barra de Safari
 * (~580 px útiles) el diagnóstico quedaba cortado a media línea y los pendientes se dibujaban
 * encima de «Lo último» (4 dic). Si en una pantalla baja no cabe todo, la tarjeta se desplaza por
 * dentro; «＋ Pendiente» y «Visto» siguen fijos abajo y la barra, los filtros y la tira, arriba.
 */
import {
  BurbujaReprogramar,
  MarcaLabsAlterados,
  MarcaSinProtocolo,
} from "@/componentes/censo/MarcaReprogramar";
import { leyendaLabsAlterados, leyendaSinProtocolo } from "@/lib/dominio/censo/sin-protocolo";
import { useState, type ReactNode } from "react";
import { clases, EnlaceTransicion } from "@/componentes/ui";
import { ChipEstado } from "@/componentes/censo/ChipEstado";
import { lineaOperado } from "@/lib/dominio/censo/quirofano-en-piso";
import { MarcaRecienIngresado } from "@/componentes/censo/MarcaRecienIngresado";
import { MarcaParaTi } from "../../_piso/Asignados";
import { MarcaOmisiones } from "../../_piso/Series";
import { TextoCama } from "@/componentes/censo/TextoCama";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  abreviaturaEspera,
  ETIQUETA_PENDIENTE,
  haceCuanto,
  nombreCorto,
  textoEsperaCama,
  textoManejoConjunto,
  textoVigencia,
  type PendienteAbierto,
} from "@/lib/dominio/censo";
import {
  accionDeRenglon,
  cuandoCorto,
  cupoPendientes,
  franjaDe,
  labsClave,
  marcaRenglon,
  ordenarPendientesDelPase,
  resumirFalta,
  ultimaTomaLabs,
  type Franja,
  type VistosDe,
} from "@/lib/dominio/pase/pase";
import { contextoPendiente, usePiso } from "../../_piso/contexto";
import { lineaDelTiempo } from "../../_piso/CicloPendiente";
import { HistoricoLaboratorios } from "../../_piso/HistoricoLaboratorios";
import { FLECHA_TENDENCIA, type ClaveParametro } from "@/lib/dominio/historico-labs";
import { CorregirDiagnostico } from "../../_piso/CorregirDiagnostico";
import { textoDiagnostico } from "../../_piso/Ficha";
import { BotonSigueIgual } from "../../_piso/SigueIgual";
import { textoSexo } from "../../_piso/piezas";
import { diaDeGuardiaEn } from "@/lib/dominio/corte-guardia";
import { CajaDesplaza } from "./CajaDesplaza";
import { TiraEvidencia, useEvidencia } from "./Evidencia";

export interface VistoLocal {
  id: string | null;
  visto_en: string;
}

export interface PropsTarjeta {
  p: PacienteDelCenso;
  /** Vistos de hoy de este paciente (de la lectura) y el propio marcado aquí. */
  vistos: VistosDe | undefined;
  mioLocal: VistoLocal | null | undefined;
  /** Cuándo se leyó (para «Hoy 08:12») y la zona de la unidad. */
  ahora: string;
  zona: string | null;
  ultimos: string[];
  variante: "telefono" | "mesa";
  /** Esta tarjeta es la de en medio (las de los lados no reciben atajos ni foco). */
  actual: boolean;
  alAbrirFicha: () => void;
  alDeshacerVisto?: (() => void) | null;
  /**
   * Renglones de más (o de menos, si es negativo) que se ven en el recuadro de pendientes del
   * teléfono: la regla de la propuesta (3, 2 o 1) está medida para 690 px de alto; con más alto se
   * ven más y en una pantalla baja, uno menos (nunca menos de uno). El resto se desplaza.
   */
  cupoExtra?: number;
  /** Botones fijos (solo en la mesa: en el teléfono van al pie de la pantalla). */
  pie?: ReactNode;
  /** Pendientes que otra persona acaba de agregar o cambiar: se resaltan un instante (u4). */
  resaltados?: ReadonlySet<string>;
}

const TONO_FRANJA: Record<Franja["tono"], string> = {
  rojo: "bg-rojo-suave text-rojo-texto",
  naranja: "bg-naranja-suave text-naranja-texto",
  acento: "bg-acento-suave text-acento",
  verde: "bg-verde-suave text-verde-texto",
  gris: "bg-relleno text-texto-secundario",
};

const DIEZ_MIN = 10 * 60_000;

export function TarjetaPase({
  p,
  vistos,
  mioLocal,
  ahora,
  zona,
  ultimos,
  variante,
  actual,
  alAbrirFicha,
  alDeshacerVisto,
  pie,
  cupoExtra = 0,
  resaltados,
}: PropsTarjeta) {
  const piso = usePiso();
  const [dx, setDx] = useState(false);
  // Histórico de laboratorios (0710): se abre sobre el pase, sin salir de él.
  const [historico, setHistorico] = useState<ClaveParametro | null | false>(false);
  const mesa = variante === "mesa";
  const rol = piso.rol;
  const pendientes = p.pendientes.filter((x) => !piso.oculto(x.id));
  const franja = franjaDe(p, ahora);
  const sinActualizar = p.siguientePaso.accion === "actualizar_hoy" && rol !== "medico_base";
  const reloj = { hoy: diaDeGuardiaEn(ahora, zona), zona };
  // La tira de evidencia ocupa ~1 renglón y medio: en el teléfono, el mínimo de la lista baja uno
  // para que «Lo último» no quede fuera (si sobra alto, la lista crece igual: CajaDesplaza llenar).
  const conEvidencia = useEvidencia(p.estancia_id, reloj).elementos.length > 0;
  const cupo = mesa
    ? 5
    : Math.max(
        1,
        cupoPendientes({ conRecomendaciones: !!franja.recomendaciones, sinActualizar }) +
          cupoExtra -
          (conEvidencia ? 1 : 0),
      );
  // Con «Sin actualizar hoy» a la vista, la franja diría lo mismo («Actualizar hoy»): no se repite.
  const conFranja = !(sinActualizar && p.siguientePaso.accion === "actualizar_hoy" && !p.grave);
  const orden = ordenarPendientesDelPase(pendientes);
  const labs = labsClave(p, piso.configLabs);
  const toma = ultimaTomaLabs(p, piso.configLabs);
  const vigencia = p.vigencia_labs;
  // El visto propio: el de aquí (recién marcado o anulado) manda sobre el de la lectura.
  const mio =
    mioLocal === undefined
      ? vistos?.mio
        ? { id: vistos.mio.id, visto_en: vistos.mio.visto_en }
        : null
      : mioLocal;
  const otro = vistos?.otros.at(-1) ?? null;
  // «Deshacer» dentro de 10 minutos (la base lo exige): el recién marcado aquí, o el de la lectura
  // si se leyó dentro de ese plazo.
  const deshacible =
    !!mio?.id &&
    !!alDeshacerVisto &&
    (!!mioLocal || Date.parse(ahora) - Date.parse(mio.visto_en) < DIEZ_MIN);
  const espera = p.espera_cama ?? null;
  const tratante = p.medico_tratante?.nombre ? nombreCorto(p.medico_tratante.nombre) : null;
  const sub = [
    `${p.paciente.edad} a`,
    textoSexo(p.paciente.sexo, false),
    `día ${p.dias_estancia}`,
    tratante ?? "sin tratante",
  ]
    .filter(Boolean)
    .join(" · ");
  // Operado tal día, tal procedimiento; programado con día, turno y hora (E1).
  const operado = p.quirofano?.operaciones[0];
  const programacion = p.estadoEfectivo === "programado" ? p.quirofano?.programacion : null;
  const plan = operado
    ? lineaOperado(operado, p.quirofano?.zona ?? zona)
    : programacion
      ? [
          p.cirugia?.procedimiento ? `Cirugía: ${p.cirugia.procedimiento}` : "Cirugía",
          programacion.texto,
        ].join(" · ")
      : p.cirugia?.procedimiento
        ? `${p.cirugia.estado === "realizada" ? "Operado" : "Cirugía"}: ${p.cirugia.procedimiento}`
        : p.tratamiento_requerido
          ? `Plan: ${p.tratamiento_requerido}`
          : null;

  const cabeza = (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
      <span
        data-cama-pase=""
        className={clases(
          "grid h-[46px] max-w-[8.5rem] min-w-14 place-items-center rounded-[13px] px-2 font-[family-name:var(--font-redondeada)] font-bold tabular-nums",
          mesa && "h-14 max-w-[10rem] min-w-[70px]",
          p.grave
            ? "bg-rojo text-sobre-rojo"
            : espera || !p.cama
              ? "bg-naranja-suave text-naranja-texto"
              : "bg-acento-suave text-acento",
        )}
        title={espera ? textoEsperaCama(espera) : undefined}
      >
        {/* Hasta 8 caracteres (0500): la letra baja con las camas anchas y nunca se sale. */}
        <TextoCama
          cama={p.cama ?? (espera ? abreviaturaEspera(espera) : "—")}
          tamanos={
            p.cama
              ? mesa
                ? { normal: "text-[26px]", media: "text-[20px]", chica: "text-[16px]" }
                : { normal: "text-[21px]", media: "text-[16px]", chica: "text-[13px]" }
              : { normal: "text-[15px]", media: "text-[13px]", chica: "text-[11px]" }
          }
        />
      </span>
      <div className="min-w-0">
        <h2
          className={clases(
            "truncate font-bold tracking-[-0.025em] text-texto",
            mesa ? "text-titulo-3" : "text-encabezado",
          )}
        >
          {p.paciente.nombre}
        </h2>
        <p
          className={clases(
            "truncate text-texto-secundario",
            mesa ? "text-subencabezado" : "text-leyenda",
          )}
        >
          {sub}
        </p>
      </div>
      <div className="flex flex-col items-end text-right text-leyenda-2 leading-tight font-semibold">
        {mio ? (
          <span data-visto-mio="" className="text-verde-texto">
            Visto hoy
            <br />
            <span className="tabular-nums">
              {cuandoCorto(mio.visto_en, ahora, zona).replace(/^Hoy /, "")}
            </span>
          </span>
        ) : otro ? (
          <span className="max-w-24 text-texto-secundario">
            Lo vio {otro.nombre ? nombreCorto(otro.nombre) : "alguien"}
            <br />
            <span className="tabular-nums">
              {cuandoCorto(otro.visto_en, ahora, zona).replace(/^Hoy /, "")}
            </span>
          </span>
        ) : null}
        {deshacible && actual ? (
          <button
            type="button"
            onClick={alDeshacerVisto ?? undefined}
            className="boton-resorte mt-0.5 text-leyenda font-semibold text-acento"
          >
            Deshacer
          </button>
        ) : null}
      </div>
    </div>
  );

  const chips = (
    <div className="flex flex-wrap gap-1.5">
      <ChipEstado estado={p.estadoEfectivo} corto={!mesa} />
      {p.recienIngresado ? <MarcaRecienIngresado className="leading-[22px]" /> : null}
      <MarcaSinProtocolo
        leyenda={leyendaSinProtocolo(p.protocolo)}
        faltan={(p.protocolo?.sin_protocolo_completo?.faltan ?? []).map((m) => m.texto)}
      />
      <MarcaSinProtocolo
        leyenda={leyendaLabsAlterados(p.protocolo)}
        faltan={(p.protocolo?.labs_alterados?.registrado ?? []).map((m) => m.texto)}
        etiqueta="Labs alterados"
      />
      <MarcaLabsAlterados
        motivos={p.labs_alterados?.alterado ? p.labs_alterados.motivos.map((m) => m.texto) : null}
      />
      {/* Lo asignado a quien mira (0595): «Para ti · del jefe», sin abrir la tarjeta. */}
      <MarcaParaTi estanciaId={p.estancia_id} className="leading-[22px]" />
      {p.grave ? (
        <span className="inline-flex items-center rounded-[7px] bg-rojo px-2 text-pie leading-[22px] font-semibold text-sobre-rojo">
          Grave
        </span>
      ) : null}
      {espera ? (
        <span className="inline-flex items-center rounded-[7px] bg-naranja-suave px-2 text-pie leading-[22px] font-semibold text-naranja-texto">
          {textoEsperaCama(espera)}
        </span>
      ) : null}
      {p.manejo_conjunto ? (
        <span
          data-manejo-conjunto={p.manejo_conjunto.servicio}
          className="inline-flex items-center rounded-[7px] bg-relleno-suave px-2 text-pie leading-[22px] font-semibold text-texto"
        >
          {textoManejoConjunto(p.manejo_conjunto)}
        </span>
      ) : null}
      {/* Pendientes recurrentes (0599): lo que no se hizo en su periodo, discreto. */}
      <MarcaOmisiones estanciaId={p.estancia_id} className="basis-full" />
    </div>
  );

  const diagnostico = (
    <p
      className={clases(
        "line-clamp-2 text-texto",
        mesa ? "text-subencabezado line-clamp-3" : "text-[13.5px] leading-[1.3]",
      )}
    >
      {textoDiagnostico(p) || "Sin diagnóstico"}
      {plan ? <span className="text-texto-secundario"> {plan}</span> : null}
    </p>
  );

  const sigueIgual = sinActualizar ? (
    <div
      data-sigue-igual=""
      className={clases(
        "flex items-center gap-1.5 rounded-xl bg-naranja-suave py-1 pr-1 pl-3 text-pie font-semibold text-naranja-texto",
        mesa && "flex-wrap gap-y-1 py-2",
      )}
    >
      <span className={clases("min-w-0 flex-1 leading-tight", mesa && "basis-full")}>
        Sin actualizar hoy
      </span>
      <BotonSigueIgual estanciaId={p.estancia_id} nombre={p.paciente.nombre} />
      <EnlaceTransicion
        href={`/censo/${p.estancia_id}/actualizar`}
        transicion="presentar"
        className="boton-resorte inline-flex h-9 shrink-0 items-center rounded-full bg-superficie px-3 text-pie font-semibold text-texto"
      >
        Cambió algo
      </EnlaceTransicion>
    </div>
  ) : null;

  // «Le falta» compacto: el rótulo y su detalle en un renglón, y lo que falta en dos como mucho
  // (las dos primeras cosas y «… y N más»). La lista completa queda en la ficha y en `title`.
  const falta = resumirFalta(franja.titulo);
  const bandaFranja = (
    <div
      data-franja={franja.tono}
      className={clases("rounded-[13px] px-3 py-1.5", TONO_FRANJA[franja.tono])}
    >
      <span className="block truncate text-leyenda-2 font-bold tracking-[0.06em] uppercase">
        {franja.rotulo}
        {franja.detalle ? (
          <span className="font-semibold tracking-normal normal-case"> · {franja.detalle}</span>
        ) : null}
      </span>
      {/* El «… y N más» va aparte del texto recortado: nunca lo esconde el recorte a 2 renglones. */}
      <b
        data-franja-titulo=""
        title={falta.mas ? franja.titulo : undefined}
        className="flex items-end gap-x-1 text-subencabezado leading-tight font-bold tracking-[-0.02em] text-texto"
      >
        <span className="line-clamp-2 min-w-0">{falta.texto}</span>
        {falta.mas ? (
          <span
            data-franja-mas=""
            className="shrink-0 font-semibold whitespace-nowrap text-texto-secundario"
          >
            … y {falta.mas} más
          </span>
        ) : null}
      </b>
      {franja.recomendaciones ? (
        <small className="mt-0.5 line-clamp-2 block text-leyenda text-texto">
          {franja.recomendaciones}
        </small>
      ) : null}
    </div>
  );

  const bloqueLabs = (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-5 gap-1" role="list" aria-label="Laboratorios clave">
        {labs.map((l) => (
          <button
            type="button"
            key={l.clave}
            role="listitem"
            tabIndex={actual ? 0 : -1}
            data-lab={l.clave}
            data-fuera={l.fuera ? "" : undefined}
            data-alerta={l.alerta ? "" : undefined}
            data-tendencia={l.tendencia ?? undefined}
            onClick={() => setHistorico(l.clave)}
            aria-label={`${l.etiqueta} ${l.falta ? "sin dato" : l.valor}${l.fuera ? ", fuera del normal" : l.alerta ? ", en alerta" : ""}${l.tendencia ? `, ${l.tendencia === "igual" ? "igual que" : l.tendencia} respecto a la toma anterior` : ""}. Ver su gráfica`}
            className={clases(
              "boton-resorte relative min-w-0 rounded-[9px] px-0.5 py-1 text-center",
              l.fuera ? "bg-rojo-suave" : l.alerta ? "bg-amarillo-suave" : "bg-superficie-hundida",
            )}
          >
            <small className="block text-leyenda-2 font-semibold text-texto-terciario">
              {l.etiqueta}
            </small>
            <b
              className={clases(
                "block font-[family-name:var(--font-redondeada)] text-subencabezado font-bold tabular-nums",
                l.fuera
                  ? "text-rojo-texto"
                  : l.alerta
                    ? "text-amarillo-texto"
                    : l.falta
                      ? "text-texto-terciario"
                      : "text-texto",
              )}
            >
              {l.valor}
              {l.tendencia && l.tendencia !== "igual" ? (
                <span
                  aria-hidden="true"
                  className="ml-0.5 align-[0.1em] text-leyenda-2 font-normal text-texto-terciario"
                >
                  {FLECHA_TENDENCIA[l.tendencia]}
                </span>
              ) : null}
            </b>
          </button>
        ))}
      </div>
      <p
        className={clases(
          "truncate text-leyenda",
          vigencia?.aplica && typeof vigencia.restantes === "number" && vigencia.restantes < 0
            ? "font-semibold text-rojo-texto"
            : "text-texto-terciario",
        )}
      >
        {toma
          ? [
              cuandoCorto(toma, ahora, zona),
              vigencia?.aplica && typeof vigencia.restantes === "number"
                ? textoVigencia(vigencia.restantes).toLowerCase()
                : null,
            ]
              .filter(Boolean)
              .join(" · ")
          : "Sin laboratorios en esta estancia"}
      </p>
    </div>
  );

  const bloquePendientes = (
    <div data-bloque-pendientes="" className={clases("flex flex-col", !mesa && "grow")}>
      <div className="flex items-baseline justify-between text-leyenda-2 font-bold tracking-[0.05em] text-texto-terciario uppercase">
        <span>Pendientes · {pendientes.length}</span>
        <button
          type="button"
          tabIndex={actual ? 0 : -1}
          onClick={alAbrirFicha}
          className="boton-resorte text-pie font-semibold tracking-normal text-acento normal-case"
        >
          Ficha
        </button>
      </div>
      {pendientes.length === 0 ? (
        <Renglon
          marca="vacio"
          titulo="Sin pendientes abiertos"
          detalle="Agrega lo que salga en el pase"
        />
      ) : (
        // La lista completa, sin salir del pase (Ángel, 8 dic): se desplaza por dentro.
        <CajaDesplaza
          filas={cupo}
          total={orden.length}
          altoFila={44}
          // En el teléfono, el cupo es el mínimo y la lista ocupa el alto libre de la tarjeta.
          llenar={!mesa}
          etiqueta={`Pendientes de ${p.paciente.nombre}, se desplaza`}
          data-caja-pendientes=""
          className="-mx-1.5 px-1.5"
        >
          {orden.map((x, i) => (
            <RenglonPendiente
              key={x.id}
              primero={i === 0}
              p={p}
              x={x}
              actual={actual}
              alCorregir={() => setDx(true)}
              resaltar={resaltados?.has(x.id) ?? false}
            />
          ))}
        </CajaDesplaza>
      )}
    </div>
  );

  const bloqueUltimo = (
    <div
      data-bloque-ultimo=""
      className={clases(
        "border-t-[0.5px] border-separador pt-1.5 text-leyenda leading-[1.35] text-texto-secundario",
        !mesa && "mt-auto",
      )}
    >
      <b className="block text-leyenda-2 font-bold tracking-[0.05em] text-texto-terciario uppercase">
        Lo último
      </b>
      {ultimos.length === 0 ? (
        <span className="block truncate">Nada registrado en los últimos días</span>
      ) : mesa ? (
        // Completo en el iPad y la computadora (n2): cinco a la vista y se desplaza.
        <CajaDesplaza
          filas={5}
          total={ultimos.length}
          altoFila={16}
          etiqueta={`Lo último de ${p.paciente.nombre}, se desplaza`}
          enfocable={actual}
          data-caja-ultimo=""
        >
          {ultimos.map((u) => (
            <span key={u} className="block truncate">
              {u}
            </span>
          ))}
        </CajaDesplaza>
      ) : (
        // En el teléfono, dos renglones (el jefe, 8 dic: que la tarjeta no crezca de más).
        ultimos.slice(0, 2).map((u, i) => (
          <span
            key={u}
            className={clases("block truncate", i > 0 && "[@media(max-height:670px)]:hidden")}
          >
            {u}
          </span>
        ))
      )}
    </div>
  );

  // Evidencia reciente (n2): solo aparece si hay fotos; solo la tarjeta visible abre las suyas.
  const evidencia = (
    <TiraEvidencia
      estanciaId={p.estancia_id}
      paciente={p.paciente.nombre}
      cama={p.cama ? `cama ${p.cama}` : espera ? textoEsperaCama(espera) : "sin cama"}
      reloj={reloj}
      actual={actual}
      mesa={mesa}
    />
  );

  return (
    <article
      aria-label={`${p.cama ? `Cama ${p.cama}` : espera ? textoEsperaCama(espera) : "Sin cama"}, ${p.paciente.nombre}`}
      aria-hidden={!mesa && !actual ? true : undefined}
      inert={!mesa && !actual ? true : undefined}
      data-tarjeta-pase={p.estancia_id}
      data-actual={actual ? "" : undefined}
      className={clases(
        "esquina-continua min-w-0 bg-superficie",
        mesa
          ? "grid grid-cols-1 content-start overflow-hidden gap-x-6 gap-y-3 rounded-[20px] p-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
          : // Ningún bloque se encoge; si no cabe, se desplaza por dentro (sin arrastrar la página).
            "flex flex-col gap-1.5 overflow-y-auto overscroll-y-contain rounded-[22px] px-3.5 py-3 *:shrink-0",
      )}
    >
      {mesa ? (
        <>
          <div className="xl:col-span-2">{cabeza}</div>
          <div className="flex min-w-0 flex-col gap-2.5">
            <BurbujaReprogramar estanciaId={p.estancia_id} texto={p.sugerirReprogramar} />
            {chips}
            {diagnostico}
            {sigueIgual}
            {conFranja ? bandaFranja : null}
            {bloqueLabs}
            {evidencia}
            {bloqueUltimo}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            {bloquePendientes}
            {pie}
          </div>
        </>
      ) : (
        <>
          {cabeza}
          <BurbujaReprogramar estanciaId={p.estancia_id} texto={p.sugerirReprogramar} />
          {chips}
          {diagnostico}
          {sigueIgual}
          {conFranja ? bandaFranja : null}
          {bloqueLabs}
          {evidencia}
          {bloquePendientes}
          {bloqueUltimo}
        </>
      )}
      {dx ? <CorregirDiagnostico abierto={dx} alCerrar={() => setDx(false)} p={p} /> : null}
      {historico !== false ? (
        <HistoricoLaboratorios
          abierto
          alCerrar={() => setHistorico(false)}
          estanciaId={p.estancia_id}
          inicial={historico}
          paciente={{ nombre: p.paciente.nombre, cama: p.cama }}
        />
      ) : null}
    </article>
  );
}

const PUNTO: Record<ReturnType<typeof marcaRenglon> | "vacio", string> = {
  abierto: "bg-acento-solido",
  en_curso: "border-2 border-naranja-texto",
  prioritario: "bg-rojo",
  vacio: "bg-verde",
};

function Renglon({
  marca,
  titulo,
  detalle,
  boton,
  primero = true,
  resaltar = false,
}: {
  primero?: boolean;
  marca: keyof typeof PUNTO;
  titulo: string;
  detalle: ReactNode;
  boton?: ReactNode;
  resaltar?: boolean;
}) {
  return (
    <div
      data-en-vivo={resaltar ? "" : undefined}
      className={clases(
        "grid min-h-[37px] grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-1",
        !primero && "border-t-[0.5px] border-separador",
        // El tinte llega hasta el borde de la tarjeta sin mover el texto.
        resaltar && "resalte-en-vivo -mx-1.5 px-1.5",
      )}
    >
      <i aria-hidden="true" className={clases("size-[9px] rounded-full", PUNTO[marca])} />
      <div className="min-w-0">
        <b className="block truncate text-subencabezado leading-tight font-semibold text-texto">
          {titulo}
        </b>
        <small
          className="block truncate text-leyenda text-texto-secundario"
          suppressHydrationWarning
        >
          {detalle}
        </small>
      </div>
      {boton ?? <span />}
    </div>
  );
}

const CLASE_BOTON =
  "boton-resorte relative inline-flex min-h-[30px] items-center rounded-full bg-acento-suave px-3 text-pie font-bold whitespace-nowrap text-acento after:absolute after:-inset-1 after:content-['']";

function RenglonPendiente({
  p,
  x,
  actual,
  alCorregir,
  primero,
  resaltar,
}: {
  primero: boolean;
  p: PacienteDelCenso;
  x: PendienteAbierto;
  actual: boolean;
  alCorregir: () => void;
  resaltar: boolean;
}) {
  const piso = usePiso();
  const texto = p.pendientesTexto[p.pendientes.indexOf(x)] ?? ETIQUETA_PENDIENTE[x.tipo];
  const accion = accionDeRenglon(x, piso.rol, p.estancia_id);
  const detalle = [
    x.prioritario ? "Prioritario" : null,
    lineaDelTiempo(x) ?? `Desde ${haceCuanto(x.nacio_en ?? x.creado_en)}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const comun = {
    "data-renglon-accion": accion.como,
    "aria-label": `${accion.etiqueta}: ${texto}`,
    tabIndex: actual ? 0 : -1,
    className: CLASE_BOTON,
  };
  const boton =
    accion.como === "embudo" && accion.ruta ? (
      <EnlaceTransicion href={accion.ruta} transicion="presentar" {...comun}>
        {accion.etiqueta}
      </EnlaceTransicion>
    ) : (
      <button
        type="button"
        {...comun}
        onClick={() =>
          accion.como === "diagnostico"
            ? alCorregir()
            : accion.como === "asignar"
              ? piso.asignar(x.id, texto, contextoPendiente(p, x))
              : piso.resolver(x.id, texto, contextoPendiente(p, x))
        }
      >
        {accion.etiqueta}
      </button>
    );
  return (
    <Renglon
      primero={primero}
      marca={marcaRenglon(x)}
      titulo={texto}
      detalle={detalle}
      boton={boton}
      resaltar={resaltar}
    />
  );
}
