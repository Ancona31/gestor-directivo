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
import { buscarDiagnosticoCie, buscarOperacionCie } from "@/componentes/quirofano/fuente-cie";
import { Desplazable } from "@/componentes/quirofano/Desplazable";
import {
  BarraFormulario,
  irALaPrimeraFalta,
} from "@/componentes/quirofano/formulario/BarraFormulario";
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
  formularioConPaciente,
  formularioUrgenciaVacio,
  horaEnZona,
  type FormularioUrgencia as Formulario,
  type PacienteDelCenso,
  type Urgencia,
} from "@/lib/dominio/quirofano/urgencias";
import type { FormularioUrgenciaBase } from "@/lib/datos/quirofano/urgencias";
import {} from "@/lib/servidor/quirofano/solicitud-externa";
import { solicitarUrgencia } from "@/lib/servidor/quirofano/urgencias";
import { PanelPedirMaterial } from "@/componentes/material";
import { claveDeEnvio, SIN_CONEXION } from "@/componentes/material/fuentes";
import { esViejo } from "@/lib/material/guardado";
import { cargaDePedido, type PedidoBorrador } from "@/lib/material/pedido";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { completarPedido } from "../../_material/acciones";
import { ImprimirVale } from "../../_material/ImprimirVale";
import { fuentesDePedir } from "../../_material/fuentes";
import { Eleccion } from "../_externa/Eleccion";
import { cirujanosDelDia, conCirujanoDeLaLista } from "@/lib/dominio/quirofano/cirujanos";
import { ImprimirPaquete } from "./ImprimirPaquete";

/** La urgencia ya registrada y qué pasó con su material (null: no requiere). */
interface Hecha {
  urgencia: Urgencia;
  /** Si no quedó completo, por qué; `viejo`: ya hay otro pedido y volver a pedir no lo cambia. */
  material: null | "pedido" | { error: string; viejo?: boolean };
}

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
 * hora de entrada es «ahora» salvo que se cambie. El material se arma con el panel de siempre y se
 * pide al guardar, sin esperar confirmación. El paquete y la solicitud se imprimen de un toque.
 * La base vuelve a revisar todo (`app.fn_solicitar_urgencia`).
 */
