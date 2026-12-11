"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  Aviso,
  Boton,
  FilaCampo,
  Hoja,
  FilaLista,
  Icono,
  Interruptor,
  Lista,
  clases,
  clasesBoton,
} from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { RUTA_MIS_SOLICITUDES } from "@/lib/navegacion/bloques";
import { BuscadorCie } from "@/componentes/quirofano/BuscadorCie";
import { PildoraIncapacidad } from "@/componentes/quirofano/Piezas";
import { PanelMaterial } from "@/componentes/quirofano/PanelMaterial";
import { faltasPedido, piezasPrendidas, resumenPedido } from "@/lib/dominio/quirofano/material";
import { FUENTES_MATERIAL } from "../fuentes-material";
import "@/componentes/quirofano/quirofano.css";
import { validarAgregado } from "@/lib/dominio/agregado";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import { NOMBRE_INCAPACIDAD, type TipoIncapacidad } from "@/lib/dominio/quirofano/incapacidad";
import { TIPOS_SANGRE, tipoVisible, type TipoSangre } from "@/lib/dominio/quirofano/sangre";
import {
  ARCHIVOS_POR_PUNTO,
  MENSAJE_ARCHIVOS,
  NOMBRE_MAX,
  cargaSolicitud,
  diasIncapacidadFormulario,
  faltaDelPunto,
  faltasSolicitud,
  formularioVacio,
  type FormularioExterna,
  type Ruta,
} from "@/lib/dominio/quirofano/solicitud-externa";
import {
  NOMBRE_PUNTO,
  PUNTOS_PROTOCOLO,
  venceEl,
  type PuntoProtocolo,
  type VigenciasMeses,
} from "@/lib/dominio/quirofano/vigencias";
import {
  buscarDiagnosticoExterna,
  buscarOperacionExterna,
  enviarSolicitudExterna,
} from "@/lib/servidor/quirofano/solicitud-externa";
import { esArchivoAdmitido, subirArchivoDePunto, type ArchivoElegido } from "./archivos";
import { Eleccion } from "./Eleccion";

type Archivos = Record<PuntoProtocolo, ArchivoElegido[]>;
const SIN_ARCHIVOS = (): Archivos => ({ laboratorios: [], vpo: [], vpa: [] });

const PUNTO_MESES: Record<PuntoProtocolo, string> = {
  laboratorios: "laboratorios",
  vpo: "valoración preoperatoria",
  vpa: "valoración preanestésica",
};

interface Enviada {
  paciente: string;
  /** Archivos que no se pudieron subir (se suben después en «Mis solicitudes»). */
  sinSubir: string[];
}

/**
 * Formulario de la solicitud de consulta externa, en lista de ajustes (maqueta
 * `quirofano-servicio.html`, «Solicitud de consulta externa»). Pocos toques: la edad se propone
 * con el agregado, el texto del diagnóstico y la operación se precarga con el catálogo, y lo que
 * falta o venció se dice en llano al tocar «Enviar». La base vuelve a revisar todo.
 */
