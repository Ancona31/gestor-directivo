"use client";

import { useEffect, useId, useState, useTransition } from "react";
import {
  Boton,
  Campo,
  clases,
  copiarTexto,
  EnlaceTransicion,
  Esqueleto,
  FilaLista,
  Icono,
  IconoRecuadro,
  Lista,
  Modal,
  RelojFractura,
} from "@/componentes/ui";
import type { CambioRegistro, PacienteDelCenso } from "@/lib/datos/censo";
import {
  ETIQUETA_ESTADO,
  ETIQUETA_LADO,
  ETIQUETA_PENDIENTE,
  ETIQUETA_RESULTADO_VALORACION,
  ETIQUETA_VIA,
  GRUPO_PENDIENTE,
  type AlertaLab,
  type EstudioLab,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import {
  crearPendienteAccion,
  leerRegistroAccion,
  listoParaAltaAccion,
  marcarGraveAccion,
  regresarAEvolucionAccion,
} from "./acciones";
import { usePiso } from "./contexto";
import {
  AlertasEnLinea,
  BotonSiguientePaso,
  CajaCama,
  fechaCorta,
  hora,
  ICONO_GRUPO,
  textoCama,
  textoSexo,
} from "./piezas";

/** Texto que se copia de un paciente: los datos de identificación separados por tabulador. */
export const ENCABEZADO_COPIA = "Nombre\tNSS\tAgregado\tEdad\tGénero\tCama\tDiagnóstico";
export function textoCopia(p: PacienteDelCenso): string {
  return [
    p.paciente.nombre,
    p.paciente.nss_completo ?? p.paciente.nss ?? "",
    p.paciente.agregado ?? "",
    `${p.paciente.edad}`,
    textoSexo(p.paciente.sexo),
    p.cama ?? "En espera",
    textoDiagnostico(p),
  ].join("\t");
}

export function textoDiagnostico(p: PacienteDelCenso): string {
  const base = p.diagnostico.descripcion ?? p.diagnostico.texto ?? "Sin diagnóstico";
  const lado = p.diagnostico.lado ? ` ${ETIQUETA_LADO[p.diagnostico.lado].toLowerCase()}` : "";
  return `${base}${lado}`;
}

/** Línea gris de identidad: "58 años · Hombre · 12 días · En evolución". */
export function lineaIdentidad(p: PacienteDelCenso): string {
  return [
    `${p.paciente.edad} años`,
    textoSexo(p.paciente.sexo, true),
    `${p.dias_estancia} ${p.dias_estancia === 1 ? "día" : "días"}`,
    ETIQUETA_ESTADO[p.estadoEfectivo],
  ]
    .filter(Boolean)
    .join(" · ");
}

const RAPIDOS: TipoPendiente[] = [
  "rx_control",
  "actualizar_labs",
  "curacion",
  "hb_posquirurgica",
  "donadores",
  "transfundir",
];

const LABS: { clave: EstudioLab; nombre: string; unidad: string; fmt: (v: number) => string }[] = [
  { clave: "hb", nombre: "Hb", unidad: "g/dL", fmt: (v) => v.toFixed(1) },
  { clave: "tp", nombre: "TP", unidad: "s", fmt: (v) => v.toFixed(1) },
  {
    clave: "plaquetas",
    nombre: "Plaquetas",
    unidad: "mil",
    fmt: (v) => String(Math.round(v / 1000)),
  },
  { clave: "glucosa", nombre: "Glucosa", unidad: "mg/dL", fmt: (v) => String(Math.round(v)) },
  { clave: "tsh", nombre: "TSH", unidad: "mUI/L", fmt: (v) => v.toFixed(2) },
];

/**
 * Ficha simplificada del paciente (maqueta de salidas, jerarquía del 29-nov): identidad con
 * alergia y anticoagulante en una línea → el siguiente paso como botón principal → pendientes
 * que se resuelven con un toque → lo demás plegado en "Más". La misma en la pantalla empujada
 * (teléfono) y en el inspector (escritorio).
 */
export function Ficha({ p, enInspector = false }: { p: PacienteDelCenso; enInspector?: boolean }) {
  const piso = usePiso();
  const [mas, setMas] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const [modalGrave, setModalGrave] = useState(false);
  const idMas = useId();
  const pendientes = p.pendientes.filter((x) => !piso.oculto(x.id));

  // Al cambiar de paciente (flechas en el inspector), "Más" vuelve a plegarse.
  const [visto, setVisto] = useState(p.estancia_id);
  if (visto !== p.estancia_id) {
    setVisto(p.estancia_id);
    setMas(false);
  }

  function listoParaAlta() {
    const motivo = p.estado_motivo ?? "Manejo médico";
    iniciar(async () => {
      const r = await listoParaAltaAccion(p.estancia_id, p.version);
      if (!piso.revisar(r)) return;
      piso.avisar({
        titulo: "Listo para alta",
        mensaje: p.paciente.nombre,
        icono: "cheque",
        tono: "verde",
        accion: {
          etiqueta: "Deshacer",
          alElegir: () =>
            iniciar(async () => {
              const d = await regresarAEvolucionAccion(p.estancia_id, motivo, r.valor.version);
              if (piso.revisar(d))
                piso.avisar({ titulo: "Sigue en evolución", icono: "deshacer", tono: "acento" });
            }),
        },
      });
    });
  }

  function quitarGrave() {
    const motivo = p.grave_motivo ?? "Grave";
    iniciar(async () => {
      const r = await marcarGraveAccion(p.estancia_id, false);
      if (!piso.revisar(r)) return;
      piso.avisar({
        titulo: "Ya no está grave",
        mensaje: p.paciente.nombre,
        icono: "cheque",
        tono: "verde",
        accion: {
          etiqueta: "Deshacer",
          alElegir: () =>
            iniciar(async () => {
              if (piso.revisar(await marcarGraveAccion(p.estancia_id, true, motivo)))
                piso.avisar({ titulo: "Sigue grave", icono: "deshacer", tono: "acento" });
            }),
        },
      });
    });
  }

  function agregar(tipo: TipoPendiente) {
    iniciar(async () => {
      const r = await crearPendienteAccion(p.estancia_id, tipo);
      if (piso.revisar(r))
        piso.avisar({
          titulo: "Pendiente agregado",
          mensaje: ETIQUETA_PENDIENTE[tipo],
          icono: "mas",
          tono: "acento",
        });
    });
  }

  async function copiar(texto: string, mensaje: string) {
    if (await copiarTexto(texto)) piso.avisar({ titulo: mensaje, icono: "copiar", tono: "verde" });
  }

  const alergiasLinea =
    p.paciente.alergias.length > 0 || p.anticoagulante ? (
      <AlertasEnLinea
        alergias={p.paciente.alergias}
        anticoagulante={p.anticoagulante}
        anticoagulanteDetalle={p.anticoagulante_detalle}
        tamano="normal"
        completas
      />
    ) : (
      <span className="text-pie text-texto-secundario">
        {p.paciente.sin_alergias_conocidas ? "Sin alergias conocidas" : "Alergias sin preguntar"} ·
        sin anticoagulante
      </span>
    );

  return (
    <div className={clases("flex flex-col", enInspector ? "gap-3.5" : "gap-4 pb-4")}>
      {!enInspector ? (
        <div className="flex items-center gap-3 px-1 pt-1">
          <CajaCama cama={p.cama} via={p.via_ingreso} />
          <div className="flex min-w-0 flex-col">
            <h2 className="truncate text-titulo-2 font-bold text-texto select-text">
              {p.paciente.nombre}
            </h2>
            <p className="truncate text-subencabezado text-texto-secundario">{lineaIdentidad(p)}</p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-1 px-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">{alergiasLinea}</div>
        {p.grave ? (
          <p className="flex items-center gap-1.5 text-subencabezado font-semibold text-rojo-texto">
            <Icono nombre="atencion" tamano={15} grosor={2.4} />
            <span className="min-w-0">Grave{p.grave_motivo ? ` · ${p.grave_motivo}` : ""}</span>
          </p>
        ) : null}
      </div>

      <BotonSiguientePaso
        paso={p.siguientePaso}
        estanciaId={p.estancia_id}
        alTocar={p.siguientePaso.accion === "valorar_alta" ? listoParaAlta : undefined}
        ocupado={ocupado}
      />

      <Lista
        titulo={`Pendientes · ${pendientes.length}`}
        accion={
          pendientes.length > 0 ? (
            <span className="text-pie text-texto-secundario">Toca para resolver</span>
          ) : undefined
        }
      >
        {pendientes.length === 0 ? (
          <FilaLista titulo={<span className="text-texto-secundario">Sin pendientes</span>} />
        ) : (
          pendientes.map((x) => {
            const texto = p.pendientesTexto[p.pendientes.indexOf(x)] ?? ETIQUETA_PENDIENTE[x.tipo];
            const g = ICONO_GRUPO[GRUPO_PENDIENTE[x.tipo]];
            return (
              <FilaLista
                key={x.id}
                chevron={false}
                etiqueta={`Resolver: ${texto}`}
                onClick={() => piso.resolver(x.id, texto)}
                inicio={
                  <span className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="size-6 shrink-0 rounded-[7px] border-2 border-borde-control"
                    />
                    <IconoRecuadro icono={g.icono} color={g.color} className="size-7!" />
                  </span>
                }
                titulo={texto}
                detalle={x.origen === "cadena" ? "Encadenado" : undefined}
              />
            );
          })
        )}
      </Lista>

      <p className="px-1 text-subencabezado text-texto-secundario">
        {textoDiagnostico(p)}
        {p.diagnostico.cie10 ? ` · ${p.diagnostico.cie10}` : ""}
        {p.medico_tratante?.nombre ? ` · ${p.medico_tratante.nombre}` : ""}
      </p>

      <button
        type="button"
        aria-expanded={mas}
        aria-controls={idMas}
        onClick={() => setMas((m) => !m)}
        className="esquina-continua boton-resorte flex min-h-fila w-full items-center gap-3 rounded-grupo bg-superficie px-4 text-left"
      >
        <span className="flex-1 text-encabezado font-semibold text-texto">Más</span>
        <span className="truncate text-pie text-texto-secundario">
          estado, grave, cama, laboratorios, datos
        </span>
        <Icono
          nombre="chevron-derecha"
          tamano={17}
          grosor={2.6}
          className={clases(
            "shrink-0 text-texto-cuaternario transition-transform duration-(--duracion-rapida)",
            mas && "rotate-90",
          )}
        />
      </button>

      <div id={idMas} hidden={!mas} className="flex flex-col gap-6">
        {mas ? (
          <>
            <Lista titulo="Acciones">
              <FilaAccion
                href={`/censo/${p.estancia_id}/estado`}
                icono="ajustes"
                color="gris"
                titulo="Cambiar estado a mano"
                detalle={`Ahora: ${ETIQUETA_ESTADO[p.estadoEfectivo]} · queda en el registro`}
              />
              <FilaLista
                icono="atencion"
                colorIcono={p.grave ? "gris" : "rojo"}
                titulo={p.grave ? "Quitar grave" : "Marcar grave"}
                detalle={p.grave ? "Queda registrado a tu nombre" : "Con motivo"}
                onClick={p.grave ? quitarGrave : () => setModalGrave(true)}
                deshabilitada={ocupado}
              />
              <FilaAccion
                href={`/censo/${p.estancia_id}/cama`}
                icono="cama"
                color="azul"
                titulo="Cambiar de cama"
                detalle={textoCama(p.cama, p.via_ingreso)}
              />
              <FilaAccion
                href={`/censo/${p.estancia_id}/tercer-nivel`}
                icono="ambulancia"
                color="naranja"
                titulo="Envío a tercer nivel"
                detalle={
                  p.envio_tercer_nivel
                    ? `En curso${p.envio_tercer_nivel.folio ? ` · folio ${p.envio_tercer_nivel.folio}` : ""}`
                    : "Fecha, hora y folio"
                }
              />
              <FilaAccion
                href={`/censo/${p.estancia_id}/otro-servicio`}
                icono="edificio"
                color="morado"
                titulo="A cargo de otro servicio"
                detalle={
                  p.a_cargo_otro_servicio
                    ? `${p.a_cargo_otro_servicio.servicio ?? "Otro servicio"} · ${p.a_cargo_otro_servicio.motivo}`
                    : "Motivo obligatorio"
                }
              />
              <FilaAccion
                href={`/censo/${p.estancia_id}/egreso`}
                icono="salir"
                color="verde"
                titulo="Egresar"
                detalle="Alta, defunción, traslado o alta voluntaria"
              />
            </Lista>

            <section className="flex flex-col gap-2" aria-label="Agregar pendiente">
              <h3 className="px-4 text-pie text-texto-secundario uppercase">Agregar pendiente</h3>
              <div className="flex flex-wrap gap-2 px-1">
                {RAPIDOS.filter((t) => !p.pendientes.some((x) => x.tipo === t)).map((t) => {
                  const g = ICONO_GRUPO[GRUPO_PENDIENTE[t]];
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={ocupado}
                      onClick={() => agregar(t)}
                      className="boton-resorte inline-flex h-9 items-center gap-2 rounded-full bg-superficie pr-3.5 pl-1.5 text-subencabezado text-texto disabled:opacity-50"
                    >
                      <IconoRecuadro
                        icono={g.icono}
                        color={g.color}
                        className="size-6! rounded-full! [&_svg]:size-[14px]"
                      />
                      <Icono nombre="mas" tamano={13} grosor={2.6} className="text-acento" />
                      {ETIQUETA_PENDIENTE[t]}
                    </button>
                  );
                })}
              </div>
            </section>

            <Laboratorios p={p} />
            <Valoraciones p={p} />

            {p.relojMeta && p.meta_tiempo ? (
              <div className="esquina-continua flex items-center gap-4 rounded-grupo bg-superficie p-4">
                <RelojFractura
                  horas={Math.round(p.relojMeta.horas)}
                  amarillo={Number(p.meta_tiempo.horas_amarillo)}
                  rojo={Number(p.meta_tiempo.horas_rojo)}
                  tamano={56}
                />
                <div className="min-w-0">
                  <p className="text-encabezado text-texto">{p.relojMeta.nombre}</p>
                  <p className="text-pie text-texto-secundario">
                    {p.relojMeta.detenido
                      ? "Hasta la entrada a quirófano"
                      : "Desde el ingreso a piso"}{" "}
                    · meta: cirugía antes de {Number(p.meta_tiempo.horas_rojo)} h
                  </p>
                </div>
              </div>
            ) : null}

            <Lista titulo="Datos">
              <FilaLista
                titulo="NSS"
                valor={
                  <span className="select-text">
                    {p.paciente.nss_completo ?? p.paciente.nss ?? "Provisional"}
                  </span>
                }
                accesorio={
                  p.paciente.nss ? (
                    <button
                      type="button"
                      aria-label={`Copiar NSS ${p.paciente.nss}`}
                      onClick={() =>
                        void copiar(p.paciente.nss_completo ?? p.paciente.nss!, "NSS copiado")
                      }
                      className="boton-resorte relative -mr-1 inline-flex size-8 items-center justify-center rounded-full text-acento after:absolute after:-inset-1.5 after:content-[''] hover:bg-relleno"
                    >
                      <Icono nombre="copiar" tamano={16} />
                    </button>
                  ) : undefined
                }
              />
              <FilaLista titulo="Agregado" valor={p.paciente.agregado ?? "—"} />
              <FilaLista titulo="Cama" valor={textoCama(p.cama, p.via_ingreso)} />
              <FilaLista
                titulo="Ingreso"
                valor={`${fechaCorta(p.ingreso_en)} ${hora(p.ingreso_en)} · ${ETIQUETA_VIA[p.via_ingreso]}`}
              />
              <FilaLista
                titulo="Médico tratante"
                valor={p.medico_tratante?.nombre ?? "Sin asignar"}
                detalle={p.suplenciaTexto ?? undefined}
              />
              <FilaLista
                titulo="Estado"
                valor={ETIQUETA_ESTADO[p.estadoEfectivo]}
                detalle={
                  [p.estado_motivo, `desde ${fechaCorta(p.estado_desde)}`]
                    .filter(Boolean)
                    .join(" · ") || undefined
                }
              />
              {p.comorbilidades.length > 0 ? (
                <FilaLista
                  titulo="Crónicas"
                  valor={[...p.comorbilidades, p.comorbilidad_otra].filter(Boolean).join(", ")}
                />
              ) : null}
              {p.estudios_imagen.length > 0 ? (
                <FilaLista titulo="Imagen" valor={p.estudios_imagen.join(", ")} />
              ) : null}
              {p.paciente.tipo_sangre ? (
                <FilaLista titulo="Tipo de sangre" valor={p.paciente.tipo_sangre} />
              ) : null}
              {p.manejo_inicial ? (
                <FilaLista titulo="Manejo inicial" detalle={p.manejo_inicial} />
              ) : null}
              {p.tratamiento_requerido ? (
                <FilaLista titulo="Requiere" detalle={p.tratamiento_requerido} />
              ) : null}
            </Lista>

            <Registro estanciaId={p.estancia_id} />

            <Boton
              icono="copiar"
              variante="tintado"
              ancho="completo"
              onClick={() => void copiar(textoCopia(p), "Datos del paciente copiados")}
            >
              Copiar datos
            </Boton>
          </>
        ) : null}
      </div>

      <MarcarGrave abierto={modalGrave} alCerrar={() => setModalGrave(false)} p={p} />
    </div>
  );
}

function FilaAccion({
  href,
  icono,
  color,
  titulo,
  detalle,
}: {
  href: string;
  icono: Parameters<typeof IconoRecuadro>[0]["icono"];
  color: Parameters<typeof IconoRecuadro>[0]["color"];
  titulo: string;
  detalle?: string;
}) {
  return (
    <FilaLista
      href={href}
      transicion="presentar"
      icono={icono}
      colorIcono={color}
      titulo={titulo}
      detalle={detalle}
    />
  );
}

function MarcarGrave({
  abierto,
  alCerrar,
  p,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
}) {
  const piso = usePiso();
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  function guardar() {
    iniciar(async () => {
      const r = await marcarGraveAccion(p.estancia_id, true, motivo);
      if (!r.ok) {
        if (r.sesionVencida) piso.revisar(r);
        setError(r.error);
        return;
      }
      setMotivo("");
      setError(null);
      alCerrar();
      piso.avisar({
        titulo: "Marcado grave",
        mensaje: p.paciente.nombre,
        icono: "atencion",
        tono: "naranja",
      });
    });
  }
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Marcar grave"
      descripcion={`${p.paciente.nombre} · sale arriba en el censo y en la entrega de guardia`}
      tamano="chico"
      cerrarConVelo={!motivo}
      acciones={
        <>
          <Boton onClick={guardar} cargando={guardando} disabled={!motivo.trim()}>
            Marcar grave
          </Boton>
          <Boton variante="gris" onClick={alCerrar}>
            Cancelar
          </Boton>
        </>
      }
    >
      <Campo
        variante="area"
        etiqueta="Motivo"
        rows={3}
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        error={error ?? undefined}
        maxLength={300}
      />
    </Modal>
  );
}

function nivelLab(alertas: AlertaLab[], estudio: EstudioLab): "rojo" | "amarillo" | null {
  const a = alertas.filter((x) => x.estudio === estudio);
  if (a.some((x) => x.nivel === "rojo" || x.nivel === "urgente")) return "rojo";
  return a.length > 0 ? "amarillo" : null;
}

function Laboratorios({ p }: { p: PacienteDelCenso }) {
  const presentes = LABS.filter((l) => p.labs[l.clave]);
  return (
    <section className="flex flex-col gap-2" aria-label="Laboratorios">
      <h3 className="px-4 text-pie text-texto-secundario uppercase">Laboratorios</h3>
      {presentes.length === 0 ? (
        <p className="px-4 text-subencabezado text-texto-secundario">
          Sin laboratorios capturados.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {presentes.map((l) => {
            const m = p.labs[l.clave]!;
            const nivel = nivelLab(p.alertasLab, l.clave);
            return (
              <div
                key={l.clave}
                className={clases(
                  "esquina-continua flex flex-col rounded-[0.875rem] px-3 py-2.5",
                  nivel === "rojo"
                    ? "bg-rojo-suave text-rojo-texto"
                    : nivel === "amarillo"
                      ? "bg-amarillo-suave text-amarillo-texto"
                      : "bg-superficie text-texto",
                )}
              >
                <span className="flex items-center justify-between text-pie font-semibold">
                  {l.nombre}
                  {nivel ? <Icono nombre="atencion" tamano={13} grosor={2.4} /> : null}
                </span>
                <span className="text-titulo-3 font-bold tabular-nums">
                  {l.fmt(m.valor)}
                  <span className="ml-0.5 text-leyenda font-semibold">{l.unidad}</span>
                </span>
                <span
                  className={clases("text-leyenda", nivel ? "opacity-80" : "text-texto-secundario")}
                >
                  {fechaCorta(m.tomado_en)}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {p.alertasLab.length > 0 ? (
        <p className="px-4 text-pie text-texto-secundario">
          {p.alertasLab.map((a) => a.texto).join(" · ")}
        </p>
      ) : null}
    </section>
  );
}

function Valoraciones({ p }: { p: PacienteDelCenso }) {
  const items = [
    { clave: "VPO", v: p.valoraciones.vpo },
    { clave: "VPA", v: p.valoraciones.vpa },
  ];
  return (
    <section className="flex flex-col gap-2" aria-label="Valoraciones">
      <h3 className="px-4 text-pie text-texto-secundario uppercase">Valoraciones</h3>
      <div className="grid grid-cols-2 gap-2">
        {items.map(({ clave, v }) => (
          <div
            key={clave}
            className="esquina-continua flex flex-col gap-0.5 rounded-[0.875rem] bg-superficie px-3 py-2.5"
          >
            <span className="flex items-center gap-2 text-encabezado text-texto">
              <IconoRecuadro
                icono="estetoscopio"
                color={clave === "VPO" ? "morado" : "indigo"}
                className="size-6! [&_svg]:size-[15px]"
              />
              {clave}
            </span>
            {v ? (
              <>
                <span
                  className={clases(
                    "text-subencabezado font-semibold",
                    v.resultado === "apto"
                      ? "text-verde-texto"
                      : v.resultado === "no_apto"
                        ? "text-rojo-texto"
                        : "text-amarillo-texto",
                  )}
                >
                  {ETIQUETA_RESULTADO_VALORACION[v.resultado]}
                </span>
                <span className="text-leyenda text-texto-secundario">
                  {fechaCorta(v.fecha)}
                  {v.riesgo ? ` · ${v.riesgo}` : ""}
                </span>
              </>
            ) : (
              <span className="text-subencabezado text-texto-secundario">Sin valoración</span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function Registro({ estanciaId }: { estanciaId: string }) {
  const [cambios, setCambios] = useState<CambioRegistro[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, iniciar] = useTransition();

  useEffect(() => {
    let vigente = true;
    iniciar(async () => {
      const r = await leerRegistroAccion(estanciaId);
      if (!vigente) return;
      if (r.ok) setCambios(r.valor);
      else setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [estanciaId]);

  return (
    <Lista titulo="Registro de cambios">
      {cargando && !cambios ? (
        <li className="px-4 py-3">
          <Esqueleto forma="linea" lineas={3} etiqueta="Cargando el registro" />
        </li>
      ) : error ? (
        <FilaLista titulo={<span className="text-texto-secundario">{error}</span>} />
      ) : cambios && cambios.length > 0 ? (
        cambios.slice(0, 12).map((c, i) => (
          <FilaLista
            key={`${c.en}-${i}`}
            titulo={c.texto}
            detalle={c.detalle ?? undefined}
            valor={
              <span className="text-pie">
                {fechaCorta(c.en)} {hora(c.en)}
              </span>
            }
          />
        ))
      ) : (
        <FilaLista
          titulo={<span className="text-texto-secundario">Sin cambios registrados</span>}
        />
      )}
    </Lista>
  );
}

/** Enlace "Abrir en el censo" para quien llega a la ficha desde Hoy en el piso. */
export function EnlaceCenso({ estanciaId }: { estanciaId: string }) {
  return (
    <EnlaceTransicion
      href={`/censo?paciente=${estanciaId}`}
      className="text-subencabezado text-acento"
    >
      Ver en el censo
    </EnlaceTransicion>
  );
}