export function FormularioUrgencia({
  base,
  esJefe,
  llega = null,
}: {
  base: FormularioUrgenciaBase;
  /** La estancia con la que se abre, desde su ficha: llega ya elegida. */
  llega?: string | null;
  /** La jefatura ve además quién trae cada pieza. */
  esJefe: boolean;
}) {
  const deLaFicha = llega ? (base.censo.find((p) => p.estanciaId === llega) ?? null) : null;
  const [escrito, setF] = useState<Formulario>(() =>
    formularioConPaciente(cirujanoDeFabrica(base), deLaFicha),
  );
  // El suplente de fuera solo se ofrece los días que suple: si cambia el día, se vuelve a elegir.
  const dia = (escrito.entrada || horaLocal(base.ahora, base.zona)).slice(0, 10);
  const cirujanos = useMemo(() => cirujanosDelDia(base.cirujanos, dia), [base.cirujanos, dia]);
  const f = useMemo(() => conCirujanoDeLaLista(escrito, cirujanos), [escrito, cirujanos]);
  const [busqueda, setBusqueda] = useState("");
  const [intentado, setIntentado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecha, setHecha] = useState<Hecha | null>(null);
  const clave = useRef("");
  // El material se arma aquí y se pide ya registrada la cirugía.
  const [pedido, setPedido] = useState<PedidoBorrador | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  const [reintentando, setReintentando] = useState(false);
  const claveMaterial = useRef("");
  const refFaltas = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const anio = Number(base.guardia.slice(0, 4)) || new Date().getFullYear();
  const faltas = useMemo(() => faltasUrgencia(f, anio), [f, anio]);
  const elegido = base.censo.find((p) => p.estanciaId === f.estanciaId) ?? null;
  // Teléfono (maqueta de celular): primero el paciente; lo demás aparece al elegirlo.
  const sinPaciente = f.modo === "censo" && !elegido;

  function cambiar(c: (x: Formulario) => Formulario) {
    setF((x) => c(x));
    setError(null);
  }

  /** Lo que se armó en el panel (null: no requiere). */
  function ponerPedido(b: PedidoBorrador | null) {
    setPedido(b);
    claveMaterial.current = "";
    const texto = b?.opciones[0]?.nombre.slice(0, MATERIAL_MAX_URGENCIA) ?? "";
    cambiar((x) => ({ ...x, material: { requiere: b !== null, texto } }));
  }

  /**
   * El pedido completo, ya con cirugía. Si falla, la urgencia no se repite: queda con el nombre de la
   * opción 1 («Solicitado») y se pide otra vez con lo mismo que se eligió.
   */
  async function pedirElMaterial(cirugiaId: string): Promise<Hecha["material"]> {
    if (!pedido) return null;
    claveMaterial.current ||= claveDeEnvio();
    const r = await completarPedido(cirugiaId, cargaDePedido(pedido), claveMaterial.current).catch(
      siFallaLaAccion(SIN_CONEXION),
    );
    return r.ok ? "pedido" : { error: r.error, viejo: esViejo(r) };
  }

  async function guardar() {
    if (guardando || !base.puede) return;
    setIntentado(true);
    if (faltas.length) {
      if (irALaPrimeraFalta(raiz.current)) return;
      requestAnimationFrame(() =>
        refFaltas.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      return;
    }
    if (!clave.current) clave.current = crypto.randomUUID();
    setGuardando(true);
    const r = await solicitarUrgencia(cargaUrgencia(f), clave.current).catch(
      siFallaLaAccion(SIN_CONEXION),
    );
    if (!r.ok) {
      setGuardando(false);
      setError(r.error);
      requestAnimationFrame(() =>
        refFaltas.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      return;
    }
    const material = await pedirElMaterial(r.urgencia.cirugiaId);
    setGuardando(false);
    setHecha({ urgencia: r.urgencia, material });
    window.scrollTo({ top: 0 });
  }

  function otra() {
    setF(formularioUrgenciaVacio(cirujanoDeFabrica(base)));
    setBusqueda("");
    setIntentado(false);
    setError(null);
    setHecha(null);
    setPedido(null);
    clave.current = "";
    claveMaterial.current = "";
    window.scrollTo({ top: 0 });
  }

  if (hecha) {
    const { urgencia: u, material } = hecha;
    const conSangre = Boolean(u.sangre);
    return (
      <div className="flex flex-col gap-5 pb-10" data-urgencia-registrada="">
        <Aviso tono="exito" titulo="Quedó en Urgencias de la guardia" anunciar="cortes">
          {u.guardiaTexto} · entró {horaEnZona(u.entradaEn, base.zona)} · {u.paciente.nombre}
        </Aviso>
        {material && material !== "pedido" ? (
          <Aviso
            tono="atencion"
            titulo={material.viejo ? "El material ya es otro" : "Falta completar el material"}
            anunciar="urgente"
          >
            <p>
              La urgencia ya quedó; no la registres otra vez. Su material quedó solo como «
              {f.material.texto}». {material.error}
            </p>
            {material.viejo ? null : (
              <Boton
                className="mt-2"
                tamano="compacto"
                cargando={reintentando}
                onClick={async () => {
                  setReintentando(true);
                  const otra = await pedirElMaterial(u.cirugiaId);
                  setReintentando(false);
                  setHecha({ urgencia: u, material: otra });
                }}
                data-reintentar-material=""
              >
                Pedir otra vez
              </Boton>
            )}
          </Aviso>
        ) : null}
        <ImprimirPaquete
          cirugiaId={u.cirugiaId}
          folio={u.folio}
          conSangre={conSangre}
          disparador={
            <BotonImprimir
              titulo="Imprimir paquete de urgencia"
              detalle={
                conSangre
                  ? "3 hojas: solicitud con QR, laboratorios y banco de sangre"
                  : "2 hojas: solicitud con QR y laboratorios"
              }
              data-imprimir-paquete=""
            />
          }
        />
        {material === "pedido" ? (
          <ImprimirVale
            destino={{ cirugiaId: u.cirugiaId }}
            paciente={u.paciente.nombre}
            disparador={
              <BotonImprimir
                titulo="Imprimir solicitud"
                detalle={`Material: ${pedido?.opciones.map((o) => o.nombre).join(" · ") ?? ""}`}
                data-imprimir-solicitud=""
              />
            }
          />
        ) : null}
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
    <div
      ref={raiz}
      className="qx flex flex-col gap-7 pb-32 max-md:flex-1 max-md:gap-5 max-md:pb-0"
      data-formulario-urgencia=""
    >
      {!base.puede ? (
        <Aviso tono="info" titulo="Elige tu nombre para registrar">
          Las urgencias quedan a nombre de quien las registra.
        </Aviso>
      ) : null}

      {llega && (!deLaFicha || deLaFicha.urgenciaAbierta) ? (
        <Aviso
          tono="atencion"
          titulo={
            deLaFicha
              ? `${deLaFicha.paciente} ya tiene una urgencia sin cerrar`
              : "Ese paciente ya no está en el censo"
          }
        />
      ) : null}

      <Lista titulo="Paciente">
        <FilaLista
          titulo="Paciente"
          className="max-md:hidden"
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
                className="min-h-[36px] w-full rounded-md bg-relleno px-3 text-cuerpo text-texto placeholder:text-texto-terciario aria-invalid:ring-2 aria-invalid:ring-rojo max-md:min-h-11"
              />
              <Boton
                variante="gris"
                icono="persona"
                className="md:hidden"
                onClick={() => cambiar((x) => ({ ...x, modo: "nuevo" }))}
                data-paciente-nuevo=""
              >
                No está en el censo
              </Boton>
              {censoFiltrado.length ? (
                <Desplazable
                  altoMaximo="16rem"
                  claseInterior="max-md:!max-h-none"
                  aria-label="Pacientes del censo"
                >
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
                          <span className="min-w-0 flex-1 text-cuerpo break-words text-texto max-md:py-1.5">
                            <span className="max-md:font-semibold">{p.paciente}</span>
                            {p.diagnosticoTexto ? (
                              <span className="block text-pie text-texto-secundario md:hidden">
                                {p.diagnosticoTexto}
                              </span>
                            ) : null}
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
                <p className="text-pie text-texto-secundario">
                  No está en el censo<span className="max-md:hidden">: usa «Nuevo»</span>.
                </p>
              )}
            </li>
          )
        ) : (
          <>
            <FilaLista
              className="md:hidden"
              titulo="Paciente nuevo"
              accesorio={
                <Boton
                  variante="plano"
                  tamano="compacto"
                  onClick={() => cambiar((x) => ({ ...x, modo: "censo" }))}
                  data-paciente-censo-volver=""
                >
                  Buscar en el censo
                </Boton>
              }
            />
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
              aria-invalid={marca(faltas.includes("edad (0 a 120)")) || undefined}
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

      <div className={clases("contents", sinPaciente && "max-md:hidden")}>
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
              buscar={buscarDiagnosticoCie}
              codigo={f.diagnostico.codigo}
              texto={f.diagnostico.texto}
              maxTexto={300}
              error={
                marca(!f.diagnostico.codigo)
                  ? "Búscalo y elígelo del catálogo."
                  : (marca(true) && errorComplementoDe("cie10", f.diagnostico)) || undefined
              }
              alCambiar={(v) => cambiar((x) => ({ ...x, diagnostico: v }))}
            />
            <BuscadorProcedimiento
              diagnostico={{ codigo: f.diagnostico.codigo?.codigo, texto: f.diagnostico.texto }}
              buscar={buscarOperacionCie}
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
                className="min-h-[36px] w-full rounded-md bg-relleno px-3 text-cuerpo text-texto placeholder:text-texto-terciario aria-invalid:ring-2 aria-invalid:ring-rojo max-md:min-h-11"
              />
            ) : null}
          </li>
        </Lista>

        <Lista titulo="Cirujano, sangre y material">
          <FilaSelector
            etiqueta="Cirujano"
            opciones={cirujanos}
            valor={f.cirujanoId}
            invalido={marca(!f.cirujanoId)}
            alCambiar={(cirujanoId) => cambiar((x) => ({ ...x, cirujanoId }))}
            campo="cirujano"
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
                  ...TIPOS_SANGRE.map((t) => ({
                    valor: t as TipoSangre,
                    etiqueta: tipoVisible(t),
                  })),
                  { valor: "sin_tipificar" as TipoSangre, etiqueta: "Sin tipificar" },
                ]}
                valor={f.tipoSangre}
                invalida={marca(!f.tipoSangre)}
                alElegir={(tipoSangre) => cambiar((x) => ({ ...x, tipoSangre }))}
              />
            </li>
          ) : null}
          <li className="mto-pedido-urgencia" data-campo="material">
            <div>
              <span className="text-cuerpo text-texto escritorio:text-subencabezado">
                Material de osteosíntesis
              </span>
              {pedido ? (
                <>
                  <ol>
                    {pedido.opciones.map((o, i) => (
                      <li key={o.uid}>
                        <i>{i + 1}</i>
                        <b>{o.nombre}</b>
                      </li>
                    ))}
                  </ol>
                  <small>Se pide al guardar, sin esperar confirmación.</small>
                </>
              ) : (
                <small>Si aplica</small>
              )}
            </div>
            <span>
              <Boton
                variante={pedido ? "gris" : "tintado"}
                tamano="compacto"
                onClick={() => setPidiendo(true)}
                data-pedir-material=""
              >
                {pedido ? "Cambiar" : "Elegir material"}
              </Boton>
              {pedido ? (
                <Boton
                  variante="plano"
                  tamano="compacto"
                  onClick={() => ponerPedido(null)}
                  aria-label="Quitar el material"
                  data-quitar-material=""
                >
                  Quitar
                </Boton>
              ) : null}
            </span>
          </li>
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
                  className="min-h-[36px] min-w-0 shrink rounded-md bg-relleno px-2.5 text-subencabezado text-texto tabular-nums max-md:min-h-11"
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
      </div>

      <PanelPedirMaterial
        abierto={pidiendo}
        alCerrar={() => setPidiendo(false)}
        descripcion={[elegido?.paciente ?? f.nombre.trim(), f.operacion.texto.trim()]
          .filter(Boolean)
          .join(" · ")}
        cie9={f.operacion.codigo?.codigo ?? null}
        contexto={`${f.diagnostico.texto} ${f.operacion.texto}`}
        dia={base.guardia || null}
        borrador={pedido}
        fuentes={fuentesDePedir(esJefe)}
        alGuardar={async () => ({ ok: true, valor: null })}
        alGuardado={(b) => {
          setPidiendo(false);
          ponerPedido(b);
        }}
        textoGuardar="Listo"
      />

      <div ref={refFaltas} className={clases(!error && "max-md:hidden")}>
        {error ? (
          <Aviso tono="error" titulo={error} anunciar="urgente" />
        ) : intentado && faltas.length ? (
          <Aviso tono="error" titulo={`Falta: ${faltas.join(", ")}`} anunciar="urgente" />
        ) : null}
      </div>

      <BarraFormulario
        faltas={sinPaciente ? ["paciente"] : faltas}
        etiqueta="Guardar"
        etiquetaTelefono="Guardar urgencia"
        variante="peligro"
        alGuardar={guardar}
        deshabilitado={!base.puede}
        cargando={guardando}
        textoCargando="Guardando…"
        datosBoton={{ "data-guardar-urgencia": "" }}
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
      </BarraFormulario>
    </div>
  );
}

