"use client";

import { TextoSuspendida } from "../../TextoSuspendida";
import { aMano, type ColaAcomodable } from "@/lib/dominio/quirofano/mi-servicio/cola";
import { textoSuspension } from "../util";
import { useState, type ReactNode } from "react";
import {
  Boton,
  Hoja,
  Icono,
  Interruptor,
  Menu,
  type ElementoMenu,
  type NombreIcono,
} from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { fechaLarga, mayuscula } from "@/lib/dominio/quirofano/dia";
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { rotuloTurno } from "@/lib/dominio/quirofano/mesa/horario";
import { textoQuedan } from "@/lib/dominio/quirofano/mesa/suma";
import { destinosDeTurno } from "@/lib/dominio/quirofano/mi-servicio/destinos";
import { claveDestino } from "@/lib/dominio/quirofano/mi-servicio/filas";
import { textoColocada, textoMarca, textoSubida } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import type { CirujanoParaElegir } from "@/lib/dominio/quirofano/cirujanos";
import type {
  CirugiaMs,
  ColaMs,
  ItemColaMs,
  LecturaMiServicio,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";
import { InsigniaMaterial, MarcaMaterial, textoDeMarca } from "@/componentes/material";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import { materialYaPedido, puedeCorregir } from "@/lib/dominio/quirofano/corregir-procedimiento";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { corregirProcedimientoAccion } from "@/lib/servidor/quirofano/programar";
import { BurbujaAlergias } from "../../alergias/BurbujaAlergias";
import { useCorregirProcedimiento } from "../../CorregirProcedimiento";
import { RanuraRequisitos } from "../../mesa/RanuraRequisitos";
import { PasoDuracion } from "../../mesa/TiempoDeSala";
import {
  CodigoFichaMs,
  DatosFichaMs,
  FaltaComoSaleMs,
  FaltaIngresarMs,
  MaterialColaMs,
  MaterialFichaMs,
} from "../DatosFichaMs";
import { ImprimirSinPendientes } from "../DiaPublicacion";
import { BotonFichaCola } from "../FichaColaMs";
import { RetirarMs } from "../RetirarMs";
import { HojaPrestar } from "../prestamos/HojaPrestar";
import {
  colaVisible,
  diaCorto,
  duracionDeItem,
  editable,
  marcasDeItem,
  ordenAlSubirBajar,
  plural,
  porQueNoSeToma,
  totalCola,
  turnoDeProgramacion,
  unicaDelTurno,
  type FiltroCola,
  type PestanaCola,
} from "./logica";

const PESTANAS: { valor: PestanaCola; texto: string }[] = [
  { valor: "piso", texto: "Piso" },
  { valor: "externa", texto: "Externa" },
  { valor: "suspendidas", texto: "Suspendidas" },
];

const pdf = (q: Record<string, string>) =>
  `/api/quirofano/pdf?${new URLSearchParams(q).toString()}`;

/** «Sala 1 · mié 23 dic · Matutino» (+ el espacio o «turno completo»). */
export function textoLugar(
  l: LecturaMiServicio,
  t: Pick<TurnoMs, "salaId" | "fecha" | "turno" | "jornada">,
  extra?: string,
): string {
  const sala = l.salas.find((s) => s.id === t.salaId)?.nombre ?? "Sala";
  return [sala, `${diaCorto(t.fecha).toLowerCase()}`, rotuloTurno(t.turno, t.jornada), extra]
    .filter(Boolean)
    .join(" · ");
}

/** «10:30–11:59» en un solo renglón (el guion no lo parte). */
const horasJuntas = (c: CirugiaMs) =>
  textoHoras(c.inicioMin, c.finMin).replace("–", "\u2060–\u2060");

// ── Un renglón de la cola ─────────────────────────────────────────────────────

function RenglonCola({
  i,
  zona,
  hoy,
  estado,
  alElegir,
  deshabilitado,
  arrastrable = false,
  asa = false,
  soltar,
  alGuardar,
  verMaterial = false,
}: {
  /** Se puede ver (y pedir, con `alGuardar`) su material desde aquí. */
  verMaterial?: boolean;
  /** Al arrastrar otra de su cola: soltarla aquí la acomoda. */
  soltar?: string;
  i: ItemColaMs;
  /** En «Por programar»: pulsación larga la levanta y la lleva al calendario. */
  arrastrable?: boolean;
  /** Con asa para acomodar la cola a mano. */
  asa?: boolean;
  /** Tras pedir el material que la detenía. */
  alGuardar?: () => void;
  zona: string;
  hoy: string;
  /** Si no cabe, el motivo (hoja «¿A quién pones?»). */
  estado?: { ok: boolean; texto: string } | null;
  alElegir: () => void;
  deshabilitado: boolean;
}) {
  const no = porQueNoSeToma(i);
  const marcas = marcasDeItem(i);
  const mat = i.materialPedido;
  const insignia =
    mat &&
    mat.estado !== "no_requiere" &&
    mat.estado !== "falta_pedir" &&
    i.material !== "sin_contestar"
      ? mat
      : undefined;
  const subida = textoSubida(i.subidaEn, zona);
  const dur = duracionDeItem(i);
  const motivo = no ?? (estado && !estado.ok ? estado.texto : null);
  const nombre = i.paciente.nombre ?? i.paciente.iniciales;
  const donde =
    i.cola === "piso"
      ? [
          i.cama ? `Cama ${i.cama}` : null,
          i.diasEstancia !== null ? plural(i.diasEstancia, "día", "días") : null,
        ]
      : i.cola === "externa"
        ? [
            i.incapacidad === "RT"
              ? "Riesgo de trabajo"
              : i.incapacidad === "EG"
                ? "Enfermedad general"
                : null,
            i.esperaDias !== null ? `Espera ${plural(i.esperaDias, "día", "días")}` : null,
          ]
        : [textoSuspension(i) ?? "Suspendida"];
  return (
    <div className="mst-it" data-detenido={no ? "" : undefined} data-ms-soltar={soltar}>
      <div className="mst-it-f">
        <button
          type="button"
          className="mst-it-c"
          data-ms-cola-item={i.ref.id}
          data-ms-arrastrable={
            arrastrable && !deshabilitado && !no ? `cola:${i.ref.id}` : undefined
          }
          data-ms-suspension={i.suspension ? "" : undefined}
          data-detenido={no ? "" : undefined}
          disabled={deshabilitado || !!no}
          onClick={alElegir}
          aria-label={[
            nombre,
            i.paciente.edad !== null ? `${i.paciente.edad} años` : null,
            i.diagnostico,
            i.codigo,
            i.complemento,
            textoQuedan(dur),
            motivo ?? estado?.texto,
            ...donde,
            ...marcas.map((m) => m.texto),
            insignia ? textoDeMarca(insignia) : null,
            subida,
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          <span className="mst-it-n">
            <b>
              {nombre}
              {i.paciente.edad !== null ? `, ${i.paciente.edad} a` : ""}
            </b>
            <b className="mst-it-du">{textoQuedan(dur)}</b>
          </span>
          {i.diagnostico ? <span className="mst-it-d">{i.diagnostico}</span> : null}
          {i.complemento ? <span>{i.complemento}</span> : null}
          <span className="mst-it-w">
            <TextoSuspendida texto={donde.filter(Boolean).join(" · ")} />
          </span>
          {marcas.length || motivo || insignia ? (
            <span className="mst-it-p">
              {insignia ? <InsigniaMaterial {...insignia} /> : null}
              {marcas.map((m) => (
                <span key={m.clave} className="qt-pil" data-tono="naranja" data-marca={m.clave}>
                  {m.corto}
                </span>
              ))}
              {motivo ? (
                <span className="qt-pil" data-tono={no ? "rojo" : "gris"}>
                  {motivo}
                </span>
              ) : null}
            </span>
          ) : null}
        </button>
        <BotonFichaCola item={i} hoy={hoy} celular />
        {asa ? (
          <span
            className="mst-it-asa"
            data-ms-asa={no ? undefined : `cola:${i.ref.id}`}
            data-ms-asa-de={i.ref.id}
            role="img"
            aria-label={`Arrastra para acomodar a ${nombre}`}
            data-pista="Arrastra para acomodar"
          >
            <Icono nombre="asa" tamano={20} />
          </span>
        ) : null}
      </div>
      {alGuardar && no && i.cola === "externa" ? (
        <div className="mst-q-pedir">
          <RetirarMs item={i} alHecho={alGuardar} />
        </div>
      ) : null}
      {verMaterial ? (
        <div className="mst-q-pedir">
          <MaterialColaMs item={i} puede={!!alGuardar} alCambiar={alGuardar ?? (() => undefined)} />
        </div>
      ) : null}
    </div>
  );
}

/** Un solo botón con el orden (y, en Externa, qué incapacidad se ve). */
function OrdenCola({
  pestana,
  filtro,
  alFiltro,
  cola,
}: {
  pestana: ColaAcomodable;
  filtro: FiltroCola;
  alFiltro: (f: FiltroCola) => void;
  cola: ColaMs;
}) {
  const sugerido = aMano(cola[pestana]) ? "A mano" : "Sugerido";
  const orden = (
    pestana === "piso"
      ? [
          ["sugerido", sugerido],
          ["estancia", "Más días de estancia"],
        ]
      : [
          ["sugerido", sugerido],
          ["incapacidad", "Incapacidad"],
          ["espera", "Más espera"],
        ]
  ) as [string, string][];
  const cuantos = (x: "RT" | "EG") => cola.externa.filter((i) => i.incapacidad === x).length;
  const opciones: ElementoMenu[] = orden.map(([valor, etiqueta]) => ({
    etiqueta,
    marcada: filtro[pestana] === valor,
    alElegir: () => alFiltro({ ...filtro, [pestana]: valor } as FiltroCola),
  }));
  if (pestana === "externa")
    opciones.push(
      "separador",
      {
        etiqueta: `Riesgo de trabajo (${cuantos("RT")})`,
        marcada: filtro.rt,
        alElegir: () => alFiltro({ ...filtro, rt: !filtro.rt }),
      },
      {
        etiqueta: `Enfermedad general (${cuantos("EG")})`,
        marcada: filtro.eg,
        alElegir: () => alFiltro({ ...filtro, eg: !filtro.eg }),
      },
    );
  const texto = orden.find(([v]) => v === filtro[pestana])?.[1] ?? sugerido;
  const oculta =
    pestana === "externa"
      ? [filtro.rt ? null : "sin RT", filtro.eg ? null : "sin EG"].filter(Boolean).join(", ")
      : "";
  return (
    <Menu
      etiqueta={`Orden: ${texto}${oculta ? ` · ${oculta}` : ""}. Cambiar`}
      opciones={opciones}
      claseDisparador="qt-bt"
      disparador={
        <span className="mst-orden" data-ms-orden-tel="">
          <Icono nombre="ordenar" tamano={18} />
          {texto}
          {oculta ? ` · ${oculta}` : ""}
        </span>
      }
    />
  );
}

function PestanasCola({
  cola,
  pestana,
  alCambiar,
}: {
  cola: ColaMs;
  pestana: PestanaCola;
  alCambiar: (p: PestanaCola) => void;
}) {
  return (
    <div className="mst-tabs" role="tablist" aria-label="Cola">
      {PESTANAS.map((p) => (
        <button
          key={p.valor}
          type="button"
          role="tab"
          className="mst-tab"
          aria-selected={pestana === p.valor}
          onClick={() => alCambiar(p.valor)}
          data-ms-pestana={p.valor}
        >
          {p.texto} <b>{cola[p.valor].length}</b>
        </button>
      ))}
    </div>
  );
}

// ── «Por programar» (hoja desde abajo) ────────────────────────────────────────

export function HojaPorProgramar({
  abierta,
  alCerrar,
  cola,
  pestana,
  alPestana,
  filtro,
  alFiltro,
  zona,
  hoy,
  puedeProgramar,
  alTomar,
  alGuardar,
  arrastrandoId,
  alSugerido,
}: {
  /** La de la cola que se está arrastrando. */
  arrastrandoId: string | null;
  alSugerido: (p: ColaAcomodable) => void;
  abierta: boolean;
  alCerrar: () => void;
  cola: ColaMs;
  pestana: PestanaCola;
  alPestana: (p: PestanaCola) => void;
  filtro: FiltroCola;
  alFiltro: (f: FiltroCola) => void;
  zona: string;
  hoy: string;
  puedeProgramar: boolean;
  alTomar: (i: ItemColaMs) => void;
  alGuardar: () => void;
}) {
  const lista = colaVisible(cola, pestana, filtro);
  const acomodable = pestana === "suspendidas" ? null : pestana;
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo="Por programar"
      descripcion={puedeProgramar ? undefined : "Solo el jefe y su suplente programan."}
      detentes={["completa"]}
      tamano="mediano"
    >
      <div className="mt-hoja mst-hoja qt-hoja" data-ms-cola={totalCola(cola)} data-ms-cajon="">
        <PestanasCola cola={cola} pestana={pestana} alCambiar={alPestana} />
        {acomodable ? (
          <div className="mst-cola-o">
            <OrdenCola pestana={acomodable} filtro={filtro} alFiltro={alFiltro} cola={cola} />
            {puedeProgramar && aMano(cola[acomodable]) ? (
              <button
                type="button"
                className="mst-liga"
                data-ms-volver-sugerido=""
                onClick={() => {
                  alFiltro({ ...filtro, [acomodable]: "sugerido" });
                  alSugerido(acomodable);
                }}
              >
                Volver al sugerido
              </button>
            ) : puedeProgramar && lista.length ? (
              <span>Tócala o arrástrala</span>
            ) : null}
          </div>
        ) : null}
        {lista.length === 0 ? <p className="mt-calma">Nadie aquí.</p> : null}
        {lista.map((i) => (
          <RenglonCola
            key={`${i.ref.tipo}:${i.ref.id}`}
            i={i}
            zona={zona}
            hoy={hoy}
            deshabilitado={!puedeProgramar}
            alElegir={() => alTomar(i)}
            arrastrable
            asa={puedeProgramar && !!acomodable && lista.length > 1}
            soltar={
              acomodable && arrastrandoId && arrastrandoId !== i.ref.id
                ? `cola|${acomodable}|${i.ref.id}`
                : undefined
            }
            alGuardar={puedeProgramar ? alGuardar : undefined}
            verMaterial
          />
        ))}
      </div>
    </Hoja>
  );
}

// ── «¿A quién pones?» (tocar un «+» sin tener una tomada) ────────────────────

export interface LugarElegir {
  turno: TurnoMs;
  espacio: number;
  extra: boolean;
  /** Los espacios que reúne el «+» tocado (si son varios, cada uno se presta con su botón). */
  juntos?: number[];
}

export function HojaElegir({
  lugar,
  lectura,
  cola,
  alCerrar,
  alElegir,
}: {
  lugar: LugarElegir | null;
  lectura: LecturaMiServicio;
  cola: ColaMs;
  alCerrar: () => void;
  alElegir: (i: ItemColaMs, completo: boolean) => void;
}) {
  const [completo, setCompleto] = useState(false);
  const [pestana, setPestana] = useState<PestanaCola | null>(null);
  const t = lugar?.turno ?? null;
  const vacio =
    !!t && t.espacios.every((e) => !e.cirugia && !e.prestamo && !e.bloqueo) && !lugar?.extra;
  const usarCompleto = vacio && completo;
  const p: PestanaCola =
    pestana ?? (PESTANAS.find((x) => cola[x.valor].length)?.valor as PestanaCola) ?? "piso";
  const cerrar = () => {
    setCompleto(false);
    setPestana(null);
    alCerrar();
  };
  return (
    <Hoja
      abierto={!!lugar}
      alCerrar={cerrar}
      titulo="¿A quién pones?"
      descripcion={
        t && lugar ? textoLugar(lectura, t, `quedan ${textoQuedan(t.quedanMin)}`) : undefined
      }
      detentes={["completa"]}
      tituloLargo
      tamano="mediano"
      acciones={
        t && lugar ? (
          <HojaPrestar turno={t} espacio={lugar.espacio} juntos={lugar.juntos} compacta />
        ) : undefined
      }
    >
      {t && lugar ? (
        <div
          className="mt-hoja mst-hoja qt-hoja"
          data-ms-elegir={claveDestino(t.salaId, t.fecha, t.turno, lugar.espacio)}
        >
          {vacio ? (
            <div className="mt-op">
              <Interruptor
                className="flex-1"
                etiqueta="Que ocupe el turno completo"
                checked={completo}
                onChange={(ev) => setCompleto(ev.currentTarget.checked)}
              />
            </div>
          ) : null}
          <PestanasCola cola={cola} pestana={p} alCambiar={setPestana} />
          {cola[p].length === 0 ? <p className="mt-calma">Nadie aquí.</p> : null}
          {cola[p].map((i) => {
            const dur = duracionDeItem(i);
            const d = destinosDeTurno(t, lectura, dur, usarCompleto ? "completo" : "espacio").get(
              claveDestino(t.salaId, t.fecha, t.turno, usarCompleto ? 1 : lugar.espacio),
            );
            const estado = d
              ? d.ok
                ? { ok: true, texto: "Cabe" }
                : { ok: false, texto: d.motivo }
              : { ok: false, texto: "No disponible" };
            return (
              <RenglonCola
                key={`${i.ref.tipo}:${i.ref.id}`}
                i={i}
                zona={lectura.zona}
                hoy={lectura.hoy}
                estado={estado}
                deshabilitado={!estado.ok}
                alElegir={() => alElegir(i, usarCompleto)}
              />
            );
          })}
        </div>
      ) : null}
    </Hoja>
  );
}

// ── Ficha de una cirugía ──────────────────────────────────────────────────────

export interface AccionesFicha {
  alMover: () => void;
  alSubirBajar: (paso: -1 | 1) => void;
  alDesprogramar: () => void;
  alDuracion: (min: number) => void;
  alCompleto: (v: boolean) => void;
  /** Se guardó algo desde la ficha (código, material, cirujano, sangre, notas). */
  alGuardar: () => void;
}

const ORIGEN: Record<CirugiaMs["origenCola"], string> = {
  piso: "Piso",
  externa: "Consulta externa",
  urgencia: "Urgencia",
};
const ESTADO: Record<CirugiaMs["estadoChip"], string> = {
  programada: "Programada",
  operada: "Operada",
  suspendida: "Suspendida",
  cancelada: "Cancelada",
};

function Dato({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="msd-fila">
      <span>{k}</span>
      <span>{children}</span>
    </div>
  );
}

/** Acción grande de la ficha: icono y una palabra. */
function Accion({
  icono,
  children,
  ...props
}: { icono: NombreIcono; children: ReactNode } & React.ComponentProps<"button">) {
  return (
    <button type="button" {...props}>
      <Icono nombre={icono} tamano={21} />
      {children}
    </button>
  );
}

interface PropsFichaTel {
  sinComoSale: readonly string[];
  sinIngresar: readonly string[];
  cirujanos: readonly CirujanoParaElegir[];
  cirugia: CirugiaMs | null;
  lectura: LecturaMiServicio;
  ocupado: boolean;
  error: string | null;
  alCerrar: () => void;
  acciones: AccionesFicha;
}

/** La ficha: primero la cirugía y lo que se hace con ella; lo demás, en «Más datos». */
export function FichaTel(props: PropsFichaTel) {
  const { cirugia: c, lectura, alCerrar } = props;
  const lugar = c ? turnoDeProgramacion(lectura, c.programacionId) : null;
  return (
    <Hoja
      abierto={!!c}
      alCerrar={alCerrar}
      titulo={
        c ? (
          <>
            {`${c.paciente.nombre ?? c.paciente.iniciales}${c.paciente.edad !== null ? `, ${c.paciente.edad} a` : ""}`}
            <BurbujaAlergias alergias={c.alergias} lugar="titulo" />
          </>
        ) : (
          ""
        )
      }
      descripcion={
        c && lugar
          ? `${textoLugar(lectura, lugar.turno)} · ${horasJuntas(c)}`
          : c
            ? `${mayuscula(fechaLarga(c.fecha))} · ${horasJuntas(c)}`
            : undefined
      }
      detentes={["completa"]}
      tituloLargo
      tamano="grande"
    >
      {c ? <CuerpoFicha key={c.programacionId} {...props} cirugia={c} /> : null}
    </Hoja>
  );
}

function CuerpoFicha({
  cirugia: c,
  lectura,
  ocupado,
  error,
  acciones,
  cirujanos,
  sinComoSale,
  sinIngresar,
}: Omit<PropsFichaTel, "cirugia"> & { cirugia: CirugiaMs }) {
  const lugar = turnoDeProgramacion(lectura, c.programacionId);
  const suya = c.servicioHospitalId === lectura.servicio.id;
  const puede = suya && editable(lectura, c);
  const zona = lectura.zona;
  const subir = lugar ? ordenAlSubirBajar(lugar.turno, c.programacionId, -1) : null;
  const bajar = lugar ? ordenAlSubirBajar(lugar.turno, c.programacionId, 1) : null;
  const unica = !!lugar && unicaDelTurno(lugar.turno, c.programacionId);
  const subida = textoMarca(c.subidaEn, zona);
  const colocada = textoColocada(c.colocadaEn, c.colocadaPor, zona);
  const [masDatos, setMasDatos] = useState(false);
  const procedimiento = useCorregirProcedimiento({
    cirugia: c,
    puede:
      suya &&
      puedeCorregir(c, { suya: lectura.puedeProgramar, cerrada: c.estadoChip !== "programada" }),
    zona,
    material: materialYaPedido(c.materialPedido?.estado),
    hoja: c.hojaImpresa,
    diagnostico: c.diagnostico,
    corregir: (d) => corregirProcedimientoAccion(d).catch(fallaDeAccionCallada),
    alGuardar: acciones.alGuardar,
  });
  const material = suya ? (
    <MaterialFichaMs
      cirugia={c}
      puede={lectura.puedeProgramar}
      marca={lectura.generadoEn}
      alGuardar={acciones.alGuardar}
    />
  ) : null;
  return (
    <div
      className="mt-hoja mst-hoja qt-hoja"
      data-ms-ficha={c.programacionId}
      data-estado={c.estadoChip}
    >
      {error ? (
        <p className="mt-aviso" data-tono="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mst-tarj mst-cir">
        {c.diagnostico?.texto ? <span>{c.diagnostico.texto}</span> : null}
        <div className="qx-procedimiento">
          <p>
            <b>{c.complemento || "Sin cirugía escrita"}</b>
            {c.codigo ? <small> {c.codigo}</small> : null}
          </p>
          {procedimiento.boton}
        </div>
        {procedimiento.antes}
        {c.estadoChip !== "programada" || c.horaFija || c.turnoCompleto ? (
          <span className="mst-it-p">
            {c.estadoChip !== "programada" ? (
              <span className="qt-pil" data-tono={c.estadoChip === "operada" ? "verde" : "rojo"}>
                {ESTADO[c.estadoChip]}
              </span>
            ) : null}
            {c.turnoCompleto ? (
              <span className="qt-pil" data-tono="azul">
                Turno completo
              </span>
            ) : null}
            {c.horaFija ? (
              <span
                className="qt-pil"
                data-pista="Programada por horas antes del cambio: al moverla entra a la cadena"
              >
                <Icono nombre="reloj" tamano={12} /> Hora fija
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      {procedimiento.panel}
      <FaltaComoSaleMs cirugia={c} sinComoSale={sinComoSale} />
      <FaltaIngresarMs cirugia={c} sinIngresar={sinIngresar} />
      {c.estadoChip === "programada" ? null : material}
      {suya ? (
        <CodigoFichaMs
          zona={zona}
          cirugia={c}
          puede={lectura.puedeProgramar && c.estadoChip === "programada"}
          alGuardar={acciones.alGuardar}
        />
      ) : null}
      {puede || c.estadoChip === "programada" ? (
        <div className="mst-acc" data-ocupado={ocupado || undefined}>
          {puede ? (
            <Accion icono="flecha-derecha" data-tono="solido" onClick={acciones.alMover}>
              Mover
            </Accion>
          ) : null}
          {puede && subir ? (
            <Accion
              icono="chevron-arriba"
              aria-label="Subir en el turno"
              onClick={() => acciones.alSubirBajar(-1)}
              disabled={ocupado}
            >
              Subir
            </Accion>
          ) : null}
          {puede && bajar ? (
            <Accion
              icono="chevron-abajo"
              aria-label="Bajar en el turno"
              onClick={() => acciones.alSubirBajar(1)}
              disabled={ocupado}
            >
              Bajar
            </Accion>
          ) : null}
          {c.estadoChip === "programada" ? (
            <ImprimirSinPendientes>
              <HojaImprimirPDF
                ruta={pdf({
                  tipo: "hoja_quirurgica",
                  fecha: c.fecha,
                  programaciones: c.programacionId,
                })}
                titulo={c.hojaImpresa ? "Reimprimir su hoja" : "Imprimir su hoja"}
                descripcion={
                  c.hojaImpresa
                    ? "Lleva la marca «Reimpresa»: sustituye a la que ya se entregó."
                    : "Carta vertical, con su QR para registrar cómo terminó."
                }
                orientacion="vertical"
                sujeto="La hoja"
                tituloVista="Vista previa de la hoja quirúrgica"
                archivo={`hoja-quirurgica-${c.fecha}.pdf`}
                errorGenerico="No se pudo generar la hoja quirúrgica. Vuelve a intentarlo."
                disparador={
                  <Accion
                    icono="imprimir"
                    aria-label={c.hojaImpresa ? "Reimprimir hoja" : "Imprimir hoja"}
                  >
                    Hoja
                  </Accion>
                }
                datosBoton={{ "data-ms-imprimir": c.programacionId }}
              />
            </ImprimirSinPendientes>
          ) : null}
          {puede && c.fecha > lectura.hoy ? (
            <Accion
              icono="deshacer"
              aria-label="A la cola: desprogramar"
              onClick={acciones.alDesprogramar}
              disabled={ocupado}
            >
              A la cola
            </Accion>
          ) : null}
        </div>
      ) : null}
      <div className="mst-tarj">
        <div className="mst-fil">
          <span>Tiempo de sala</span>
          {puede ? (
            <PasoDuracion valor={c.duracionMin} alCambiar={acciones.alDuracion} />
          ) : (
            <b className="tabular-nums">{textoQuedan(c.duracionMin)}</b>
          )}
        </div>
        {puede && unica ? (
          <div className="mst-fil">
            <Interruptor
              className="flex-1"
              etiqueta="Turno completo"
              checked={c.turnoCompleto}
              disabled={ocupado}
              onChange={(ev) => acciones.alCompleto(ev.currentTarget.checked)}
            />
          </div>
        ) : null}
      </div>
      {suya && c.estadoChip === "programada" && c.fecha <= lectura.hoy ? (
        <EnlaceTransicion
          href={`${RUTA_CIERRE}/${c.cirugiaId}`}
          transicion="avanzar"
          className="mst-enlace-b"
          data-ms-cierre={c.cirugiaId}
          aria-label="Registrar cierre: cómo terminó, suspendida o cancelada"
        >
          <Icono nombre="sello" tamano={17} />
          Registrar cierre
        </EnlaceTransicion>
      ) : null}
      {c.protocoloIncompleto.length ? (
        <p className="mt-aviso" data-ms-aviso="protocolo">
          <Icono nombre="atencion" tamano={16} />
          <span>{textoDeFalta(c.protocoloIncompleto)}. Queda programada así.</span>
        </p>
      ) : null}
      {c.estadoChip === "programada" && material ? (
        <section className="mst-material" aria-label="Material">
          <h3>Material</h3>
          {material}
        </section>
      ) : null}
      {c.estadoChip === "operada" ? null : (
        <RanuraRequisitos
          cirugia={c.ref}
          servicioHospitalId={c.servicioHospitalId}
          protocolo={c.protocolo}
          version={c.version}
          compacto
          soloLectura
        />
      )}
      <div className="mst-tarj">
        <button
          type="button"
          className="mst-fil"
          aria-expanded={masDatos}
          onClick={() => setMasDatos(!masDatos)}
          data-ms-mas-datos=""
        >
          <span>Más datos</span>
          <Icono nombre={masDatos ? "chevron-arriba" : "chevron-abajo"} tamano={18} />
        </button>
        <div className="mst-mas" hidden={!masDatos}>
          <div className="msd">
            <Dato k="Origen">
              {ORIGEN[c.origenCola]}
              {c.cama ? ` · cama ${c.cama}` : ""}
            </Dato>
            {subida ? <Dato k="Subida a la cola">{subida}</Dato> : null}
            {colocada ? <Dato k="Colocada">{colocada.replace(/^Programada /, "")}</Dato> : null}
          </div>
          {suya ? (
            <DatosFichaMs
              cirugia={c}
              cirujanos={cirujanos}
              editable={puede}
              zona={zona}
              alGuardar={acciones.alGuardar}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ── Leyenda y hojas del día ───────────────────────────────────────────────────

export function HojaLeyenda({ abierta, alCerrar }: { abierta: boolean; alCerrar: () => void }) {
  const fila = (muestra: ReactNode, texto: string) => (
    <div className="mst-ley">
      {muestra}
      <span>{texto}</span>
    </div>
  );
  return (
    <Hoja abierto={abierta} alCerrar={alCerrar} titulo="Qué significa" tamano="chico">
      <div className="mt-hoja mst-hoja qt-hoja">
        {fila(<span className="mst-ley-m" data-turno="matutino" />, "Matutino")}
        {fila(<span className="mst-ley-m" data-turno="vespertino" />, "Vespertino")}
        {fila(<span className="mst-ley-m" data-turno="nocturno" />, "Nocturno")}
        {fila(
          <span className="mst-ley-m" data-estado="programada" />,
          "Programada (color del servicio)",
        )}
        {fila(<span className="mst-ley-m" data-estado="operada" />, "Operada")}
        {fila(
          <span className="mst-ley-m" data-estado="suspendida" />,
          "Suspendida o cancelada (no ocupa)",
        )}
        {fila(<span className="mst-ley-m" data-estado="libre" />, "Libre: toca para programar")}
        {fila(<Icono nombre="lapiz" tamano={15} className="mst-ic-nar" />, "Cambió")}
        {fila(
          <MarcaMaterial estado="solicitado" tamano={17} />,
          "Material: verde confirmado, naranja por confirmar, rojo sin existencia",
        )}
        {fila(<Icono nombre="reloj" tamano={15} />, "Hora fija: se programó por horas")}
        {fila(
          <Icono nombre="atencion" tamano={15} className="mst-ic-nar" />,
          "Le falta código o protocolo",
        )}
        {fila(<Icono nombre="candado" tamano={15} />, "En la colegiada: solo lectura")}
      </div>
    </Hoja>
  );
}

/** «Hoja del día» y «Hojas quirúrgicas» de una fecha (botones que abren su vista previa). */
export function BotonesHojasDelDia({
  fecha,
  puedePublicar,
  soloIconos,
}: {
  fecha: string;
  puedePublicar: boolean;
  soloIconos: boolean;
}) {
  const largo = mayuscula(fechaLarga(fecha));
  return (
    <>
      <ImprimirSinPendientes>
        <HojaImprimirPDF
          ruta={pdf({ tipo: "hoja_dia", fecha })}
          titulo="Hoja del día"
          descripcion={`Carta horizontal · ${largo}. Por sala y turno.`}
          orientacion="horizontal"
          sujeto="La hoja del día"
          tituloVista="Vista previa de la hoja del día"
          archivo={`hoja-del-dia-${fecha}.pdf`}
          errorGenerico="No se pudo generar la hoja del día. Vuelve a intentarlo."
          disparador={
            soloIconos ? (
              <button
                type="button"
                className="mt-ib"
                aria-label="Hoja del día"
                data-pista="Hoja del día"
              >
                <Icono nombre="documento" tamano={19} />
              </button>
            ) : (
              <Boton variante="gris" tamano="normal" icono="documento" ancho="completo">
                Hoja del día
              </Boton>
            )
          }
          datosBoton={{ "data-imprimir-hoja-dia": "" }}
        />
      </ImprimirSinPendientes>
      {puedePublicar ? (
        <ImprimirSinPendientes>
          <HojaImprimirPDF
            ruta={pdf({ tipo: "hoja_quirurgica", fecha })}
            titulo="Hojas quirúrgicas"
            descripcion={`Una por cirugía · carta vertical · ${largo}.`}
            orientacion="vertical"
            sujeto="Las hojas"
            tituloVista="Vista previa de las hojas quirúrgicas"
            archivo={`hojas-quirurgicas-${fecha}.pdf`}
            errorGenerico="No se pudieron generar las hojas quirúrgicas. Vuelve a intentarlo."
            disparador={
              soloIconos ? (
                <button
                  type="button"
                  className="mt-ib"
                  aria-label="Hojas quirúrgicas"
                  data-pista="Hojas quirúrgicas"
                >
                  <Icono nombre="imprimir" tamano={19} />
                </button>
              ) : (
                <Boton variante="gris" tamano="normal" icono="imprimir" ancho="completo">
                  Hojas quirúrgicas
                </Boton>
              )
            }
            datosBoton={{ "data-imprimir-hojas-quirurgicas": "" }}
          />
        </ImprimirSinPendientes>
      ) : null}
    </>
  );
}

export function HojaHojasDelDia({
  fecha,
  alCerrar,
  puedePublicar,
  children,
}: {
  fecha: string | null;
  alCerrar: () => void;
  puedePublicar: boolean;
  /** Lo que cambió y pide reimprimir su hoja. */
  children?: ReactNode;
}) {
  return (
    <Hoja
      abierto={!!fecha}
      alCerrar={alCerrar}
      titulo="Hojas"
      detentes={["media", "completa"]}
      descripcion={fecha ? mayuscula(fechaLarga(fecha)) : undefined}
      tamano="chico"
    >
      {fecha ? (
        <div className="mt-hoja mst-hoja">
          <BotonesHojasDelDia fecha={fecha} puedePublicar={puedePublicar} soloIconos={false} />
          {children}
        </div>
      ) : null}
    </Hoja>
  );
}
