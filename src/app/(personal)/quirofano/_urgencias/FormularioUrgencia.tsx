"use client";

import { useMemo, useRef, useState } from "react";
import {
  Aviso,
  Boton,
  FilaCampo,
  FilaLista,
  Icono,
  Interruptor,
  Lista,
  Stepper,
  clases,
  clasesBoton,
} from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { BuscadorCie } from "@/componentes/quirofano/BuscadorCie";
import { errorComplementoDe } from "@/lib/dominio/quirofano/cie";
import { BuscadorProcedimiento } from "@/componentes/quirofano/BuscadorProcedimiento";
import { Desplazable } from "@/componentes/quirofano/Desplazable";
import "@/componentes/quirofano/quirofano.css";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { TIPOS_SANGRE, tipoVisible, type TipoSangre } from "@/lib/dominio/quirofano/sangre";
import { limpiarNssCaptura, pistaNssQuirofano } from "@/lib/dominio/quirofano/nss";
import {
  MATERIAL_MAX_URGENCIA,
  MOTIVOS_URGENCIA,
  MOTIVO_TEXTO_MAX,
  NOMBRE_MAX_URGENCIA,
  PAQUETES_MAX,
  cargaUrgencia,
  conPacienteDelCenso,
  faltasUrgencia,
  formularioUrgenciaVacio,
  horaEnZona,
  type FormularioUrgencia as Formulario,
  type PacienteDelCenso,
  type Urgencia,
} from "@/lib/dominio/quirofano/urgencias";
import type { FormularioUrgenciaBase } from "@/lib/datos/quirofano/urgencias";
import {
  buscarDiagnosticoExterna,
  buscarOperacionExterna,
} from "@/lib/servidor/quirofano/solicitud-externa";
import { solicitarUrgencia } from "@/lib/servidor/quirofano/urgencias";
import { Eleccion } from "../_externa/Eleccion";
import { ImprimirPaquete } from "./ImprimirPaquete";

const quitarAcentos = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Cirujano de fábrica: quien registra si opera (jefe o médico de base); si no, nadie aún. */
function cirujanoDeFabrica(base: FormularioUrgenciaBase): string | null {
  const yo = base.yo;
  return yo && base.cirujanos.some((c) => c.id === yo.id) ? yo.id : null;
}

/**
 * «Solicitar cirugía de urgencia» (quirofano-dia.md §5; maqueta `quirofano-dia-y-hojas.html`,
 * formulario de urgencia), en lista de ajustes y con el menor número de toques: paciente del censo
 * (un toque, con su diagnóstico, su tipo de sangre y su tratante precargados) o nuevo (sin NSS si
 * aún no lo tiene); cirugía del catálogo; motivo en un toque; sangre y material solo si aplica. La
 * hora de entrada es «ahora» salvo que se cambie. Al guardar, el paquete se imprime de un toque.
 * La base vuelve a revisar todo (`app.fn_solicitar_urgencia`).
 */