/** Renglón que abre una hoja de imprimir. */
function BotonImprimir({
  titulo,
  detalle,
  ...datos
}: {
  titulo: string;
  detalle: string;
} & Record<`data-${string}`, string>) {
  return (
    <button
      type="button"
      className="esquina-continua flex min-h-fila w-full items-center gap-3 rounded-grupo bg-superficie px-4 py-2 text-left"
      {...datos}
    >
      <Icono nombre="imprimir" tamano={20} className="shrink-0 text-acento" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-cuerpo font-semibold text-acento">{titulo}</span>
        <span className="text-pie break-words text-texto-secundario">{detalle}</span>
      </span>
      <Icono nombre="chevron-derecha" tamano={14} className="text-texto-terciario" />
    </button>
  );
}

/** Hora de pared de la unidad («AAAA-MM-DDTHH:MM») de un instante. */
function horaLocal(instante: string, zona: string): string {
  const d = instante ? new Date(instante) : new Date();
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: zona,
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
    <div
      role="group"
      aria-label={etiqueta}
      className="flex flex-wrap gap-2"
      data-falta={invalida && valor === null ? "" : undefined}
    >
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => alElegir(o.valor)}
          className={clases(
            "min-h-[36px] min-w-[44px] max-md:min-h-11 rounded-full px-3.5 text-subencabezado font-semibold transition-colors duration-(--duracion-rapida) active:scale-[0.97]",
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

/**
 * Renglón con un selector nativo. En el teléfono el valor elegido va completo debajo de su etiqueta
 * (da vuelta si es largo: el nombre del cirujano ya no se corta) y todo el renglón abre el selector.
 */
function FilaSelector({
  etiqueta,
  opciones,
  valor,
  invalido,
  alCambiar,
  campo,
}: {
  etiqueta: string;
  opciones: readonly { id: string; nombre: string }[];
  valor: string | null;
  invalido: boolean;
  alCambiar: (id: string | null) => void;
  campo: string;
}) {
  return (
    <FilaLista
      titulo={etiqueta}
      detalle={
        <span className="flex items-start gap-2 md:hidden" aria-hidden="true">
          <span
            className={clases(
              "min-w-0 flex-1 text-cuerpo break-words",
              invalido ? "text-rojo-texto" : valor ? "text-texto" : "text-acento",
            )}
          >
            {opciones.find((o) => o.id === valor)?.nombre ?? "Elegir"}
          </span>
          <Icono nombre="chevron-derecha" tamano={14} className="mt-1 text-texto-terciario" />
        </span>
      }
      accesorio={
        <select
          value={valor ?? ""}
          aria-label={etiqueta}
          aria-invalid={invalido || undefined}
          onChange={(e) => alCambiar(e.target.value || null)}
          data-campo={campo}
          className="min-h-[36px] max-w-[13rem] min-w-0 rounded-md bg-relleno px-2.5 text-subencabezado text-texto aria-invalid:ring-2 aria-invalid:ring-rojo max-md:absolute max-md:inset-0 max-md:size-full max-md:max-w-none max-md:text-cuerpo max-md:opacity-0 sm:max-w-[18rem]"
        >
          <option value="">Elegir</option>
          {opciones.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      }
      className="max-md:has-focus-visible:outline-2 max-md:has-focus-visible:-outline-offset-2 max-md:has-focus-visible:outline-foco"
    />
  );
}
