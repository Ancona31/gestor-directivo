"use client";

/**
 * La tarjeta de un paciente en el pase de visita (propuesta §2.4; renovada en p16 con la maqueta
 * aprobada de Ángel). La misma para residente, médico de base y jefe. Arriba, lo de siempre:
 * cama, nombre, «Visto» (con Deshacer), chips, diagnóstico y plan, «Sin actualizar hoy», «Le
 * falta», los laboratorios clave (cada uno abre su gráfica) y la evidencia reciente. Abajo, tres
 * pestañas:
 *  - Pendientes: se completan desde aquí (PendientesDelPase.tsx), se agregan en línea y abajo queda
 *    «Hecho desde el último pase».
 *  - Resultados: laboratorios por toma con su gráfica, estudios y valoraciones.
 *  - Historial: todo el internamiento por día, con filtros (HistorialDelPase.tsx).
 *
 * Variantes (las decide PaseDeVisita por el ancho REAL del contenedor):
 *  - `telefono`: una columna; la tarjeta se desplaza por dentro y las pestañas se quedan arriba.
 *  - `ipad`: encabezado y, si la tarjeta es ancha, dos columnas (estado | laboratorios); pestañas
 *    debajo.
 *  - `comp` (Variante 1): sin pestañas; a la izquierda estado, laboratorios y la tabla por toma, a
 *    la derecha los pendientes. El historial va en el panel fijo de la derecha de la pantalla.
 */
import {
  BurbujaReprogramar,
  MarcaLabsAlterados,
  MarcaSinProtocolo,
} from "@/componentes/censo/MarcaReprogramar";
import { leyendaLabsAlterados, leyendaSinProtocolo } from "@/lib/dominio/censo/sin-protocolo";
import { formatoProcedimiento } from "@/lib/dominio/censo/diagnostico";
import { useState, type ReactNode } from "react";
import { clases, EnlaceTransicion } from "@/componentes/ui";
import { ChipEstado } from "@/componentes/censo/ChipEstado";
import { EstadoConMotivo } from "@/componentes/censo/EstadoConMotivo";
import { lineaOperado } from "@/lib/dominio/censo/quirofano-en-piso";
import { MarcaPorCompletar } from "@/componentes/censo/MarcaPorCompletar";
import { MarcaRecienIngresado } from "@/componentes/censo/MarcaRecienIngresado";
import { MarcaParaTi } from "../../_piso/Asignados";
import { MarcaOmisiones } from "../../_piso/Series";
import { TextoCama } from "@/componentes/censo/TextoCama";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  abreviaturaEspera,
  faltanDelIngreso,
  TRATANTE_POR_ELEGIR,
  nombreCorto,
  textoEsperaCama,
  textoManejoConjunto,
  textoVigencia,
  labsNoBasicos,
} from "@/lib/dominio/censo";
import { yaEgreso } from "@/lib/dominio/pase/en-vivo";
import {
  cuandoCorto,
  franjaDe,
  labsClave,
  resumirFalta,
  ultimaTomaLabs,
  type Franja,
  type VistosDe,
} from "@/lib/dominio/pase/pase";
import { usePiso } from "../../_piso/contexto";
import { HistoricoLaboratorios } from "../../_piso/HistoricoLaboratorios";
import { FLECHA_TENDENCIA, type ClaveParametro } from "@/lib/dominio/historico-labs";
import { CorregirDiagnostico } from "../../_piso/CorregirDiagnostico";
import { textoDiagnostico } from "../../_piso/Ficha";
import { BotonSigueIgual } from "../../_piso/SigueIgual";
import { textoSexo } from "../../_piso/piezas";
import { diaDeGuardiaEn } from "@/lib/dominio/corte-guardia";
import { paredEnZona } from "@/lib/dominio/fechas";
import { useQuietoBajoElDedo } from "./dedo-en-pantalla";
import { TiraEvidencia } from "./Evidencia";
import { SeccionPendientes } from "./PendientesDelPase";
import type { EscritosDelPase } from "./escritos";
import { SeccionResultados } from "./ResultadosDelPase";
import { SeccionHistorial } from "./HistorialDelPase";

export interface VistoLocal {
  id: string | null;
  visto_en: string;
}

export type SeccionTarjeta = "pendientes" | "resultados" | "historial";
export type VarianteTarjeta = "telefono" | "ipad" | "comp";

export const SECCIONES: { clave: SeccionTarjeta; etiqueta: string }[] = [
  { clave: "pendientes", etiqueta: "Pendientes" },
  { clave: "resultados", etiqueta: "Resultados" },
  { clave: "historial", etiqueta: "Historial" },
];