export function FormularioUrgencia({ base }: { base: FormularioUrgenciaBase }) {
  const [f, setF] = useState<Formulario>(() => formularioUrgenciaVacio(cirujanoDeFabrica(base)));
  const [busqueda, setBusqueda] = useState("");
  const [intentado, setIntentado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecha, setHecha] = useState<Urgencia | null>(null);
  const clave = useRef("");
  const refFaltas = useRef<HTMLDivElement>(null);
  const anio = Number(base.guardia.slice(0, 4)) || new Date().getFullYear();
  const faltas = useMemo(() => faltasUrgencia(f, anio), [f, anio]);
  const elegido = base.censo.find((p) => p.estanciaId === f.estanciaId) ?? null;

  function cambiar(c: (x: Formulario) => Formulario) {
    setF((x) => c(x));
    setError(null);
  }

  async function guardar() {
    if (guardando || !base.puede) return;
    setIntentado(true);
    if (faltas.length) {
      requestAnimationFrame(() =>
        refFaltas.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      return;
    }
    if (!clave.current) clave.current = crypto.randomUUID();
    setGuardando(true);
    const r = await solicitarUrgencia(cargaUrgencia(f), clave.current);
    setGuardando(false);
    if (!r.ok) {
      setError(r.error);
      requestAnimationFrame(() =>
        refFaltas.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      return;
    }
    setHecha(r.urgencia);
    window.scrollTo({ top: 0 });
  }

  function otra() {
    setF(formularioUrgenciaVacio(cirujanoDeFabrica(base)));
    setBusqueda("");
    setIntentado(false);
    setError(null);
    setHecha(null);
    clave.current = "";
    window.scrollTo({ top: 0 });
  }

  if (hecha) {
    const conSangre = Boolean(hecha.sangre);
    return (
      <div className="flex flex-col gap-5 pb-10" data-urgencia-registrada="">
        <Aviso tono="exito" titulo="Quedó en Urgencias de la guardia" anunciar="cortes">
          {hecha.guardiaTexto} · entró {horaEnZona(hecha.entradaEn, base.zona)} ·{" "}
          {hecha.paciente.nombre}
        </Aviso>
        <ImprimirPaquete
          cirugiaId={hecha.cirugiaId}
          folio={hecha.folio}
          conSangre={conSangre}
          disparador={
            <button
              type="button"
              className="esquina-continua flex min-h-fila w-full items-center gap-3 rounded-grupo bg-superficie px-4 py-2 text-left"
              data-imprimir-paquete=""
            >
              <Icono nombre="imprimir" tamano={20} className="shrink-0 text-acento" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-cuerpo font-semibold text-acento">
                  Imprimir paquete de urgencia
                </span>
                <span className="text-pie text-texto-secundario">
                  {conSangre
                    ? "3 hojas: solicitud con QR, laboratorios y banco de sangre"
                    : "2 hojas: solicitud con QR y laboratorios"}
                </span>
              </span>
              <Icono nombre="chevron-derecha" tamano={14} className="text-texto-terciario" />
            </button>
          }
        />
        <div className="flex flex-wrap gap-3">
          <EnlaceTransicion
            href={RUTA_QUIROFANO}
            transicion="volver"
            className={clasesBoton({ variante: "primario" }) + " px-5"}
            data-listo=""
          >
            Listo
          </EnlaceTransicion>
          <Boton variante="gris" onClick={otra} icono="mas">
            Registrar otra
          </Boton>
        </div>
      </div>
    );
  }

  const marca = (malo: boolean) => intentado && malo;
  const pistaNss = pistaNssQuirofano(f.nss);
  const censoFiltrado = filtrarCenso(base.censo, busqueda);

  return (
    <div className="qx flex flex-col gap-7 pb-32" data-formulario-urgencia="">
      {!base.puede ? (
        <Aviso tono="info" titulo="Elige tu nombre para registrar">
          Las urgencias quedan a nombre de quien las registra.
        </Aviso>
      ) : null}

      <Lista titulo="Paciente">
        <FilaLista
          titulo="Paciente"
          accesorio={
            <Eleccion
              etiqueta="Paciente"
              opciones={[
                { valor: "censo", etiqueta: "Del censo" },
                { valor: "nuevo", etiqueta: "Nuevo" },
              ]}
              valor={f.modo}
              alCambiar={(modo) => cambiar((x) => ({ ...x, modo }))}
            />
          }
        />
        {f.modo === "censo" ? (
          elegido ? (
            <FilaLista
              titulo={elegido.paciente}
              detalle={[
                elegido.cama ? `Cama ${elegido.cama}` : "Sin cama",
                elegido.edad !== null ? `${elegido.edad} años` : null,
                elegido.nss ? `NSS ${elegido.nss}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              accesorio={
                <Boton
                  variante="plano"
                  tamano="compacto"
                  onClick={() => cambiar((x) => ({ ...x, estanciaId: null }))}
                  data-cambiar-paciente=""
                >
                  Cambiar
                </Boton>
              }
            />
          ) : (
            <li className="flex flex-col gap-2 px-4 py-3">
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Busca por nombre o cama"
                aria-label="Buscar en el censo"
                autoComplete="off"
                aria-invalid={marca(!f.estanciaId) || undefined}
                data-buscar-censo=""
                className="min-h-[36px] w-full rounded-md bg-relleno px-3 text-cuerpo text-texto placeholder:text-texto-terciario aria-invalid:ring-2 aria-invalid:ring-rojo"
              />
              {censoFiltrado.length ? (
                <Desplazable altoMaximo="16rem" aria-label="Pacientes del censo">
                  <ul className="flex list-none flex-col pl-0">
                    {censoFiltrado.map((p) => (
                      <li key={p.estanciaId}>
                        <button
                          type="button"
                          disabled={p.urgenciaAbierta}
                          onClick={() =>
                            cambiar((x) =>
                              conPacienteDelCenso(
                                x,
                                p,
                                base.censo.find((c) => c.estanciaId === p.estanciaId)
                                  ?.diagnosticoDescripcion ?? null,
                              ),
                            )
                          }
                          className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left disabled:opacity-50 [@media(hover:hover)]:hover:bg-relleno"
                          data-paciente-censo={p.estanciaId}
                        >
                          <span className="w-16 shrink-0 text-pie font-semibold text-texto-secundario tabular-nums">
                            {p.cama ?? "—"}
                          </span>
                          <span className="min-w-0 flex-1 text-cuerpo break-words text-texto">
                            {p.paciente}
                          </span>
                          {p.urgenciaAbierta ? (
                            <span className="shrink-0 text-pie text-rojo-texto">Ya tiene una</span>
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                </Desplazable>
              ) : (
                <p className="text-pie text-texto-secundario">No está en el censo: usa «Nuevo».</p>
              )}
            </li>
          )
        ) : (
          <>
            <FilaCampo
              etiqueta="Nombre"
              autoComplete="off"
              maxLength={NOMBRE_MAX_URGENCIA}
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
              onChange={(e) => {
                const edad = e.target.value.replace(/[^\d]/g, "");
                cambiar((x) => ({ ...x, edad }));
              }}
              data-campo="edad"
            />
            <FilaLista
              titulo="Sexo"
              accesorio={
                <Eleccion
                  etiqueta="Sexo"
                  opciones={[
                    { valor: "F", etiqueta: "Femenino" },
                    { valor: "M", etiqueta: "Masculino" },
                  ]}
                  valor={f.sexo}
                  alCambiar={(sexo) => cambiar((x) => ({ ...x, sexo }))}
                />
              }
            />
            <FilaLista
              titulo="Sin NSS por ahora"
              detalle="Se completa después"
              accesorio={
                <Interruptor
                  etiquetaAccesible="Sin NSS por ahora"
                  checked={f.sinNss}
                  onChange={(e) => {
                    const sinNss = e.target.checked;
                    cambiar((x) => ({ ...x, sinNss }));
                  }}
                  data-campo="sin-nss"
                />
              }
            />
            {f.sinNss ? null : (
              <>
                <FilaCampo
                  etiqueta="NSS"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={11}
                  placeholder="10 dígitos"
                  value={f.nss}
                  aria-invalid={marca(faltas.includes("NSS válido")) || undefined}
                  error={pistaNss.tono === "error" ? (pistaNss.texto ?? undefined) : undefined}
                  ayuda={pistaNss.texto}
                  tonoAyuda={pistaNss.tono === "ok" ? "ok" : null}
                  onChange={(e) => {
                    const nss = limpiarNssCaptura(e.target.value);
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
                  placeholder="Si lo tiene"
                  value={f.agregado}
                  aria-invalid={marca(faltas.includes("agregado válido")) || undefined}
                  onChange={(e) => {
                    const agregado = e.target.value.replace(/[\s-]/g, "").toUpperCase();
                    cambiar((x) => ({ ...x, agregado }));
                  }}
                  data-campo="agregado"
                />
              </>
            )}
          </>
        )}
      </Lista>

      <section className="flex flex-col gap-1.5" aria-label="Diagnóstico y cirugía">
        <h3 className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
          Diagnóstico y cirugía
        </h3>
        <div className="esquina-continua flex flex-col gap-5 rounded-grupo bg-superficie p-4">
          <BuscadorCie
            // Al elegir a un paciente del censo su diagnóstico llega ya elegido: el buscador se
            // vuelve a montar para mostrarlo como elegido (sin un toque de más).
            key={`dx-${f.estanciaId ?? ""}`}
            catalogo="cie10"
            buscar={buscarDiagnosticoExterna}
            codigo={f.diagnostico.codigo}
            texto={f.diagnostico.texto}
            maxTexto={500}
            error={
              marca(!f.diagnostico.codigo)
                ? "Búscalo y elígelo del catálogo."
                : (marca(true) && errorComplementoDe("cie10", f.diagnostico)) || undefined
            }
            alCambiar={(v) => cambiar((x) => ({ ...x, diagnostico: v }))}
          />
          <BuscadorProcedimiento
            precargarComplemento={false}
            buscar={buscarOperacionExterna}
            codigo={f.operacion.codigo}
            texto={f.operacion.texto}
            error={
              marca(!f.operacion.codigo)
                ? "Búscala y elígela del catálogo."
                : (marca(true) && errorComplementoDe("cie9", f.operacion)) || undefined
            }
            alCambiar={(v) => cambiar((x) => ({ ...x, operacion: v }))}
          />
        </div>
      </section>

      <Lista titulo="Motivo de la urgencia">
        <li className="flex flex-col gap-2 px-4 py-3">
          <Rapidos
            etiqueta="Motivo de la urgencia"
            opciones={MOTIVOS_URGENCIA}
            valor={f.motivo}
            invalida={marca(!f.motivo)}
            alElegir={(motivo) => cambiar((x) => ({ ...x, motivo }))}
          />
          {f.motivo === "otro" ? (
            <input
              type="text"
              value={f.motivoTexto}
              maxLength={MOTIVO_TEXTO_MAX}
              placeholder="Cuál"
              aria-label="Otro motivo"
              aria-invalid={marca(f.motivoTexto.trim().length < 3) || undefined}
              onChange={(e) => cambiar((x) => ({ ...x, motivoTexto: e.target.value }))}
              data-campo="motivo-texto"
              className="min-h-[36px] w-full rounded-md bg-relleno px-3 text-cuerpo text-texto placeholder:text-texto-terciario aria-invalid:ring-2 aria-invalid:ring-rojo"
            />
          ) : null}
        </li>
      </Lista>

      <Lista titulo="Cirujano, sangre y material">
        <FilaLista
          titulo="Cirujano"
          accesorio={
            <select
              value={f.cirujanoId ?? ""}
              aria-label="Cirujano"
              aria-invalid={marca(!f.cirujanoId) || undefined}
              onChange={(e) => {
                const cirujanoId = e.target.value || null;
                cambiar((x) => ({ ...x, cirujanoId }));
              }}
              data-campo="cirujano"
              className="min-h-[36px] max-w-[13rem] min-w-0 rounded-md bg-relleno px-2.5 text-subencabezado text-texto aria-invalid:ring-2 aria-invalid:ring-rojo sm:max-w-[18rem]"
            >
              <option value="">Elegir</option>
              {base.cirujanos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          }
        />
        <FilaLista
          titulo="Paquetes globulares"
          detalle={f.paquetes ? undefined : "No se solicitan"}
          accesorio={
            <Stepper
              etiqueta="Paquetes globulares"
              valor={f.paquetes}
              minimo={0}
              maximo={PAQUETES_MAX}
              alCambiar={(paquetes) =>
                cambiar((x) => ({
                  ...x,
                  paquetes,
                  tipoSangre: paquetes
                    ? (x.tipoSangre ?? elegido?.tipoSangre ?? null)
                    : x.tipoSangre,
                }))
              }
            />
          }
        />
        {f.paquetes > 0 ? (
          <li className="flex flex-col gap-2 px-4 py-3">
            <span className="text-pie text-texto-secundario">Grupo y Rh</span>
            <Rapidos
              etiqueta="Grupo y Rh"
              opciones={[
                ...TIPOS_SANGRE.map((t) => ({ valor: t as TipoSangre, etiqueta: tipoVisible(t) })),
                { valor: "sin_tipificar" as TipoSangre, etiqueta: "Sin tipificar" },
              ]}
              valor={f.tipoSangre}
              invalida={marca(!f.tipoSangre)}
              alElegir={(tipoSangre) => cambiar((x) => ({ ...x, tipoSangre }))}
            />
          </li>
        ) : null}
        <FilaLista
          titulo="Requiere material"
          detalle="Si aplica"
          accesorio={
            <Interruptor
              etiquetaAccesible="Requiere material"
              checked={f.material.requiere}
              onChange={(e) => {
                const requiere = e.target.checked;
                cambiar((x) => ({ ...x, material: { ...x.material, requiere } }));
              }}
              data-campo="material"
            />
          }
        />
        {f.material.requiere ? (
          <li className="px-4 py-3">
            <textarea
              rows={1}
              placeholder="Fijador externo, DHS…"
              aria-label="Qué material"
              maxLength={MATERIAL_MAX_URGENCIA}
              value={f.material.texto}
              aria-invalid={marca(!f.material.texto.trim()) || undefined}
              onChange={(e) => {
                const texto = e.target.value.replace(/\n/g, " ");
                cambiar((x) => ({ ...x, material: { ...x.material, texto } }));
              }}
              data-campo="material-texto"
              className="min-h-[36px] w-full resize-none rounded-md bg-relleno px-3 py-1.5 text-cuerpo text-texto [field-sizing:content] placeholder:text-texto-terciario aria-invalid:ring-2 aria-invalid:ring-rojo"
            />
          </li>
        ) : null}
        <FilaLista
          titulo="Entró"
          detalle={f.entrada ? undefined : `Ahora · ${base.guardiaTexto}`}
          accesorio={
            f.entrada ? (
              <input
                type="datetime-local"
                value={f.entrada}
                aria-label="Hora en que entró"
                onChange={(e) => {
                  const entrada = e.target.value;
                  cambiar((x) => ({ ...x, entrada }));
                }}
                data-campo="entrada"
                className="min-h-[36px] min-w-0 shrink rounded-md bg-relleno px-2.5 text-subencabezado text-texto tabular-nums"
              />
            ) : (
              <Boton
                variante="plano"
                tamano="compacto"
                onClick={() =>
                  cambiar((x) => ({ ...x, entrada: horaLocal(base.ahora, base.zona) }))
                }
                data-cambiar-entrada=""
              >
                Cambiar
              </Boton>
            )
          }
        />
      </Lista>

      <div ref={refFaltas}>
        {error ? (
          <Aviso tono="error" titulo={error} anunciar="urgente" />
        ) : intentado && faltas.length ? (
          <Aviso tono="error" titulo={`Falta: ${faltas.join(", ")}`} anunciar="urgente" />
        ) : null}
      </div>

      <div className="vidrio fixed right-[calc(env(safe-area-inset-right)+0.625rem)] left-[calc(env(safe-area-inset-left)+0.625rem)] bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-20 flex items-center gap-3 rounded-[1.25rem] px-4 py-2.5 md:bottom-4 md:left-[calc(var(--reserva-barra-lateral)+0.5rem)] lg:right-6">
        <span
          className="min-w-0 flex-1 text-pie text-texto-secundario"
          aria-live="polite"
          data-faltan=""
        >
          {faltas.length === 0 ? (
            <b className="text-texto">Listo para guardar</b>
          ) : faltas.length <= 2 ? (
            <>
              Falta: <b className="text-texto">{faltas.join(" y ")}</b>
            </>
          ) : (
            <>
              Faltan <b className="text-texto">{faltas.length}</b> cosas
            </>
          )}
        </span>
        <Boton
          variante="peligro"
          onClick={guardar}
          disabled={!base.puede}
          cargando={guardando}
          textoCargando="Guardando…"
          data-guardar-urgencia=""
        >
          Guardar
        </Boton>
      </div>
    </div>
  );
}

/** Hora de pared de la unidad («AAAA-MM-DDTHH:MM») de un instante. */
function horaLocal(instante: string, zona: string): string {
  const d = instante ? new Date(instante) : new Date();
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: zona || undefined,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const v = Object.fromEntries(p.map((x) => [x.type, x.value]));
  return `${v.year}-${v.month}-${v.day}T${v.hour}:${v.minute}`;
}

function filtrarCenso(censo: readonly PacienteDelCenso[], busqueda: string): PacienteDelCenso[] {
  const q = quitarAcentos(busqueda.trim());
  if (!q) return censo.slice(0, 40);
  const palabras = q.split(/\s+/);
  return censo
    .filter((p) => {
      const t = quitarAcentos(`${p.paciente} ${p.cama ?? ""}`);
      return palabras.every((w) => t.includes(w));
    })
    .slice(0, 40);
}

/** Botones rápidos de un toque (motivo, grupo y Rh). */
function Rapidos<T extends string>({
  etiqueta,
  opciones,
  valor,
  alElegir,
  invalida = false,
}: {
  etiqueta: string;
  opciones: readonly { valor: T; etiqueta: string }[];
  valor: T | null;
  alElegir: (v: T) => void;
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
