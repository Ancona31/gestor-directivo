"use client";

/**
 * La tarjeta de un paciente en el pase de visita (propuesta §2.4; maqueta
 * docs/maquetas/pase-de-visita-y-modo-pendientes.html, `.tj` y `.tarjE`). La misma para residente,
 * médico de base y jefe: solo cambia el botón del renglón. Regla dura: no se desplaza; lo que no
 * cabe se resume («y 3 más · abrir ficha»). Usa las piezas de la ficha (chip de estado, «Sigue
 * igual», `piso.resolver` con las hojas del ciclo, corregir diagnóstico) para no divergir de ella.
 */
import { useState, type ReactNode } from "react";
import { clases, EnlaceTransicion } from "@/componentes/ui";
import { ChipEstado } from "@/componentes/censo/ChipEstado";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  abreviaturaEspera,
  ETIQUETA_PENDIENTE,
  haceCuanto,
  nombreCorto,
  textoEsperaCama,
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
  pendientesDeTarjeta,
  ultimaTomaLabs,
  type Franja,
  type VistosDe,
} from "@/lib/dominio/pase/pase";
import { contextoPendiente, usePiso } from "../../_piso/contexto";
import { lineaDelTiempo } from "../../_piso/CicloPendiente";
import { CorregirDiagnostico } from "../../_piso/CorregirDiagnostico";
import { textoDiagnostico } from "../../_piso/Ficha";
import { BotonSigueIgual } from "../../_piso/SigueIgual";
import { textoSexo } from "../../_piso/piezas";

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
   * Renglones de más que caben en esta pantalla (teléfonos altos): la regla de la propuesta (3,
   * 2 o 1) está medida para 690 px de alto; con más alto caben más sin desplazar.
   */
  cupoExtra?: number;
  /** Botones fijos (solo en la mesa: en el teléfono van al pie de la pantalla). */
  pie?: ReactNode;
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
}: PropsTarjeta) {
  const piso = usePiso();
  const [dx, setDx] = useState(false);
  const mesa = variante === "mesa";
  const rol = piso.rol;
  const pendientes = p.pendientes.filter((x) => !piso.oculto(x.id));
  const franja = franjaDe(p, ahora);
  const sinActualizar = p.siguientePaso.accion === "actualizar_hoy" && rol !== "medico_base";
  const cupo = mesa
    ? 6
    : cupoPendientes({ conRecomendaciones: !!franja.recomendaciones, sinActualizar }) + cupoExtra;
  // Con «Sin actualizar hoy» a la vista, la franja diría lo mismo («Actualizar hoy»): no se repite.
  const conFranja = !(sinActualizar && p.siguientePaso.accion === "actualizar_hoy" && !p.grave);
  const { visibles, mas } = pendientesDeTarjeta(pendientes, cupo);
  const labs = labsClave(p);
  const toma = ultimaTomaLabs(p);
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
  const plan = p.cirugia?.procedimiento
    ? `${p.cirugia.estado === "realizada" ? "Operado" : "Cirugía"}: ${p.cirugia.procedimiento}`
    : p.tratamiento_requerido
      ? `Plan: ${p.tratamiento_requerido}`
      : null;

  const cabeza = (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
      <span
        data-cama-pase=""
        className={clases(
          "grid h-[46px] min-w-14 place-items-center rounded-[13px] px-2 font-[family-name:var(--font-redondeada)] font-bold tabular-nums",
          mesa && "h-14 min-w-[70px] text-[26px]",
          p.grave
            ? "bg-rojo text-sobre-rojo"
            : espera || !p.cama
              ? "bg-naranja-suave text-[15px] text-naranja-texto"
              : "bg-acento-suave text-[21px] text-acento",
        )}
        title={espera ? textoEsperaCama(espera) : undefined}
      >
        {p.cama ?? (espera ? abreviaturaEspera(espera) : "—")}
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

  const bandaFranja = (
    <div
      data-franja={franja.tono}
      className={clases("rounded-[13px] px-3 py-2", TONO_FRANJA[franja.tono])}
    >
      <span className="block text-leyenda-2 font-bold tracking-[0.06em] uppercase">
        {franja.rotulo}
      </span>
      <b className="line-clamp-2 block text-subencabezado leading-tight font-bold tracking-[-0.02em] text-texto">
        {franja.titulo}
      </b>
      {franja.detalle ? (
        <small className="block truncate text-leyenda">{franja.detalle}</small>
      ) : null}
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
          <div
            key={l.clave}
            role="listitem"
            data-lab={l.clave}
            data-fuera={l.fuera ? "" : undefined}
            className={clases(
              "min-w-0 rounded-[9px] px-0.5 py-1 text-center",
              l.fuera ? "bg-rojo-suave" : "bg-superficie-hundida",
            )}
          >
            <small className="block text-leyenda-2 font-semibold text-texto-terciario">
              {l.etiqueta}
            </small>
            <b
              className={clases(
                "block font-[family-name:var(--font-redondeada)] text-subencabezado font-bold tabular-nums",
                l.fuera ? "text-rojo-texto" : l.falta ? "text-texto-terciario" : "text-texto",
              )}
            >
              {l.valor}
            </b>
          </div>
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
    <div className="flex min-h-0 flex-col">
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
        visibles.map((x, i) => (
          <RenglonPendiente
            key={x.id}
            primero={i === 0}
            p={p}
            x={x}
            actual={actual}
            alCorregir={() => setDx(true)}
          />
        ))
      )}
      {mas > 0 ? (
        <button
          type="button"
          tabIndex={actual ? 0 : -1}
          data-mas-pendientes=""
          onClick={alAbrirFicha}
          className="boton-resorte self-start pt-0.5 text-pie font-semibold text-acento"
        >
          y {mas} más · abrir ficha
        </button>
      ) : null}
    </div>
  );

  const bloqueUltimo = (
    <div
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
      ) : (
        ultimos.map((u, i) => (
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

  return (
    <article
      aria-label={`${p.cama ? `Cama ${p.cama}` : espera ? textoEsperaCama(espera) : "Sin cama"}, ${p.paciente.nombre}`}
      aria-hidden={!mesa && !actual ? true : undefined}
      inert={!mesa && !actual ? true : undefined}
      data-tarjeta-pase={p.estancia_id}
      data-actual={actual ? "" : undefined}
      className={clases(
        "esquina-continua min-w-0 overflow-hidden bg-superficie",
        mesa
          ? "grid grid-cols-1 content-start gap-x-6 gap-y-3 rounded-[20px] p-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
          : "flex flex-col gap-1.5 rounded-[22px] px-3.5 py-3",
      )}
    >
      {mesa ? (
        <>
          <div className="xl:col-span-2">{cabeza}</div>
          <div className="flex min-w-0 flex-col gap-2.5">
            {chips}
            {diagnostico}
            {sigueIgual}
            {conFranja ? bandaFranja : null}
            {bloqueLabs}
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
          {chips}
          {diagnostico}
          {sigueIgual}
          {conFranja ? bandaFranja : null}
          {bloqueLabs}
          {bloquePendientes}
          {bloqueUltimo}
        </>
      )}
      {dx ? <CorregirDiagnostico abierto={dx} alCerrar={() => setDx(false)} p={p} /> : null}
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
}: {
  primero?: boolean;
  marca: keyof typeof PUNTO;
  titulo: string;
  detalle: ReactNode;
  boton?: ReactNode;
}) {
  return (
    <div
      className={clases(
        "grid min-h-[37px] grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-1",
        !primero && "border-t-[0.5px] border-separador",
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
}: {
  primero: boolean;
  p: PacienteDelCenso;
  x: PendienteAbierto;
  actual: boolean;
  alCorregir: () => void;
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
    />
  );
}