export interface PropsTarjeta {
  p: PacienteDelCenso;
  /** Vistos de hoy de este paciente (de la lectura) y el propio marcado aquí. */
  vistos: VistosDe | undefined;
  mioLocal: VistoLocal | null | undefined;
  /** Cuándo se leyó (para «Hoy 08:12») y la zona de la unidad. */
  ahora: string;
  zona: string | null;
  variante: VarianteTarjeta;
  /** Esta tarjeta es la de en medio (las de los lados no reciben atajos ni foco). */
  actual: boolean;
  /** Egresó mientras se veía: se queda hasta que la persona escoja a otro. */
  egresado: boolean;
  /** La pestaña abierta (la misma al cambiar de cama; la decide el pase). */
  seccion: SeccionTarjeta;
  alSeccion: (s: SeccionTarjeta) => void;
  alAbrirFicha: () => void;
  /** «Agregar» del renglón: la hoja completa, con lo ya escrito. */
  alAgregar: (texto: string) => void;
  /** Lo escrito en ese renglón, por paciente. */
  escritos: EscritosDelPase;
  alDeshacerVisto?: (() => void) | null;
  /** Botones fijos (en el iPad y la computadora; en el teléfono van al pie de la pantalla). */
  pie?: ReactNode;
  /** Pendientes que otra persona acaba de agregar o cambiar: se resaltan un instante (u4). */
  resaltados?: ReadonlySet<string>;
}

const DIEZ_MIN = 10 * 60_000;

const TONO_FRANJA: Record<Franja["tono"], string> = {
  rojo: "bg-rojo-suave text-rojo-texto",
  naranja: "bg-naranja-suave text-naranja-texto",
  acento: "bg-acento-suave text-acento",
  verde: "bg-verde-suave text-verde-texto",
  gris: "bg-relleno text-texto-secundario",
};

