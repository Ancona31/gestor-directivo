"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Aviso, Boton, BurbujaIcono, Icono, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { useEsTelefono } from "@/componentes/quirofano";
import { textoFaltas } from "@/componentes/quirofano/formulario/faltas";
import { PalabrasEnteras } from "@/componentes/quirofano/PalabrasEnteras";
import { BuscadorProcedimiento } from "@/componentes/quirofano/BuscadorProcedimiento";
import { buscarOperacionCie } from "@/componentes/quirofano/fuente-cie";
import { nombreDelCatalogo } from "@/lib/dominio/quirofano/cie";
import type { CierreBd } from "@/lib/datos/quirofano/cierre";
import {
  CAUSAS_CANCELACION,
  GRUPOS_SUSPENSION,
  causaConGrupo,
  esInherente,
  regresaACola,
  type GrupoCausa,
} from "@/lib/dominio/quirofano/causas";
import {
  AYUDA_CIRUJANO,
  AYUDA_HERIDA,
  HERIDAS,
  PREGUNTA_CUAL_SE_HIZO,
  PREGUNTA_PLANEADA,
  PASO_MINUTOS,
  DESTINOS,
  SALIDAS_OPERADO,
  SANGRADO_RAPIDO,
  conLoPlaneado,
  conCodigo,
  datosCierre,
  datosNoRealizada,
  errorComplementoRealizada,
  estadoInicial,
  faltaSale,
  faltan,
  faltanEnCorto,
  pideHb,
  preguntaDe,
  salioComoSePlaneo,
  sangradoMl,
  textoFalta,
  type EstadoCierre,
} from "@/lib/dominio/quirofano/cierre";
import { fallaDeAccionCallada, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import {
  cerrarCirugiaAccion,
  noRealizadaAccion,
  type ResultadoCerrar,
} from "@/lib/servidor/quirofano/cierre";
import { CapturaMaterialUsado } from "@/componentes/material";
import { claveDeEnvio, SIN_CONEXION } from "@/componentes/material/fuentes";
import { cirujanosDelDia, conCirujanoDeLaLista } from "@/lib/dominio/quirofano/cirujanos";
import { fechaEn } from "@/lib/dominio/fechas";
import {
  borradorDeUsado,
  cargaDeUsado,
  conOpcionVigente,
  faltaDeUsado,
  seDijo,
  type MaterialUsadoVista,
  usadoVisto,
} from "@/lib/material/usado";
import { congelar } from "@/lib/dominio/guardado";
import {
  buscarPiezasUsadas,
  guardarMaterialUsado,
  leerMaterialUsado,
} from "../../../_material/acciones";
import { MaterialTrasCerrar } from "./MaterialTrasCerrar";
import { PreguntasSale } from "./ComoSale";
import { PreguntaDestino } from "./Destino";
import { FilasCirugia, TarjetaPlaneada } from "./Planeada";
import { Pregunta } from "./Pregunta";
import { Precargado } from "./Precargado";
import {
  BloqueResultado,
  ReintentarResultado,
  renglonResultado,
  useResultadoPosquirurgico,
  type DesenlaceResultado,
  type ResultadoPosquirurgicoEstado,
} from "./ResultadoPosquirurgico";
import { SuspendidaOperada } from "./SuspendidaOperada";
import "./cierre.css";
import { NOMBRE_PUNTO, PUNTOS_PROTOCOLO } from "@/lib/dominio/quirofano/vigencias";
import { conTope, soloLeer } from "@/lib/navegacion/fila";

const buscarPiezasUsadasConTope = conTope(buscarPiezasUsadas);

/**
 * Cierre de una cirugía (quirofano-dia.md §3 y §4; maqueta «Cierre por QR»): el mismo formulario
 * para el QR de la hoja, «Cerrar a mano» y el pendiente «sin cierre». Empieza con «¿Se operó?»
 * (el jefe, 16-dic): los tres desenlaces en la misma pantalla. Ya en su día viene en «Sí»; en orden
 * y con el menor número de toques (caso normal: 5; internado, 6: «¿Cómo sale?», 0964). El material
 * usado se anota aquí si se sabe y se guarda después de cerrar: nunca detiene el cierre. El tipo de
 * herida nunca viene marcado. «No se operó»: se suspendió (se reprograma) o se canceló (ya no se
 * opera) con su causa oficial, en dos toques (grupo y motivo).
 */

type Fin =
  | {
      tipo: "cerrada";
      r: ResultadoCerrar;
      sangrado: number;
      /** Lo que se hizo, con su código y complemento; null si fue la planeada. */
      realizada: string | null;
      /** 1129: cómo quedó el estudio de imagen del resultado (solo internado). */
      resultado: DesenlaceResultado | null;
      /** Lo anotado del material no se guardó (la cirugía sí quedó cerrada). */
      errorMaterial: string | null;
    }
  | { tipo: "suspendida" | "cancelada"; causa: string; inherente: boolean };

/** La respuesta se perdió: pudo quedar. Repetir es seguro, va con la misma clave. */
const SIN_RESPUESTA =
  "No sabemos si se guardó: se cortó la conexión. Toca «Guardar» otra vez; si ya había quedado, no se repite.";

const hora = (ms: number, zona: string) =>
  new Intl.DateTimeFormat("es-MX", {
    timeZone: zona,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(ms));

function SiNo({
  valor,
  alElegir,
  etiqueta,
  si = "Sí",
  no = "No",
  noPrimero = false,
  siDeshabilitado = false,
}: {
  valor: boolean | null;
  alElegir: (v: boolean) => void;
  etiqueta: string;
  si?: string;
  no?: string;
  noPrimero?: boolean;
  siDeshabilitado?: boolean;
}) {
  const b = (v: boolean) => (
    <button
      key={String(v)}
      type="button"
      aria-pressed={valor === v}
      disabled={v && siDeshabilitado}
      onClick={() => alElegir(v)}
    >
      {v ? si : no}
    </button>
  );
  return (
    <div className="cz-yn" role="group" aria-label={etiqueta}>
      {noPrimero ? [b(false), b(true)] : [b(true), b(false)]}
    </div>
  );
}

export function FormularioCierre({
  c,
  via,
  ahora,
  nombre,
  usado: vistaUsado,
}: {
  c: CierreBd;
  via: "qr" | "mano";
  /** Instante del servidor (las horas de una urgencia sin programación arrancan de aquí). */
  ahora: number;
  /** Quién llena (queda a su nombre). */
  nombre: string | null;
  /** Lo pedido y, si el cierre se anuló, lo que ya se había anotado. null: no se pudo leer. */
  usado: MaterialUsadoVista | null;
}) {
  const [escrito, setE] = useState<EstadoCierre>(() =>
    estadoInicial({
      inicio: c.inicio,
      fin: c.fin,
      // El programado, si se puede elegir; uno que ya no está en la lista (dado de baja) se vuelve a
      // preguntar, porque la base no lo acepta. Nunca quien captura.
      cirujanoId: c.cirujanos.some((x) => x.id === c.cirujano_id) ? c.cirujano_id : null,
      mayor: c.mayor,
      ahora,
      internado: c.internado === true,
      cerrable: c.cerrable,
      // Consulta externa: lo de la solicitud. Internado en otro servicio no hay nada que preguntar.
      destino:
        !c.externa || c.internado
          ? undefined
          : c.externa.situacion === "otro_servicio"
            ? c.externa.ruta === "ambulatoria"
              ? "casa"
              : "interna"
            : c.externa.sugerido,
      zona: c.zona,
    }),
  );
  // El suplente de fuera solo se ofrece si suplía el día que se operó, o si la cirugía ya era suya.
  const dia = fechaEn(new Date(escrito.entrada), c.zona);
  const cirujanos = cirujanosDelDia(c.cirujanos, dia, c.cirujano_id);
  const e = conCirujanoDeLaLista(escrito, cirujanos);
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cambiarCirujano, setCambiarCirujano] = useState(false);
  // Teléfono, tras «Salió como se planeó»: primero lo que falta y lo demás en renglones que se abren.
  const [corto, setCorto] = useState(false);
  const telefono = useEsTelefono();
  const [fin, setFin] = useState<Fin | null>(null);
  const resultado = useResultadoPosquirurgico();
  const clave = useRef<string | null>(null);
  const [inicialUsado] = useState(() => vistaUsado && borradorDeUsado(vistaUsado));
  const [borrador, setBorrador] = useState(inicialUsado);
  const claveUsado = useRef<string | null>(null);
  // Lo anotado al abrir: si otra persona anotó otras piezas mientras tanto, se quedan las dos (1387).
  const [vistoUsado, setVistoUsado] = useState(() =>
    vistaUsado ? congelar(usadoVisto(vistaUsado)) : undefined,
  );
  const cambiar = (f: (x: EstadoCierre) => EstadoCierre) => {
    setError(null);
    setE(f);
  };
  /** Guarda lo anotado (la misma clave por intento). null: nada que guardar, o ya quedó. */
  async function guardarUsado(): Promise<string | null> {
    // Sin tocar nada tras anular el cierre, lo de antes ya está guardado.
    if (!borrador || !seDijo(borrador) || (vistaUsado?.version && borrador === inicialUsado))
      return null;
    claveUsado.current ??= claveDeEnvio();
    const r = await guardarMaterialUsado(
      c.cirugia_id,
      cargaDeUsado(borrador),
      vistaUsado?.version ?? null,
      claveUsado.current,
      vistoUsado,
    ).catch(siFallaLaAccion(SIN_CONEXION));
    if (r.ok) return null;
    // El pedido cambió con esta pantalla abierta y la opción elegida ya no está: «Reintentar» guarda lo mismo en la de ahora.
    const ahora = borrador.opcionId
      ? await soloLeer(leerMaterialUsado, c.cirugia_id).catch(siFallaLaAccion(SIN_CONEXION))
      : null;
    const vigente = ahora?.ok ? conOpcionVigente(ahora.valor, borrador) : null;
    if (!ahora?.ok || !vigente) return r.error;
    claveUsado.current = null;
    setBorrador(vigente.borrador);
    if (vistoUsado) setVistoUsado(congelar({ ...vistoUsado, opcion: ahora.valor.opcionId }));
    return vigente.opcion
      ? `El pedido cambió: ahora es ${vigente.opcion.nombre}. Lo que anotaste sigue aquí; toca Reintentar para guardarlo.`
      : "El pedido cambió y esa opción ya no está. Lo que anotaste sigue aquí: toca Reintentar para guardarlo y, después, Cambiar para elegir la opción.";
  }
  const lista = faltan(e);
  const falta = e.realizada === null ? "" : textoFaltas(faltanEnCorto(e));
  const marca = (k: string) => intento && lista.includes(k);

  if (fin)
    return (
      <Terminado
        c={c}
        fin={fin}
        via={via}
        nombre={nombre}
        resultado={resultado}
        alReintentar={(d) => setFin((f) => (f?.tipo === "cerrada" ? { ...f, resultado: d } : f))}
        guardarMaterial={guardarUsado}
        alGuardarMaterial={() => {
          setFin((f) => (f?.tipo === "cerrada" ? { ...f, errorMaterial: null } : f));
          // Consulta externa: ya guardado, su página enseña además cómo quedó el ingreso.
          if (e.pideDestino) iniciar(() => router.refresh());
        }}
      />
    );

  const cirujano = cirujanos.find((x) => x.id === e.cirujanoId)?.nombre ?? null;
  const planeada = conCodigo(c.procedimiento_cie9, c.procedimiento);
  const diagnostico = conCodigo(c.diagnostico_cie10, c.diagnostico);
  const sangrado = sangradoMl(e);

  async function guardar() {
    if (lista.length) {
      setIntento(true);
      // A la que dice el botón, ya marcada (en el teléfono puede estar plegada en «Ya contestado»).
      const id = preguntaDe(lista[0], e);
      requestAnimationFrame(() =>
        document
          .querySelector(`[data-pregunta="${id}"]`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" }),
      );
      return;
    }
    setGuardando(true);
    setError(null);
    clave.current ??= crypto.randomUUID();
    if (e.realizada) {
      const r = await cerrarCirugiaAccion(c.cirugia_id, datosCierre(e), via, clave.current).catch(
        fallaDeAccionCallada,
      );
      if (!r || !r.ok) {
        setGuardando(false);
        return setError(r ? r.mensaje : SIN_RESPUESTA);
      }
      // 1290: el material usado va después de cerrar y nunca lo deshace.
      const errorMaterial = await guardarUsado();
      // Consulta externa: la misma página enseña cómo quedó su ingreso y deja cambiarlo.
      if (e.pideDestino && !errorMaterial) {
        window.scrollTo(0, 0);
        return iniciar(() => router.refresh());
      }
      // 1129: la cirugía ya quedó cerrada; las fotos del resultado van después y nunca la deshacen.
      const d = e.internado ? await resultado.guardar(c.cirugia_id) : null;
      setGuardando(false);
      setFin({
        tipo: "cerrada",
        r,
        sangrado: sangrado ?? 0,
        realizada:
          e.planeada === false && e.realizadaCie9
            ? conCodigo(e.realizadaCie9.codigo, e.realizadaCie9.texto)
            : null,
        resultado: d,
        errorMaterial,
      });
    } else {
      const d = datosNoRealizada(e);
      const r = await noRealizadaAccion(
        c.cirugia_id,
        {
          tipo: d.tipo!,
          causa: d.causa!,
          detalle: d.detalle,
          queFalta: d.queFalta,
          faltan: d.faltan,
        },
        via,
        clave.current,
      ).catch(fallaDeAccionCallada);
      setGuardando(false);
      if (!r) return setError(SIN_RESPUESTA);
      if (!r.ok) return setError(r.mensaje);
      setFin({
        tipo: d.tipo!,
        causa: r.causaTexto || causaConGrupo(d.causa!) || "",
        inherente: esInherente(d.causa!),
      });
    }
  }

  const dicho = !!borrador && seDijo(borrador);
  const faltaUsado = borrador && (dicho || c.material.length) ? faltaDeUsado(borrador) : [];
  const resumenUsado = dicho
    ? borrador.noSeUso
      ? "No se usó"
      : faltaUsado.length
        ? "Falta una medida"
        : "Anotado"
    : c.material.length
      ? "Falta anotarlo"
      : "No se pidió";
  const grupo = GRUPOS_SUSPENSION.find((g) => g.clave === e.grupo) ?? null;

  // Cada pregunta, una vez: el orden cambia en el teléfono tras «Salió como se planeó».
  const p = {
    planeada: (
      <Pregunta
        titulo={PREGUNTA_PLANEADA}
        pendiente={
          e.planeada === null ||
          (e.planeada === false && (!e.realizadaCie9 || !!errorComplementoRealizada(e)))
        }
        falta={
          marca("cirugía realizada")
            ? e.planeada === false
              ? "Falta buscar la cirugía que se hizo."
              : "Falta decir si se hizo la planeada."
            : marca("complemento de la cirugía realizada")
              ? errorComplementoRealizada(e)
              : null
        }
        id="planeada"
      >
        <TarjetaPlaneada
          procedimiento={planeada}
          diagnostico={c.diagnostico || c.diagnostico_cie10 ? `Dx ${diagnostico}` : ""}
        />
        <SiNo
          etiqueta={PREGUNTA_PLANEADA}
          si="Sí, esa"
          no="No, fue otra"
          valor={e.planeada}
          alElegir={(v) =>
            cambiar((x) => ({ ...x, planeada: v, realizadaCie9: v ? null : x.realizadaCie9 }))
          }
        />
        {e.planeada === false ? (
          <div className="cz-otra" data-cual-se-hizo="">
            <h4 className="cz-qt">{PREGUNTA_CUAL_SE_HIZO}</h4>
            <div className="cz-grp p-3">
              <BuscadorProcedimiento
                diagnostico={{ codigo: c.diagnostico_cie10, texto: c.diagnostico }}
                buscar={buscarOperacionCie}
                codigo={
                  e.realizadaCie9
                    ? {
                        codigo: e.realizadaCie9.codigo,
                        descripcion: e.realizadaCie9.descripcion ?? "",
                      }
                    : null
                }
                texto={e.realizadaCie9?.texto ?? ""}
                maxTexto={300}
                error={
                  (marca("complemento de la cirugía realizada") && errorComplementoRealizada(e)) ||
                  undefined
                }
                autoFocus
                alCambiar={(v) =>
                  cambiar((x) => ({
                    ...x,
                    realizadaCie9: v.codigo
                      ? {
                          codigo: v.codigo.codigo,
                          texto: v.texto,
                          descripcion: nombreDelCatalogo(v.codigo),
                        }
                      : null,
                  }))
                }
              />
            </div>
          </div>
        ) : null}
      </Pregunta>
    ),
    complicaciones: (
      <Pregunta
        titulo="Complicaciones"
        pendiente={e.complicaciones === null}
        falta={
          marca("complicaciones")
            ? e.complicaciones
              ? "Escribe cuál complicación."
              : "Falta decir si hubo complicaciones."
            : null
        }
        id="complicaciones"
      >
        <SiNo
          etiqueta="Complicaciones"
          valor={e.complicaciones}
          noPrimero
          alElegir={(v) => cambiar((x) => ({ ...x, complicaciones: v }))}
        />
        {e.complicaciones ? (
          <div className="cz-grp mt-2">
            <div className="cz-set">
              <input
                className="cz-in"
                value={e.complicacionesTexto}
                maxLength={300}
                placeholder="Cuál, en pocas palabras"
                aria-label="Cuál complicación"
                onChange={(ev) => cambiar((x) => ({ ...x, complicacionesTexto: ev.target.value }))}
              />
            </div>
          </div>
        ) : null}
      </Pregunta>
    ),
    sangrado: (
      <Pregunta
        titulo="Sangrado"
        nota={pideHb(sangrado) ? "se pedirá Hb de control" : undefined}
        pendiente={sangrado === null}
        falta={marca("sangrado") ? "Falta el sangrado." : null}
        id="sangrado"
      >
        <div className="cz-quick" role="group" aria-label="Sangrado">
          {SANGRADO_RAPIDO.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={e.sangrado === v}
              onClick={() => cambiar((x) => ({ ...x, sangrado: v }))}
            >
              {v} ml
            </button>
          ))}
          <button
            type="button"
            aria-pressed={e.sangrado === "otro"}
            onClick={() => cambiar((x) => ({ ...x, sangrado: "otro" }))}
          >
            Otro
          </button>
        </div>
        {e.sangrado === "otro" ? (
          <div className="cz-grp mt-2">
            <label className="cz-set">
              <span className="cz-k">Mililitros</span>
              <input
                className="cz-in cz-num"
                inputMode="numeric"
                autoFocus
                value={e.sangradoOtro}
                aria-label="Sangrado en mililitros"
                onChange={(ev) =>
                  cambiar((x) => ({ ...x, sangradoOtro: ev.target.value.replace(/\D/g, "") }))
                }
              />
            </label>
          </div>
        ) : null}
      </Pregunta>
    ),
    horas: (
      <Pregunta
        titulo="Entrada y salida de quirófano"
        nota={
          c.inicio ? (
            <span className="cz-pre">
              <Icono nombre="reloj" tamano={13} />
              precargadas con la hora programada
            </span>
          ) : undefined
        }
        falta={marca("horas") ? "La salida debe ser después de la entrada." : null}
        id="horas"
      >
        <div className="cz-hrs">
          {(["entrada", "salida"] as const).map((k) => (
            <div className="cz-hr" key={k}>
              <span>{k === "entrada" ? "Entró" : "Salió"}</span>
              <div className="cz-stp">
                <button
                  type="button"
                  aria-label={`${k === "entrada" ? "Entrada" : "Salida"}: ${PASO_MINUTOS} minutos antes`}
                  onClick={() => cambiar((x) => ({ ...x, [k]: x[k] - PASO_MINUTOS * 60_000 }))}
                >
                  −
                </button>
                <b data-hora={k}>{hora(e[k], c.zona)}</b>
                <button
                  type="button"
                  aria-label={`${k === "entrada" ? "Entrada" : "Salida"}: ${PASO_MINUTOS} minutos después`}
                  onClick={() => cambiar((x) => ({ ...x, [k]: x[k] + PASO_MINUTOS * 60_000 }))}
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
      </Pregunta>
    ),
    cirujano: (
      <Pregunta
        titulo={
          <>
            Quién operó
            <BurbujaIcono titulo="Quién operó" texto={AYUDA_CIRUJANO}>
              <Icono nombre="pregunta" tamano={18} />
            </BurbujaIcono>
          </>
        }
        nota={
          cirujano && e.cirujanoId === c.cirujano_id ? (
            <span className="cz-pre">precargado</span>
          ) : undefined
        }
        pendiente={!cirujano}
        falta={marca("quién operó") ? "Falta decir quién operó." : null}
        id="cirujano"
      >
        <div className="cz-grp">
          {cirujano ? (
            <div className="cz-set">
              <span className="cz-k">{cirujano}</span>
              <Boton
                variante="plano"
                tamano="compacto"
                onClick={() => setCambiarCirujano((v) => !v)}
              >
                {cambiarCirujano ? "Listo" : "Cambiar"}
              </Boton>
            </div>
          ) : null}
          {!cirujanos.length ? (
            <div className="cz-set">
              <span className="cz-k text-texto-secundario">
                No hay médicos en la lista. El jefe del servicio los da de alta.
              </span>
            </div>
          ) : cambiarCirujano || !cirujano ? (
            <div className="cz-set">
              <div className="cz-quick" role="group" aria-label="Quién operó">
                {cirujanos.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    aria-pressed={e.cirujanoId === x.id}
                    onClick={() => {
                      cambiar((y) => ({ ...y, cirujanoId: x.id }));
                      setCambiarCirujano(false);
                    }}
                  >
                    {x.nombre}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </Pregunta>
    ),
    mayor: (
      <Pregunta titulo="Cirugía mayor" nota={<span className="cz-pre">precargada</span>}>
        <SiNo
          etiqueta="Cirugía mayor"
          valor={e.mayor}
          si="Mayor"
          no="Menor"
          alElegir={(v) => cambiar((x) => ({ ...x, mayor: v }))}
        />
      </Pregunta>
    ),
    herida: (
      <Pregunta
        titulo={
          <>
            Tipo de herida
            <BurbujaIcono titulo="Tipo de herida" texto={AYUDA_HERIDA}>
              <Icono nombre="pregunta" tamano={18} />
            </BurbujaIcono>
          </>
        }
        nota="siempre se elige"
        pendiente={e.herida === null}
        falta={marca("tipo de herida") ? "Falta elegir el tipo de herida." : null}
        id="herida"
      >
        <div className="cz-yn" role="group" aria-label="Tipo de herida">
          {HERIDAS.map((h) => (
            <button
              key={h.clave}
              type="button"
              aria-pressed={e.herida === h.clave}
              onClick={() => cambiar((x) => ({ ...x, herida: h.clave }))}
            >
              {h.texto}
            </button>
          ))}
        </div>
      </Pregunta>
    ),
    material: (
      <Pregunta
        titulo="Material usado"
        nota={vistaUsado ? "si no lo sabes ahora, se completa después" : undefined}
        id="material"
      >
        {vistaUsado && borrador ? (
          <CapturaMaterialUsado
            vista={vistaUsado}
            valor={borrador}
            alCambiar={(b) => {
              claveUsado.current = null;
              setBorrador(b);
            }}
            piezas={buscarPiezasUsadasConTope}
            pedidoEscrito={c.material[0]?.descripcion}
          />
        ) : (
          <div className="cz-grp">
            <div className="cz-set">
              <span className="cz-k text-texto-secundario">Se anota después de cerrar.</span>
            </div>
          </div>
        )}
      </Pregunta>
    ),
    aqui:
      c.externa?.situacion === "aqui" ? (
        <Aviso
          tono="info"
          titulo={c.cama ? `Ya está internado, cama ${c.cama}` : "Ya está internado"}
          className="mt-4"
        >
          La cirugía queda en ese ingreso. No se crea otro.
        </Aviso>
      ) : null,
    resultado: e.internado ? <BloqueResultado r={resultado} /> : null,
    sale: e.internado ? (
      <PreguntasSale
        valor={e}
        marca={intento ? faltaSale(e) : null}
        alCambiar={(v) => cambiar((x) => ({ ...x, ...v }))}
      />
    ) : null,
    destino:
      e.pideDestino && c.externa ? (
        <PreguntaDestino
          valor={e}
          externa={c.externa}
          marca={marca}
          alCambiar={(v) => cambiar((x) => ({ ...x, ...v }))}
        />
      ) : null,
  };

  return (
    <div className="cz" data-cierre={c.cirugia_id}>
      <header className="cz-top">
        <b>
          <PalabrasEnteras texto={c.paciente} />
        </b>
        <small>
          {[
            c.origen === "urgencia" ? "Urgencia" : c.sala,
            c.inicio ? hora(Date.parse(c.inicio), c.zona) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </header>

      {!c.cerrable ? (
        <Aviso tono="info" titulo="Todavía no es su día" className="mt-3">
          Se cierra el día de la cirugía. Si no se va a realizar, regístralo aquí.
        </Aviso>
      ) : null}

      {c.cerrable ? (
        <button
          type="button"
          className="cz-plan-ok"
          aria-pressed={salioComoSePlaneo(e)}
          onClick={() => {
            cambiar(conLoPlaneado);
            setIntento(false);
            setCorto(true);
          }}
          data-como-se-planeo=""
        >
          <span>
            Salió como se planeó
            <small>La cirugía planeada, sin complicaciones</small>
          </span>
          {salioComoSePlaneo(e) ? <Icono nombre="cheque" tamano={20} grosor={2.6} /> : null}
        </button>
      ) : null}

      <Pregunta
        titulo="¿Se operó?"
        pendiente={e.realizada === null}
        falta={marca("si se operó") ? "Falta decir si se operó." : null}
        id="realizada"
      >
        <SiNo
          etiqueta="¿Se operó?"
          no="No se operó"
          valor={e.realizada}
          siDeshabilitado={!c.cerrable}
          alElegir={(v) => {
            setCorto(false);
            cambiar((x) => ({ ...x, realizada: v }));
          }}
        />
      </Pregunta>

      {!e.realizada ? null : corto && telefono ? (
        <>
          {cirujano ? null : p.cirujano}
          {p.sangrado}
          {p.herida}
          {p.aqui}
          {p.resultado}
          {p.sale}
          {e.pideDestino && !c.externa?.sugerido ? p.destino : null}
          <Precargado
            filas={[
              {
                clave: "planeada",
                k: "Cirugía",
                v: e.planeada ? planeada || "La planeada" : "Fue otra",
                cuerpo: p.planeada,
                abierta: marca("cirugía realizada") || marca("complemento de la cirugía realizada"),
              },
              {
                clave: "complicaciones",
                k: "Complicaciones",
                v: e.complicaciones ? e.complicacionesTexto || "Sí" : "No",
                cuerpo: p.complicaciones,
                abierta: marca("complicaciones"),
              },
              {
                clave: "horas",
                k: "Entró y salió",
                v: `${hora(e.entrada, c.zona)}–${hora(e.salida, c.zona)}`,
                cuerpo: p.horas,
                abierta: marca("horas"),
              },
              ...(cirujano
                ? [{ clave: "cirujano", k: "Operó", v: cirujano, cuerpo: p.cirujano }]
                : []),
              {
                clave: "mayor",
                k: "Tipo de cirugía",
                v: e.mayor ? "Mayor" : "Menor",
                cuerpo: p.mayor,
              },
              {
                clave: "material",
                k: "Material usado",
                v: resumenUsado,
                cuerpo: p.material,
              },
              ...(e.pideDestino && c.externa?.sugerido
                ? [
                    {
                      clave: "destino",
                      k: "A dónde va",
                      v: DESTINOS.find((d) => d.clave === e.destino)?.texto ?? "Por elegir",
                      cuerpo: p.destino,
                      abierta: marca("a dónde va") || marca("hora de la defunción"),
                    },
                  ]
                : []),
            ]}
          />
        </>
      ) : (
        <>
          {p.planeada}
          {p.complicaciones}
          {p.sangrado}
          {p.horas}
          {p.cirujano}
          {p.mayor}
          {p.herida}
          {p.material}
          {p.aqui}
          {p.resultado}
          {p.sale}
          {p.destino}
        </>
      )}

      {e.realizada === false ? (
        <>
          <Pregunta
            titulo="¿Qué pasó?"
            pendiente={!e.tipo}
            falta={
              marca("suspendida o cancelada") ? "Falta decir si se suspendió o se canceló." : null
            }
            id="tipo"
          >
            <div className="cz-yn" role="group" aria-label="¿Qué pasó?">
              {(
                [
                  ["suspendida", "Se suspendió", "se reprograma"],
                  ["cancelada", "Se canceló", "ya no se opera"],
                ] as const
              ).map(([v, t, s]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={e.tipo === v}
                  onClick={() => cambiar((x) => ({ ...x, tipo: v, grupo: null, causa: null }))}
                >
                  {t}
                  <small>{s}</small>
                </button>
              ))}
            </div>
          </Pregunta>

          {e.tipo === "suspendida" ? (
            <>
              <Pregunta
                titulo="Causa"
                nota={e.grupo ? undefined : "primero el grupo"}
                pendiente={!e.grupo}
                falta={marca("la causa") && !e.grupo ? "Falta la causa." : null}
                id="grupo"
              >
                <div className="cz-gr" role="group" aria-label="Grupo de la causa">
                  {GRUPOS_SUSPENSION.map((g) => (
                    <button
                      key={g.clave}
                      type="button"
                      className="cz-op"
                      aria-pressed={e.grupo === g.clave}
                      onClick={() =>
                        cambiar((x) => ({
                          ...x,
                          grupo: g.clave as GrupoCausa,
                          causa: g.causas.length === 1 ? g.causas[0].clave : null,
                        }))
                      }
                    >
                      <Icono nombre={g.icono} tamano={20} />
                      {g.nombre}
                    </button>
                  ))}
                </div>
              </Pregunta>
              {grupo ? (
                <Pregunta
                  titulo={`Motivo · ${grupo.nombre}`}
                  pendiente={!e.causa}
                  falta={marca("la causa") ? "Falta el motivo." : null}
                  id="causa"
                >
                  <div className="cz-ml" role="group" aria-label="Motivo">
                    {grupo.causas.map((m) => (
                      <button
                        key={m.clave}
                        type="button"
                        className="cz-op"
                        aria-pressed={e.causa === m.clave}
                        onClick={() => cambiar((x) => ({ ...x, causa: m.clave }))}
                      >
                        <span className="cz-ck" aria-hidden="true" />
                        {m.texto}
                      </button>
                    ))}
                  </div>
                </Pregunta>
              ) : null}
            </>
          ) : null}

          {e.tipo === "cancelada" ? (
            <Pregunta
              titulo="Motivo"
              pendiente={!e.causa}
              falta={marca("la causa") ? "Falta el motivo." : null}
              id="causa"
            >
              <div className="cz-ml" role="group" aria-label="Motivo">
                {CAUSAS_CANCELACION.map((m) => (
                  <button
                    key={m.clave}
                    type="button"
                    className="cz-op"
                    aria-pressed={e.causa === m.clave}
                    onClick={() => cambiar((x) => ({ ...x, causa: m.clave }))}
                  >
                    <span className="cz-ck" aria-hidden="true" />
                    {m.texto}
                  </button>
                ))}
              </div>
            </Pregunta>
          ) : null}

          {e.tipo ? (
            <Pregunta titulo="Nota" nota="opcional">
              {e.tipo === "suspendida" && c.origen === "externa" && !c.internado ? (
                <div className="cz-ml mb-2" role="group" aria-label="Estudios que faltan">
                  {PUNTOS_PROTOCOLO.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className="cz-op"
                      aria-pressed={e.faltan.includes(k)}
                      data-falta-estudio={k}
                      onClick={() =>
                        cambiar((x) => ({
                          ...x,
                          faltan: x.faltan.includes(k)
                            ? x.faltan.filter((y) => y !== k)
                            : [...x.faltan, k],
                        }))
                      }
                    >
                      <span className="cz-ck" data-varios="" aria-hidden="true" />
                      {NOMBRE_PUNTO[k]}
                    </button>
                  ))}
                </div>
              ) : null}
              <textarea
                className="cz-ta"
                value={e.nota}
                maxLength={300}
                placeholder={
                  e.tipo === "suspendida" ? "Lo que falta para reprogramarla" : "Lo que pasó"
                }
                aria-label="Nota"
                onChange={(ev) => cambiar((x) => ({ ...x, nota: ev.target.value }))}
              />
            </Pregunta>
          ) : null}
        </>
      ) : null}

      <footer className="cz-g">
        {error ? (
          <p className="cz-qf mb-2" role="alert">
            <Icono nombre="error" tamano={15} />
            {error}
          </p>
        ) : null}
        <Boton
          variante="relleno"
          tamano="grande"
          ancho="completo"
          disabled={e.realizada === null || guardando}
          className={falta ? "cz-guardar cz-falta" : "cz-guardar"}
          cargando={guardando}
          onClick={() => void guardar()}
        >
          <span className="max-md:hidden">Guardar</span>
          <span className="md:hidden">
            {falta ? <span className="sr-only">Guardar. </span> : null}
            {falta || "Guardar"}
          </span>
        </Boton>
        <small className={falta && !resultado.subiendo ? "cz-en-grande" : undefined}>
          {resultado.subiendo
            ? `Guardando las fotos del resultado… ${Math.round(resultado.progreso * 100)}%`
            : lista.length && e.realizada !== null
              ? textoFalta(e)
              : e.realizada && faltaUsado.length
                ? `Se puede guardar: quedará «Falta material usado»: ${faltaUsado.join(", ")}`
                : nombre
                  ? `Queda a nombre de ${nombre}`
                  : "Queda a tu nombre"}
        </small>
      </footer>
    </div>
  );
}

function Terminado({
  c,
  fin,
  via,
  nombre,
  resultado,
  alReintentar,
  guardarMaterial,
  alGuardarMaterial,
}: {
  guardarMaterial: () => Promise<string | null>;
  alGuardarMaterial: () => void;
  c: CierreBd;
  fin: Fin;
  via: "qr" | "mano";
  nombre: string | null;
  resultado: ResultadoPosquirurgicoEstado;
  alReintentar: (d: DesenlaceResultado) => void;
}) {
  const ok = fin.tipo === "cerrada";
  // 1129: con las fotos o «No aplica», la radiografía de control ya no queda pedida.
  const rxCerrada = ok && (fin.resultado?.tipo === "fotos" || fin.resultado?.tipo === "no_aplica");
  const renglones: {
    icono: "cheque" | "candado" | "error";
    texto: string;
    detalle?: string;
  }[] = ok
    ? [
        {
          icono: "cheque",
          texto: fin.r.hbControl
            ? rxCerrada
              ? "Se pidió Hb de control"
              : "Se pidió radiografía de control y Hb de control"
            : fin.r.rxControl && !rxCerrada
              ? "Se pidió radiografía de control"
              : "Cirugía registrada",
          detalle: fin.r.hbControl
            ? `Sangrado de ${fin.sangrado} ml: más de 100 ml`
            : c.origen === "piso"
              ? `Hb de control: no, sangrado de ${fin.sangrado} ml`
              : undefined,
        },
        ...(fin.r.sale
          ? [
              {
                icono: "cheque" as const,
                texto: `Sale: ${SALIDAS_OPERADO.find((o) => o.clave === fin.r.sale)?.texto ?? fin.r.sale}`,
                detalle: fin.r.saleMotivo ?? "Queda registrado en Piso",
              },
            ]
          : []),
        ...(fin.resultado ? [renglonResultado(fin.resultado)] : []),
        ...(fin.r.tardio
          ? [{ icono: "cheque" as const, texto: "Queda marcada como captura tardía" }]
          : []),
      ]
    : [
        {
          icono: "cheque",
          texto:
            fin.tipo === "suspendida"
              ? "Regresa a Suspendidas con su causa"
              : "Sale de la programación",
          detalle: fin.causa,
        },
        ...(c.origen === "piso"
          ? [
              {
                icono: "cheque" as const,
                // La cancelación es definitiva (el jefe, 11-dic): no regresa a ninguna cola.
                texto: !regresaACola(fin.tipo)
                  ? "En Piso sigue en evolución, sin cirugía pendiente"
                  : fin.inherente
                    ? "En Piso queda detenido hasta completar lo que falte"
                    : "En Piso vuelve a listo para programar",
                detalle: !regresaACola(fin.tipo)
                  ? "Si después se decide operar, Piso reabre su protocolo"
                  : fin.inherente
                    ? "Causa del paciente"
                    : undefined,
              },
            ]
          : []),
      ];
  renglones.push({ icono: "candado", texto: "El QR de su hoja ya no sirve" });
  return (
    <div className="cz" data-cierre-terminado={fin.tipo}>
      <div className="cz-fin">
        <span
          className="cz-okc"
          data-tono={ok ? undefined : fin.tipo === "suspendida" ? "naranja" : "gris"}
          aria-hidden="true"
        >
          <Icono
            nombre={ok ? "cheque" : fin.tipo === "suspendida" ? "pausa" : "cruz"}
            tamano={30}
          />
        </span>
        <h2>{ok ? "Cirugía cerrada" : fin.tipo === "suspendida" ? "Suspendida" : "Cancelada"}</h2>
        <p>
          {c.paciente}
          {nombre ? ` · a nombre de ${nombre}` : ""}
        </p>
      </div>
      {ok ? (
        <div className="cz-grp mt-3" data-cirugia-registrada="">
          <FilasCirugia
            planeada={conCodigo(c.procedimiento_cie9, c.procedimiento)}
            realizada={fin.realizada}
          />
        </div>
      ) : null}
      <div className="cz-grp mt-3">
        {renglones.map((r, i) => (
          <div className="cz-set" key={i}>
            <span
              className="cz-mi"
              data-tono={r.icono === "candado" ? "gris" : r.icono === "error" ? "rojo" : undefined}
            >
              <Icono nombre={r.icono} tamano={16} />
            </span>
            <span className="cz-k">
              {r.texto}
              {r.detalle ? <small>{r.detalle}</small> : null}
            </span>
          </div>
        ))}
      </div>
      {ok ? <SuspendidaOperada cirugiaId={c.cirugia_id} suspendida={fin.r.suspendida} /> : null}
      {ok && fin.resultado ? (
        <ReintentarResultado
          r={resultado}
          desenlace={fin.resultado}
          alTerminar={alReintentar}
          cirugiaId={c.cirugia_id}
        />
      ) : null}
      {ok ? (
        <div className="mt-3">
          <MaterialTrasCerrar
            cirugiaId={c.cirugia_id}
            pedidoEscrito={c.material[0]?.descripcion}
            error={fin.errorMaterial}
            reintentar={guardarMaterial}
            alSeguir={alGuardarMaterial}
          />
        </div>
      ) : null}
      <div className="mt-5 grid">
        <EnlaceTransicion
          href={RUTA_QUIROFANO}
          transicion="volver"
          className={clasesBoton({ variante: via === "qr" ? "relleno" : "gris", tamano: "grande" })}
        >
          {via === "qr" ? "Listo" : "Volver a Mi servicio"}
        </EnlaceTransicion>
      </div>
    </div>
  );
}