export function FormularioSolicitud({
  hoy,
  vigencias,
  puedeEnviar,
}: {
  hoy: string;
  vigencias: VigenciasMeses;
  /** Los residentes la ven, pero no la envían. */
  puedeEnviar: boolean;
}) {
  const [f, setF] = useState<FormularioExterna>(formularioVacio);
  const [archivos, setArchivos] = useState<Archivos>(SIN_ARCHIVOS);
  const [intentado, setIntentado] = useState(false);
  const [enviando, setEnviando] = useState<null | "enviando" | "subiendo">(null);
  const [errorServidor, setErrorServidor] = useState<{ error: string; faltas?: string[] } | null>(
    null,
  );
  const [enviada, setEnviada] = useState<Enviada | null>(null);
  const [avisoArchivo, setAvisoArchivo] = useState<string | null>(null);
  /** El panel del pedido de material (Q5A), en una hoja. */
  const [materialAbierto, setMaterialAbierto] = useState(false);
  const [materialIntentado, setMaterialIntentado] = useState(false);
  const clave = useRef<string>("");
  const refFaltas = useRef<HTMLDivElement>(null);

  const faltas = useMemo(() => faltasSolicitud(f, hoy, vigencias), [f, hoy, vigencias]);
  const anio = Number(hoy.slice(0, 4));

  function cambiar(cambio: (x: FormularioExterna) => FormularioExterna) {
    setF((x) => cambio(x));
    setErrorServidor(null);
  }

  function nueva() {
    setF(formularioVacio());
    setArchivos(SIN_ARCHIVOS());
    setIntentado(false);
    setErrorServidor(null);
    setEnviada(null);
    clave.current = "";
    window.scrollTo({ top: 0 });
  }

  async function enviar() {
    if (!puedeEnviar || enviando) return;
    setIntentado(true);
    if (faltas.length) {
      requestAnimationFrame(() =>
        refFaltas.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      return;
    }
    if (!clave.current) clave.current = crypto.randomUUID();
    setEnviando("enviando");
    const r = await enviarSolicitudExterna(cargaSolicitud(f), clave.current);
    if (!r.ok) {
      setEnviando(null);
      setErrorServidor({ error: r.error, faltas: r.faltas });
      requestAnimationFrame(() =>
        refFaltas.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      return;
    }
    setEnviando("subiendo");
    const sinSubir: string[] = [];
    for (const k of PUNTOS_PROTOCOLO)
      for (const a of archivos[k]) {
        const e = await subirArchivoDePunto(r.valor.solicitudId, k, a.archivo);
        if (e) sinSubir.push(`${a.nombre} (${PUNTO_MESES[k]}): ${e}`);
      }
    setEnviando(null);
    setEnviada({ paciente: f.nombre.replace(/\s+/g, " ").trim(), sinSubir });
    window.scrollTo({ top: 0 });
  }

  if (enviada) {
    return (
      <div className="flex flex-col gap-5 pb-10" data-solicitud-enviada="">
        <Aviso
          tono="exito"
          titulo={`${enviada.paciente} ya está en la cola de consulta externa`}
          anunciar="cortes"
        >
          La jefatura le da fecha. Su estado lo ves en «Mis solicitudes»: en cola, programada con
          fecha o suspendida.
        </Aviso>
        {enviada.sinSubir.length ? (
          <Aviso tono="atencion" titulo="Algunos archivos no se subieron">
            <ul className="list-disc pl-5">
              {enviada.sinSubir.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            Puedes subirlos desde «Mis solicitudes».
          </Aviso>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Boton variante="primario" onClick={nueva} icono="mas">
            Mandar otra
          </Boton>
          <EnlaceTransicion
            href={RUTA_MIS_SOLICITUDES}
            className={clasesBoton({ variante: "gris" }) + " px-5"}
            data-ver-mis=""
          >
            Ver mis solicitudes
          </EnlaceTransicion>
        </div>
      </div>
    );
  }

  const marca = (malo: boolean) => intentado && malo;
  const agregadoValido = validarAgregado(f.agregado, anio).valido;
  const diasInc = diasIncapacidadFormulario(f, hoy);

  return (
    <div className="qx flex flex-col gap-7 pb-32" data-formulario-externa="">
      {!puedeEnviar ? (
        <Aviso tono="info" titulo="Los residentes no mandan solicitudes">
          La ves como la llenan los médicos de base; no se puede enviar.
        </Aviso>
      ) : null}

      <Lista titulo="Paciente">
        <FilaCampo
          etiqueta="NSS"
          inputMode="numeric"
          autoComplete="off"
          maxLength={11}
          placeholder="10 dígitos"
          value={f.nss}
          aria-invalid={marca(faltas.some((x) => x.startsWith("El NSS"))) || undefined}
          onChange={(e) => {
            const nss = e.target.value.replace(/[^\d]/g, "");
            cambiar((x) => ({ ...x, nss }));
          }}
          data-campo="nss"
        />
        <FilaCampo
          etiqueta="Agregado"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={8}
          placeholder="1M1985OR"
          value={f.agregado}
          aria-invalid={marca(!agregadoValido) || undefined}
          onChange={(e) => {
            const agregado = e.target.value.replace(/[\s-]/g, "").toUpperCase();
            cambiar((x) => {
              const v = validarAgregado(agregado, anio);
              // La edad se propone con el año del agregado si aún no se escribió.
              const edad = !x.edad && v.valido ? String(anio - v.anioNacimiento) : x.edad;
              return { ...x, agregado, edad };
            });
          }}
          data-campo="agregado"
        />
        <FilaCampo
          etiqueta="Nombre"
          autoComplete="off"
          maxLength={NOMBRE_MAX}
          placeholder="Nombre y apellidos"
          value={f.nombre}
          aria-invalid={marca(f.nombre.trim().length < 3) || undefined}
          onChange={(e) => cambiar((x) => ({ ...x, nombre: e.target.value }))}
          data-campo="nombre"
        />
        <FilaCampo
          etiqueta="Edad"
          inputMode="numeric"
          maxLength={3}
          placeholder="Años"
          sufijo={f.edad ? "años" : undefined}
          value={f.edad}
          aria-invalid={marca(!/^\d{1,3}$/.test(f.edad)) || undefined}
          onChange={(e) => {
            const edad = e.target.value.replace(/[^\d]/g, "");
            cambiar((x) => ({ ...x, edad }));
          }}
          data-campo="edad"
        />
      </Lista>

      <section className="flex flex-col gap-1.5" aria-label="Cirugía">
        <h3 className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
          Cirugía
        </h3>
        <div className="esquina-continua flex flex-col gap-5 rounded-grupo bg-superficie p-4">
          <BuscadorCie
            catalogo="cie10"
            buscar={buscarDiagnosticoExterna}
            codigo={f.diagnostico.codigo}
            texto={f.diagnostico.texto}
            maxTexto={500}
            error={marca(!f.diagnostico.codigo) ? "Búscalo y elígelo del catálogo." : undefined}
            alCambiar={(v) => cambiar((x) => ({ ...x, diagnostico: v }))}
          />
          <BuscadorCie
            catalogo="cie9"
            buscar={buscarOperacionExterna}
            codigo={f.operacion.codigo}
            texto={f.operacion.texto}
            error={marca(!f.operacion.codigo) ? "Búscala y elígela del catálogo." : undefined}
            alCambiar={(v) => cambiar((x) => ({ ...x, operacion: v }))}
          />
        </div>
      </section>

      <Lista titulo="Sangre">
        <FilaLista
          titulo="Requiere sangre"
          accesorio={
            <Interruptor
              etiquetaAccesible="Requiere sangre"
              checked={f.sangre.requiere}
              onChange={(e) => {
                const requiere = e.target.checked;
                cambiar((x) => ({ ...x, sangre: { ...x.sangre, requiere } }));
              }}
              data-campo="sangre"
            />
          }
        />
        {f.sangre.requiere ? (
          <li className="flex flex-col gap-3 px-4 py-3">
            <span className="text-pie text-texto-secundario">Paquetes globulares</span>
            <Rapidos
              etiqueta="Paquetes de sangre"
              opciones={[1, 2, 3, 4].map((n) => ({ valor: String(n), etiqueta: String(n) }))}
              valor={f.sangre.paquetes ? String(f.sangre.paquetes) : null}
              alElegir={(v) =>
                cambiar((x) => ({ ...x, sangre: { ...x.sangre, paquetes: Number(v) } }))
              }
            />
            <span className="text-pie text-texto-secundario">Grupo y Rh</span>
            <Rapidos
              etiqueta="Tipo de sangre"
              opciones={[
                ...TIPOS_SANGRE.map((t) => ({ valor: t, etiqueta: tipoVisible(t) })),
                { valor: "sin_tipificar", etiqueta: "Sin tipificar" },
              ]}
              valor={f.sangre.tipo}
              alElegir={(v) =>
                cambiar((x) => ({ ...x, sangre: { ...x.sangre, tipo: v as TipoSangre } }))
              }
              invalida={marca(!f.sangre.tipo)}
            />
          </li>
        ) : null}
      </Lista>

      <Lista
        titulo="Material de osteosíntesis"
        pie="Se pide aquí, para que al programar ya esté listo. Elige el sistema; el proveedor sale solo. Queda «Solicitado»."
      >
        <FilaLista
          titulo="¿Requiere material?"
          accesorio={
            <Eleccion
              etiqueta="¿Requiere material de osteosíntesis?"
              opciones={[
                { valor: "no", etiqueta: "No" },
                { valor: "si", etiqueta: "Sí" },
              ]}
              valor={f.material.requiere === null ? null : f.material.requiere ? "si" : "no"}
              invalida={marca(f.material.requiere === null)}
              alCambiar={(v) => {
                cambiar((x) => ({ ...x, material: { ...x.material, requiere: v === "si" } }));
                // Un toque menos: al decir «Sí» sin pedido, el panel se abre solo.
                if (v === "si" && !f.material.pedido.opciones.length) setMaterialAbierto(true);
              }}
            />
          }
        />
        {f.material.requiere ? (
          <FilaLista
            titulo={resumenPedido(f.material.pedido) || "Elegir el sistema"}
            detalle={
              marca(faltasPedido(f.material.pedido).length > 0) ? (
                <span className="text-rojo-texto">{faltasPedido(f.material.pedido)[0]}</span>
              ) : f.material.pedido.opciones.length ? (
                f.material.pedido.opciones
                  .map(
                    (o, i) =>
                      `${i + 1}ª: ${piezasPrendidas(o)} ${piezasPrendidas(o) === 1 ? "pieza" : "piezas"}`,
                  )
                  .join(" · ")
              ) : (
                "Sistemas sugeridos por la operación"
              )
            }
            icono="lista"
            chevron
            onClick={() => setMaterialAbierto(true)}
            etiqueta="Material de osteosíntesis: elegir o cambiar"
          />
        ) : null}
      </Lista>
      <Hoja
        abierto={materialAbierto}
        alCerrar={() => setMaterialAbierto(false)}
        titulo="Material de osteosíntesis"
        descripcion={f.nombre.trim() || undefined}
        tamano="grande"
        cerrarConGesto={false}
        accionDerecha={
          <button
            type="button"
            className="min-h-toque px-1 text-cuerpo font-semibold text-acento"
            data-listo-material=""
            onClick={() => {
              setMaterialIntentado(true);
              if (!faltasPedido(f.material.pedido).length) setMaterialAbierto(false);
            }}
          >
            Listo
          </button>
        }
      >
        <PanelMaterial
          valor={f.material.pedido}
          alCambiar={(pedido) => cambiar((x) => ({ ...x, material: { ...x.material, pedido } }))}
          fuentes={FUENTES_MATERIAL}
          cie9={f.operacion.codigo?.codigo ?? null}
          intentado={materialIntentado}
        />
      </Hoja>

      <Lista
        titulo="Incapacidad"
        pie="«Prolongada» la calcula la app: más de 100 días desde el inicio, sea riesgo de trabajo o enfermedad general. Tú solo eliges el tipo y la fecha."
      >
        <FilaLista
          titulo="¿Está incapacitado?"
          accesorio={
            <Eleccion
              etiqueta="¿Está incapacitado?"
              opciones={[
                { valor: "no", etiqueta: "No" },
                { valor: "si", etiqueta: "Sí" },
              ]}
              valor={f.incapacidad.tiene === null ? null : f.incapacidad.tiene ? "si" : "no"}
              invalida={marca(f.incapacidad.tiene === null)}
              alCambiar={(v) =>
                cambiar((x) => ({ ...x, incapacidad: { ...x.incapacidad, tiene: v === "si" } }))
              }
            />
          }
        />
        {f.incapacidad.tiene ? (
          <>
            <FilaLista
              titulo="Tipo"
              accesorio={
                <Eleccion<TipoIncapacidad>
                  etiqueta="Tipo de incapacidad"
                  opciones={[
                    { valor: "RT", etiqueta: "Riesgo de trabajo" },
                    { valor: "EG", etiqueta: "Enfermedad general" },
                  ]}
                  valor={f.incapacidad.tipo}
                  invalida={marca(!f.incapacidad.tipo)}
                  alCambiar={(tipo) =>
                    cambiar((x) => ({ ...x, incapacidad: { ...x.incapacidad, tipo } }))
                  }
                />
              }
            />
            <FilaFecha
              titulo="Fecha de inicio"
              detalle={
                diasInc !== null ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    {f.incapacidad.tipo ? (
                      <PildoraIncapacidad
                        incapacidad={{ tipo: f.incapacidad.tipo, inicio: f.incapacidad.inicio }}
                        hoy={hoy}
                      />
                    ) : null}
                    Lleva {diasInc} día{diasInc === 1 ? "" : "s"}
                    {diasInc > 100
                      ? " · prolongada: la píldora sale en rojo"
                      : f.incapacidad.tipo
                        ? ` · ${NOMBRE_INCAPACIDAD[f.incapacidad.tipo].toLowerCase()}`
                        : ""}
                  </span>
                ) : f.incapacidad.inicio > hoy ? (
                  <span className="text-rojo-texto">La fecha no puede ser después de hoy</span>
                ) : undefined
              }
              valor={f.incapacidad.inicio}
              max={hoy}
              invalida={marca(!f.incapacidad.inicio || f.incapacidad.inicio > hoy)}
              alCambiar={(inicio) =>
                cambiar((x) => ({ ...x, incapacidad: { ...x.incapacidad, inicio } }))
              }
              campo="inicio-incapacidad"
            />
          </>
        ) : null}
      </Lista>

      <Lista titulo="Prioridad y ruta">
        <FilaLista
          titulo="Prioridad"
          accesorio={
            <Eleccion
              etiqueta="Prioridad"
              opciones={[
                { valor: "si", etiqueta: "Prioritario" },
                { valor: "no", etiqueta: "Puede esperar" },
              ]}
              valor={f.prioritaria === null ? null : f.prioritaria ? "si" : "no"}
              invalida={marca(f.prioritaria === null)}
              alCambiar={(v) => cambiar((x) => ({ ...x, prioritaria: v === "si" }))}
            />
          }
        />
        <FilaLista
          titulo="Ruta"
          accesorio={
            <Eleccion<Ruta>
              etiqueta="Ruta"
              opciones={[
                { valor: "ambulatoria", etiqueta: "Ambulatoria" },
                { valor: "con_ingreso", etiqueta: "Con ingreso" },
              ]}
              valor={f.ruta}
              invalida={marca(!f.ruta)}
              alCambiar={(ruta) => cambiar((x) => ({ ...x, ruta }))}
            />
          }
        />
      </Lista>

      <section className="flex flex-col gap-1.5" aria-label="Protocolo">
        <h3 className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
          Protocolo · palomea lo que ya tiene y pon la fecha de cada punto
        </h3>
        <ul className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0">
          {PUNTOS_PROTOCOLO.map((k) => (
            <PuntoDelProtocolo
              key={k}
              punto={k}
              valor={f.protocolo[k]}
              hoy={hoy}
              meses={vigencias[k]}
              invalido={marca(!f.protocolo[k].ok || !f.protocolo[k].fecha)}
              archivos={archivos[k]}
              alCambiar={(v) => cambiar((x) => ({ ...x, protocolo: { ...x.protocolo, [k]: v } }))}
              alAgregarArchivos={(fs) => {
                const admitidos = fs.filter(esArchivoAdmitido);
                if (admitidos.length < fs.length) setAvisoArchivo("Sube un PDF o una imagen.");
                else setAvisoArchivo(null);
                setArchivos((a) => ({
                  ...a,
                  [k]: [
                    ...a[k],
                    ...admitidos.map((archivo) => ({ nombre: archivo.name, archivo })),
                  ].slice(0, ARCHIVOS_POR_PUNTO),
                }));
              }}
              alQuitarArchivo={(i) =>
                setArchivos((a) => ({ ...a, [k]: a[k].filter((_, j) => j !== i) }))
              }
            />
          ))}
        </ul>
        <div
          className="mt-1 flex items-start gap-2 rounded-grupo bg-acento-suave px-4 py-3 text-pie text-texto"
          data-mensaje-archivos=""
        >
          <Icono nombre="info" tamano={17} className="mt-px shrink-0 text-acento" />
          <span>{MENSAJE_ARCHIVOS}</span>
        </div>
        {avisoArchivo ? <p className="px-4 text-pie text-rojo-texto">{avisoArchivo}</p> : null}
        <p className="px-4 pt-1 text-pie text-texto-secundario">
          Al enviar queda registrado que tú lo declaraste completo. Vigencias: valoración
          preoperatoria {vigencias.vpo} meses, preanestésica {vigencias.vpa} meses y laboratorios{" "}
          {vigencias.laboratorios} meses (las configura la jefatura).
        </p>
      </section>

      <div ref={refFaltas}>
        {errorServidor ? (
          <Aviso tono="error" titulo={errorServidor.error} anunciar="urgente">
            {errorServidor.faltas?.length ? (
              <ul className="list-disc pl-5">
                {errorServidor.faltas.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            ) : null}
          </Aviso>
        ) : intentado && faltas.length ? (
          <Aviso tono="error" titulo="Todavía no se puede enviar. Falta:" anunciar="urgente">
            <ul className="list-disc pl-5" data-faltas="">
              {faltas.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </Aviso>
        ) : null}
      </div>

      <div className="vidrio fixed inset-x-2.5 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-20 flex items-center gap-3 rounded-[1.25rem] px-4 py-2.5 md:bottom-4 md:left-[16.25rem] lg:right-6">
        <span className="min-w-0 flex-1 text-pie text-texto-secundario" aria-live="polite">
          {faltas.length ? (
            <>
              Falta{faltas.length === 1 ? "" : "n"} <b className="text-texto">{faltas.length}</b>{" "}
              cosa{faltas.length === 1 ? "" : "s"} para enviar
            </>
          ) : (
            <>
              <b className="text-texto">Todo completo y vigente.</b> Listo para enviar
            </>
          )}
        </span>
        <Boton
          variante="primario"
          onClick={enviar}
          disabled={!puedeEnviar}
          cargando={enviando !== null}
          textoCargando={enviando === "subiendo" ? "Subiendo archivos…" : "Enviando…"}
          data-enviar=""
        >
          Enviar a la cola
        </Boton>
      </div>
    </div>
  );
}

/** Botones rápidos de un toque (paquetes, grupo y Rh). */
function Rapidos({
  etiqueta,
  opciones,
  valor,
  alElegir,
  invalida = false,
}: {
  etiqueta: string;
  opciones: { valor: string; etiqueta: string }[];
  valor: string | null;
  alElegir: (v: string) => void;
  invalida?: boolean;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap gap-2">
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => alElegir(o.valor)}
          className={clases(
            "min-h-[36px] min-w-[44px] rounded-full px-3.5 text-subencabezado font-semibold transition-colors duration-(--duracion-rapida) active:scale-[0.97]",
            valor === o.valor
              ? "bg-acento-solido text-sobre-acento"
              : "bg-relleno text-texto [@media(hover:hover)]:hover:bg-relleno-fuerte",
            invalida && valor === null && "outline-2 outline-rojo-texto/60",
          )}
        >
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}

/** Fila de lista con una fecha a la derecha. */
function FilaFecha({
  titulo,
  detalle,
  valor,
  max,
  invalida,
  alCambiar,
  campo,
}: {
  titulo: string;
  detalle?: ReactNode;
  valor: string;
  max: string;
  invalida: boolean;
  alCambiar: (v: string) => void;
  campo: string;
}) {
  return (
    <li className="relative flex min-h-fila items-center gap-3 px-4 py-2 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-(--grosor-linea) after:bg-separador after:content-[''] last:after:hidden">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-cuerpo text-texto">{titulo}</span>
        {detalle ? <span className="text-pie text-texto-secundario">{detalle}</span> : null}
      </span>
      <input
        type="date"
        value={valor}
        max={max}
        min="2000-01-01"
        aria-label={titulo}
        aria-invalid={invalida || undefined}
        onChange={(e) => alCambiar(e.target.value)}
        data-campo={campo}
        className="min-h-[36px] shrink-0 rounded-md bg-relleno px-2.5 text-subencabezado text-texto tabular-nums aria-invalid:ring-2 aria-invalid:ring-rojo"
      />
    </li>
  );
}

function PuntoDelProtocolo({
  punto,
  valor,
  hoy,
  meses,
  invalido,
  archivos,
  alCambiar,
  alAgregarArchivos,
  alQuitarArchivo,
}: {
  punto: PuntoProtocolo;
  valor: { ok: boolean; fecha: string };
  hoy: string;
  meses: number;
  invalido: boolean;
  archivos: ArchivoElegido[];
  alCambiar: (v: { ok: boolean; fecha: string }) => void;
  alAgregarArchivos: (fs: File[]) => void;
  alQuitarArchivo: (i: number) => void;
}) {
  const nombre = NOMBRE_PUNTO[punto];
  const problema = valor.fecha
    ? faltaDelPunto(punto, { ok: true, fecha: valor.fecha }, hoy, {
        vpo: meses,
        vpa: meses,
        laboratorios: meses,
      })
    : null;
  const estado = !valor.fecha ? (
    <>Vigencia: {meses} meses desde su fecha</>
  ) : problema ? (
    <span className="text-rojo-texto">{problema.replace(`${nombre}: `, "")}</span>
  ) : (
    <span className="text-verde-texto">
      Del {fechaDiaMes(valor.fecha)} · vigente hasta el {fechaDiaMes(venceEl(valor.fecha, meses))}
    </span>
  );
  return (
    <li
      className="relative flex flex-col gap-2 px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-(--grosor-linea) after:bg-separador after:content-[''] last:after:hidden"
      data-punto={punto}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={valor.ok}
          aria-label={`${nombre}: ya lo tiene${punto === "laboratorios" ? "" : " (apto)"}`}
          onClick={() => alCambiar({ ...valor, ok: !valor.ok })}
          className={clases(
            "relative flex size-[26px] shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-(--duracion-rapida) active:scale-95",
            "after:absolute after:-inset-[9px] after:content-['']",
            valor.ok
              ? "border-transparent bg-acento-solido text-sobre-acento"
              : invalido
                ? "border-rojo-texto"
                : "border-texto-cuaternario",
          )}
          data-palomita={punto}
        >
          {valor.ok ? <Icono nombre="cheque" tamano={16} grosor={3} /> : null}
        </button>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-cuerpo text-texto">
            {nombre}
            {punto === "laboratorios" ? "" : " (apto)"}
          </span>
          <span className="text-pie text-texto-secundario">{estado}</span>
        </span>
        <input
          type="date"
          value={valor.fecha}
          max={hoy}
          min="2000-01-01"
          aria-label={`Fecha de ${nombre.toLowerCase()}`}
          aria-invalid={(invalido && !valor.fecha) || Boolean(problema) || undefined}
          onChange={(e) => alCambiar({ ...valor, fecha: e.target.value })}
          data-fecha={punto}
          className="min-h-[36px] shrink-0 rounded-md bg-relleno px-2.5 text-subencabezado text-texto tabular-nums aria-invalid:ring-2 aria-invalid:ring-rojo"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-[38px]">
        {archivos.map((a, i) => (
          <span
            key={`${a.nombre}-${i}`}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-relleno py-1 pr-1 pl-2.5 text-pie text-texto"
            data-archivo={punto}
          >
            <Icono nombre="clip" tamano={13} className="shrink-0" />
            <span className="max-w-[14rem] truncate">{a.nombre}</span>
            <button
              type="button"
              aria-label={`Quitar ${a.nombre}`}
              onClick={() => alQuitarArchivo(i)}
              className="relative flex size-6 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-2.5 after:content-[''] [@media(hover:hover)]:hover:bg-relleno-fuerte"
            >
              <Icono nombre="cruz" tamano={13} grosor={2.6} />
            </button>
          </span>
        ))}
        {archivos.length < ARCHIVOS_POR_PUNTO ? (
          <label className="relative inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-pie font-semibold text-acento has-focus-visible:outline-2 has-focus-visible:outline-foco [@media(hover:hover)]:hover:bg-acento-suave">
            <Icono nombre="clip" tamano={14} />
            Subir PDF o captura
            <input
              type="file"
              accept="application/pdf,image/*"
              className="sr-only"
              data-subir={punto}
              onChange={(e) => {
                const fs = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (fs.length) alAgregarArchivos(fs);
              }}
            />
          </label>
        ) : null}
      </div>
    </li>
  );
}