export function TarjetaPase({
  p,
  vistos,
  mioLocal,
  ahora,
  zona,
  variante,
  actual,
  egresado,
  seccion,
  alSeccion,
  alAbrirFicha,
  alAgregar,
  escritos,
  alDeshacerVisto,
  pie,
  resaltados,
}: PropsTarjeta) {
  const piso = usePiso();
  const [dx, setDx] = useState(false);
  // Histórico de laboratorios (0710): se abre sobre el pase, sin salir de él.
  const [historico, setHistorico] = useState<ClaveParametro | null | false>(false);
  const mesa = variante !== "telefono";
  const comp = variante === "comp";
  const rol = piso.rol;
  const pendientes = p.pendientes.filter((x) => !piso.oculto(x.id));
  const franja: Franja = egresado
    ? {
        tono: "gris",
        rotulo: "Egresó",
        titulo: yaEgreso(p.paciente.nombre),
        detalle: null,
        recomendaciones: null,
      }
    : franjaDe(p, ahora);
  const sinActualizar =
    !egresado && p.siguientePaso.accion === "actualizar_hoy" && rol !== "medico_base";
  const hoy = diaDeGuardiaEn(ahora, zona);
  const reloj = { hoy, zona };
  const diaPared = paredEnZona(new Date(ahora), zona).slice(0, 10);
  // Con «Sin actualizar hoy» a la vista, la franja diría lo mismo («Actualizar hoy»): no se repite.
  const conFranja = !(sinActualizar && p.siguientePaso.accion === "actualizar_hoy" && !p.grave);
  const labs = labsClave(p, piso.configLabs);
  const toma = ultimaTomaLabs(p, piso.configLabs);
  // Los que no están entre los de la tarjeta (proBNP…): también se ven (pedido 98).
  const demasLabs = labsNoBasicos(p, piso.configLabs, piso.configLabs.pase);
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
    tratante ??
      (faltanDelIngreso(p).includes("tratante")
        ? TRATANTE_POR_ELEGIR.toLowerCase()
        : "sin tratante"),
  ]
    .filter(Boolean)
    .join(" · ");
  // Operado tal día, tal procedimiento; programado con día, turno y hora (E1).
  const operado = p.quirofano?.operaciones[0];
  const programacion = p.estadoEfectivo === "programado" ? p.quirofano?.programacion : null;
  // El procedimiento con su código (1137), como el diagnóstico.
  const procedimiento = p.cirugia?.procedimiento
    ? formatoProcedimiento({ cie9: p.cirugia.procedimiento_cie9, texto: p.cirugia.procedimiento })
    : null;
  const plan = operado
    ? lineaOperado(operado, p.quirofano?.zona ?? zona)
    : programacion
      ? [procedimiento ? `Cirugía: ${procedimiento}` : "Cirugía", programacion.texto].join(" · ")
      : procedimiento && p.cirugia
        ? `${p.cirugia.estado === "realizada" ? "Operado" : "Cirugía"}: ${procedimiento}`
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
      {egresado ? (
        <span
          data-chip-estado="egresado"
          className="rounded-[7px] bg-relleno px-[7px] py-[2px] text-pie leading-[18px] font-semibold text-texto-secundario"
        >
          Egresó
        </span>
      ) : (
        <ChipEstado estado={p.estadoEfectivo} corto={!mesa} />
      )}
      {p.recienIngresado ? <MarcaRecienIngresado className="leading-[22px]" /> : null}
      <MarcaPorCompletar
        faltan={faltanDelIngreso(p)}
        estanciaId={p.estancia_id}
        className="leading-[22px]"
      />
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
          : demasLabs.length
            ? cuandoCorto(demasLabs[0].tomadoEn, ahora, zona)
            : "Sin laboratorios en esta estancia"}
      </p>
      {demasLabs.length ? (
        <button
          type="button"
          tabIndex={actual ? 0 : -1}
          data-demas-labs=""
          onClick={() => setHistorico(null)}
          aria-label={`${demasLabs.map((x) => x.texto).join(", ")}. Ver el histórico`}
          className="boton-resorte -mt-1 min-h-8 truncate text-left text-pie text-texto"
        >
          {demasLabs.map((x, i) => (
            <span key={x.texto}>
              {i ? " · " : null}
              <span className={x.fuera ? "font-semibold text-rojo-texto" : undefined}>
                {x.texto}
              </span>
            </span>
          ))}
        </button>
      ) : null}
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

  const seccionPendientes = (
    <SeccionPendientes
      p={p}
      actual={actual}
      egresado={egresado}
      conTitulo={comp}
      alAbrirFicha={alAbrirFicha}
      alAgregar={alAgregar}
      escritos={escritos}
      alCorregir={() => setDx(true)}
      resaltados={resaltados}
      ahora={ahora}
      hoy={hoy}
      zona={zona}
    />
  );
  const comunSecciones = {
    estanciaId: p.estancia_id,
    paciente: p.paciente.nombre,
    actual,
    hoy,
    diaPared,
    zona,
    alGrafica: (k: ClaveParametro | null) => setHistorico(k),
  };
  const contenido =
    seccion === "pendientes" ? (
      seccionPendientes
    ) : seccion === "resultados" ? (
      <SeccionResultados {...comunSecciones} compacto={false} />
    ) : (
      <SeccionHistorial
        {...comunSecciones}
        cama={p.cama}
        ingresoEn={p.ingreso_en}
        enPanel={false}
      />
    );
  const pestanas = (
    <PestanasTarjeta
      seccion={seccion}
      alSeccion={alSeccion}
      cuentaPendientes={pendientes.length}
      actual={actual}
      alAbrirFicha={alAbrirFicha}
      fija={!mesa}
    />
  );
  const panel = (
    <div
      role="tabpanel"
      aria-label={SECCIONES.find((x) => x.clave === seccion)?.etiqueta}
      data-panel-seccion={seccion}
      className="min-w-0"
    >
      {contenido}
    </div>
  );
  const estado = (
    <>
      <BurbujaReprogramar estanciaId={p.estancia_id} texto={p.sugerirReprogramar} />
      {chips}
      {diagnostico}
      {sigueIgual}
      {conFranja ? <BandaFranja franja={franja} de={p.estancia_id} egresado={egresado} /> : null}
    </>
  );

  return (
    <article
      aria-label={`${p.cama ? `Cama ${p.cama}` : espera ? textoEsperaCama(espera) : "Sin cama"}, ${p.paciente.nombre}`}
      aria-hidden={!mesa && !actual ? true : undefined}
      inert={!mesa && !actual ? true : undefined}
      data-tarjeta-pase={p.estancia_id}
      data-variante={variante}
      data-actual={actual ? "" : undefined}
      className={clases(
        "esquina-continua @container/tarjeta min-w-0 bg-superficie",
        mesa
          ? "flex flex-col gap-3 rounded-[20px] p-5"
          : // Ningún bloque se encoge; si no cabe, se desplaza por dentro (sin arrastrar la página).
            "flex flex-col gap-1.5 overflow-y-auto overscroll-y-contain rounded-[22px] px-3.5 pt-3 pb-4 *:shrink-0",
      )}
    >
      {cabeza}
      {variante === "telefono" ? (
        <>
          {estado}
          {bloqueLabs}
          {evidencia}
          {pestanas}
          {panel}
        </>
      ) : variante === "ipad" ? (
        <>
          <div className="grid grid-cols-1 gap-x-5 gap-y-2.5 @min-[34rem]/tarjeta:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-2.5">{estado}</div>
            <div className="flex min-w-0 flex-col gap-2.5">
              {bloqueLabs}
              {evidencia}
            </div>
          </div>
          {pestanas}
          {panel}
          {pie}
        </>
      ) : (
        // Dos columnas con la tarjeta ancha (estado y tabla | pendientes); angosta, una sola con
        // los pendientes antes de la tabla por toma.
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 @min-[44rem]/tarjeta:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="flex min-w-0 flex-col gap-2.5">
            {estado}
            {bloqueLabs}
            {evidencia}
          </div>
          <div className="flex min-w-0 flex-col gap-3 @min-[44rem]/tarjeta:col-start-2 @min-[44rem]/tarjeta:row-span-2 @min-[44rem]/tarjeta:row-start-1">
            {seccionPendientes}
            {pie}
          </div>
          <div className="min-w-0 @min-[44rem]/tarjeta:col-start-1">
            <SeccionResultados {...comunSecciones} compacto />
          </div>
        </div>
      )}
      {dx ? (
        <CorregirDiagnostico abierto={dx} alCerrar={() => setDx(false)} p={p} egresado={egresado} />
      ) : null}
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

/**
 * La franja «Le falta» / «Sigue». Con «Actualizar hoy», el motivo va completo debajo y la franja
 * crece con él (Ángel, 26 dic); en vivo, no cambia de alto mientras haya un dedo en la pantalla.
 */
function BandaFranja({
  franja: vigente,
  de,
  egresado,
}: {
  franja: Franja;
  de: string;
  egresado: boolean;
}) {
  // «Egresó» sale enseguida, también con el dedo puesto (por eso va en la clave).
  const franja = useQuietoBajoElDedo(vigente, `${de}:${egresado}`);
  // «Le falta» compacto: el rótulo y su detalle en un renglón, y lo que falta en dos como mucho
  // (las dos primeras cosas y «… y N más»). La lista completa queda en la ficha y en `title`.
  const falta = egresado ? { texto: franja.titulo, mas: 0 } : resumirFalta(franja.titulo);
  return (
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
      {franja.motivo ? <EstadoConMotivo frase={franja.motivo} className="mt-0.5" /> : null}
      {franja.recomendaciones ? (
        <small className="mt-0.5 line-clamp-2 block text-leyenda text-texto">
          {franja.recomendaciones}
        </small>
      ) : null}
    </div>
  );
}

/**
 * Las tres pestañas, con el aspecto del control segmentado. Con flechas izquierda/derecha se pasa
 * de una a otra (el pase deja las flechas al grupo, como con los filtros).
 */
function PestanasTarjeta({
  seccion,
  alSeccion,
  cuentaPendientes,
  actual,
  alAbrirFicha,
  fija,
}: {
  seccion: SeccionTarjeta;
  alSeccion: (s: SeccionTarjeta) => void;
  cuentaPendientes: number;
  actual: boolean;
  alAbrirFicha: () => void;
  /** En el teléfono se queda arriba al desplazar la tarjeta. */
  fija: boolean;
}) {
  const mover = (d: number) => {
    const i = SECCIONES.findIndex((x) => x.clave === seccion);
    const s = SECCIONES[(i + d + SECCIONES.length) % SECCIONES.length].clave;
    alSeccion(s);
  };
  return (
    <div
      className={clases(
        "flex items-center gap-2 bg-superficie",
        fija && "sticky top-0 z-[2] -mx-3.5 px-3.5 py-1.5",
      )}
    >
      <div
        role="tablist"
        aria-label="Secciones del paciente"
        data-pestanas-pase=""
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            mover(e.key === "ArrowRight" ? 1 : -1);
          }
        }}
        className="grid min-w-0 flex-1 grid-cols-3 gap-0.5 rounded-[10px] bg-relleno p-0.5"
      >
        {SECCIONES.map((x) => {
          const sel = x.clave === seccion;
          return (
            <button
              key={x.clave}
              type="button"
              role="tab"
              aria-selected={sel}
              tabIndex={actual && sel ? 0 : -1}
              data-pestana={x.clave}
              onClick={() => alSeccion(x.clave)}
              className={clases(
                "inline-flex min-h-8 min-w-0 items-center justify-center gap-1 truncate rounded-[8px] px-1.5 text-pie font-semibold transition-[background-color,box-shadow] duration-200",
                sel
                  ? "bg-superficie text-texto shadow-[0_1px_3px_rgb(0_0_0/0.12),0_0_0_0.5px_rgb(0_0_0/0.04)]"
                  : "text-texto-secundario",
              )}
            >
              {x.etiqueta}
              {x.clave === "pendientes" && cuentaPendientes ? (
                <span className="text-leyenda text-texto-terciario tabular-nums">
                  {cuentaPendientes}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        tabIndex={actual ? 0 : -1}
        onClick={alAbrirFicha}
        data-abrir-ficha=""
        className="boton-resorte shrink-0 px-1 text-pie font-semibold text-acento"
      >
        Ficha
      </button>
    </div>
  );
}
