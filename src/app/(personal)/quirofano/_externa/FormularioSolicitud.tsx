"use client";

import { useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import {
  Aviso,
  Boton,
  FilaCampo,
  FilaLista,
  Icono,
  Interruptor,
  Lista,
  clases,
  clasesBoton,
} from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { useAdoptarValor } from "@/componentes/ui/useAdoptarValor";
import { ElegirFotoOPdf } from "@/componentes/fotos/ElegirFotoOPdf";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { RUTA_MIS_SOLICITUDES } from "@/lib/navegacion/bloques";
import { useEsTelefono } from "@/componentes/quirofano";
import { BuscadorCie } from "@/componentes/quirofano/BuscadorCie";
import {
  BarraFormulario,
  irALaPrimeraFalta,
} from "@/componentes/quirofano/formulario/BarraFormulario";
import { BuscadorProcedimiento } from "@/componentes/quirofano/BuscadorProcedimiento";
import { buscarDiagnosticoCie, buscarOperacionCie } from "@/componentes/quirofano/fuente-cie";
import { PildoraIncapacidad } from "@/componentes/quirofano/Piezas";
import "@/componentes/quirofano/quirofano.css";
import { ObservacionesJefatura } from "./ObservacionesJefatura";
import { validarAgregado } from "@/lib/dominio/agregado";
import { conTope } from "@/lib/dominio/con-tope";
import { errorComplementoDe } from "@/lib/dominio/quirofano/cie";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import { limpiarNssCaptura, pistaNssQuirofano } from "@/lib/dominio/quirofano/nss";
import { NOMBRE_INCAPACIDAD, type TipoIncapacidad } from "@/lib/dominio/quirofano/incapacidad";
import { TIPOS_SANGRE, tipoVisible, type TipoSangre } from "@/lib/dominio/quirofano/sangre";
import {
  ARCHIVOS_POR_PUNTO,
  BYTES_POR_ARCHIVO,
  MATERIAL_MAX,
  MENSAJE_ARCHIVOS,
  NOMBRE_MAX,
  cargaSolicitud,
  diasIncapacidadFormulario,
  faltaDelPunto,
  faltasPorPaso,
  PASOS_SOLICITUD,
  type PasoSolicitud,
  formularioVacio,
  telefonoDiez,
  telefonoVisible,
  puntoConFecha,
  type CargaSolicitud,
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
import { TITULO_RECORTE, modoDeRecorteQuirofano } from "@/lib/dominio/quirofano/recorte-fotos";
import { NO_SE_PUDO } from "@/lib/datos/quirofano/solicitud-externa-operaciones";
import {
  comprobarEnvioExterna,
  enviarSolicitudExterna,
} from "@/lib/servidor/quirofano/solicitud-externa";
import {
  archivoRecortado,
  elegido,
  esArchivoAdmitido,
  subirArchivoDePunto,
  type ArchivoElegido,
} from "./archivos";
import { PanelPedirMaterial } from "@/componentes/material";
import { claveDeEnvio, SIN_CONEXION } from "@/componentes/material/fuentes";
import { esViejo } from "@/lib/material/guardado";
import { cargaDePedido, type PedidoBorrador } from "@/lib/material/pedido";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { pedirMaterialDeSolicitud } from "../../_material/acciones";
import { ImprimirComprobante } from "@/componentes/quirofano/ImprimirComprobante";
import { ImprimirVale } from "../../_material/ImprimirVale";
import { fuentesDePedir } from "../../_material/fuentes";
import { Eleccion } from "./Eleccion";
import { EnvioAnterior } from "./EnvioAnterior";
import { olvidarEnvio, recordarEnvio } from "./envio-pendiente";
import { PuntoTelefono } from "./PuntoTelefono";
import { soloLeer } from "@/lib/navegacion/fila";

type Archivos = Record<PuntoProtocolo, ArchivoElegido[]>;
/** Cuántos archivos se suben a la vez al enviar. */
const SUBIDAS_A_LA_VEZ = 3;
const SIN_ARCHIVOS = (): Archivos => ({ laboratorios: [], vpo: [], vpa: [] });

/**
 * Una foto en el paso de recorte (el mismo de Piso): nueva (`indice` null) o la que ya estaba en la
 * lista y se vuelve a recortar desde su original («Recortar»).
 */
interface PorRecortar {
  punto: PuntoProtocolo;
  original: File;
  indice: number | null;
}

function soltarVistas(a: Archivos) {
  for (const k of PUNTOS_PROTOCOLO) for (const x of a[k]) if (x.vista) URL.revokeObjectURL(x.vista);
}

/** ¿La carga de ahora es de otro paciente que la del envío en duda? */
function esOtroPaciente(antes: string, ahora: CargaSolicitud): boolean {
  const p = (JSON.parse(antes) as CargaSolicitud).p_paciente;
  return p.nss !== ahora.p_paciente.nss || p.agregado !== ahora.p_paciente.agregado;
}

const PUNTO_MESES: Record<PuntoProtocolo, string> = {
  laboratorios: "laboratorios",
  vpo: "valoración preoperatoria",
  vpa: "valoración preanestésica",
};

/** La respuesta se perdió: pudo quedar o no. Repetir lo mismo va con la misma clave. */
const SIN_SABER = {
  error: "No sabemos si se envió: se cortó la conexión.",
  detalle:
    "Lo que escribiste sigue aquí. Toca «Enviar» otra vez; si ya había quedado, no se repite.",
};

interface Enviada {
  paciente: string;
  /** Archivos que no se pudieron subir (se suben después en «Mis solicitudes»). */
  sinSubir: string[];
  /** Con material: su cirugía (ya se pidió) o por qué no quedó completo (`viejo`: ya hay otro pedido y volver a pedir no lo cambia). null: no requiere. */
  material: { cirugiaId: string } | { error: string; viejo?: boolean } | null;
  solicitudId: string;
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
  esJefe,
  paso,
  alIrA,
}: {
  hoy: string;
  vigencias: VigenciasMeses;
  /** Los residentes la ven, pero no la envían. */
  puedeEnviar: boolean;
  /** La jefatura ve además quién trae cada pieza. */
  esJefe: boolean;
  /** Paso a la vista en el teléfono (en grande se ve todo el formulario). */
  paso: PasoSolicitud;
  alIrA: (p: PasoSolicitud) => void;
}) {
  const [f, setF] = useState<FormularioExterna>(formularioVacio);
  const [archivos, setArchivos] = useState<Archivos>(SIN_ARCHIVOS);
  const [intentado, setIntentado] = useState(false);
  const [enviando, setEnviando] = useState<null | "enviando" | "subiendo">(null);
  const [errorServidor, setErrorServidor] = useState<{
    error: string;
    faltas?: string[];
    detalle?: string;
  } | null>(null);
  const [enviada, setEnviada] = useState<Enviada | null>(null);
  const [avisoArchivo, setAvisoArchivo] = useState<string | null>(null);
  // Fotos por recortar, en orden: cada una pasa por el recorte al elegirla (como en Piso).
  const [cola, setCola] = useState<PorRecortar[]>([]);
  const clave = useRef<string>("");
  /** Lo que se mandó con esa clave cuando no se supo si quedó; null: no hay envío en duda. */
  const enDuda = useRef<string | null>(null);
  /** Los archivos que iban en ese envío: son de aquel paciente. */
  const archivosEnDuda = useRef<readonly ArchivoElegido[]>([]);
  // El material se arma aquí y se pide ya creada la cirugía; mientras, solo se guarda su nombre.
  const [pedido, setPedido] = useState<PedidoBorrador | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  const [reintentando, setReintentando] = useState(false);
  const claveMaterial = useRef("");
  /** Lo último en «¿Requiere material?» fue una flecha: cambia la respuesta sin abrir el panel. */
  const conFlechas = useRef(false);
  const refFaltas = useRef<HTMLDivElement>(null);

  const raiz = useRef<HTMLDivElement>(null);
  const porPaso = useMemo(() => faltasPorPaso(f, hoy, vigencias), [f, hoy, vigencias]);
  const faltas = useMemo(() => porPaso.map((x) => x.aviso), [porPaso]);
  // Teléfono: cada paso pide lo suyo; el último, además, lo que se haya quedado en otro.
  const propias = porPaso.filter((x) => x.paso === paso);
  const otroPaso = paso === 2 && !propias.length ? porPaso[0]?.paso : undefined;
  const delPaso = otroPaso === undefined ? propias : porPaso.filter((x) => x.paso === otroPaso);
  const anio = Number(hoy.slice(0, 4));

  function cambiar(cambio: (x: FormularioExterna) => FormularioExterna) {
    setF((x) => cambio(x));
    setErrorServidor(null);
  }

  function nueva() {
    setF(formularioVacio());
    soltarVistas(archivos);
    setArchivos(SIN_ARCHIVOS());
    setCola([]);
    setIntentado(false);
    setErrorServidor(null);
    setEnviada(null);
    setPedido(null);
    clave.current = "";
    enDuda.current = null;
    archivosEnDuda.current = [];
    claveMaterial.current = "";
    alIrA(0);
  }

  /** Teléfono: el botón dice qué falta y lleva ahí; con el paso completo, sigue. */
  function avanzar() {
    if (!window.matchMedia("(max-width: 767px)").matches) return void enviar();
    if (delPaso.length) {
      setIntentado(true);
      if (delPaso[0].paso !== paso) alIrA(delPaso[0].paso);
      requestAnimationFrame(() => irALaPrimeraFalta(raiz.current));
      return;
    }
    if (paso < 2) {
      setIntentado(false);
      return alIrA((paso + 1) as PasoSolicitud);
    }
    void enviar();
  }

  /**
   * El pedido completo, ya con cirugía. Si falla, la solicitud no se repite: queda con el nombre de la
   * opción 1 («Solicitado») y se reintenta con lo mismo que se eligió.
   */
  async function pedirElMaterial(solicitudId: string): Promise<Enviada["material"]> {
    if (!f.material.requiere || !pedido) return null;
    claveMaterial.current ||= claveDeEnvio();
    const r = await pedirMaterialDeSolicitud(
      solicitudId,
      cargaDePedido(pedido),
      claveMaterial.current,
    ).catch(siFallaLaAccion(SIN_CONEXION));
    return r.ok ? { cirugiaId: r.valor.cirugiaId } : { error: r.error, viejo: esViejo(r) };
  }

  /** Quita esos archivos de la lista (con su PDF y su vista). Dice si quedaba alguno. */
  function descartarArchivos(viejos: readonly ArchivoElegido[]): boolean {
    const quedaban = PUNTOS_PROTOCOLO.some((k) => archivos[k].some((a) => viejos.includes(a)));
    if (!quedaban) return false;
    const separar = (son: boolean) =>
      Object.fromEntries(
        PUNTOS_PROTOCOLO.map((k) => [k, archivos[k].filter((a) => viejos.includes(a) === son)]),
      ) as Archivos;
    soltarVistas(separar(true));
    setArchivos(separar(false));
    return true;
  }

  /** Libera el botón y deja a la vista por qué; lo escrito se queda como está. */
  function noSeEnvio(e: NonNullable<typeof errorServidor>) {
    setEnviando(null);
    setErrorServidor(e);
    requestAnimationFrame(() =>
      refFaltas.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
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
    const carga = cargaSolicitud(f);
    const firma = JSON.stringify(carga);
    setEnviando("enviando");
    setErrorServidor(null);
    // Cambió algo después de un envío en duda: con la misma clave la base regresaría el de antes
    // como si fuera este. Primero se averigua qué pasó con aquel.
    if (enDuda.current !== null && enDuda.current !== firma) {
      const c = await soloLeer(comprobarEnvioExterna, clave.current).catch(
        siFallaLaAccion(() => ({ ok: false as const, error: SIN_CONEXION().error })),
      );
      if (!c.ok) return noSeEnvio({ error: c.error });
      const quitados =
        esOtroPaciente(enDuda.current, carga) && descartarArchivos(archivosEnDuda.current);
      if (c.valor.estado === "quedo") {
        olvidarEnvio(clave.current);
        clave.current = "";
        enDuda.current = null;
        return noSeEnvio({
          error: `${c.valor.paciente} ya estaba en la cola: el primer envío sí quedó.`,
          detalle: `Quedó como lo mandaste esa vez; lo que cambiaste después no se envió. Revísalo en «Mis solicitudes». Si esta es de otro paciente, ${quitados ? "elige sus archivos (quitamos los del anterior) y " : ""}toca «Enviar» otra vez.`,
        });
      }
      if (quitados) {
        enDuda.current = null;
        return noSeEnvio({
          error: "Cambiaste de paciente: quitamos los archivos del anterior.",
          detalle: "Elige los de este, si los tienes, y toca «Enviar» otra vez.",
        });
      }
    }
    if (!clave.current) clave.current = claveDeEnvio();
    recordarEnvio(clave.current);
    const r = await enviarSolicitudExterna(carga, clave.current).catch(siFallaLaAccion(() => null));
    if (!r || (!r.ok && r.error === NO_SE_PUDO)) {
      enDuda.current = firma;
      archivosEnDuda.current = PUNTOS_PROTOCOLO.flatMap((k) => archivos[k]);
      return noSeEnvio(SIN_SABER);
    }
    if (!r.ok) {
      if (enDuda.current === null) olvidarEnvio(clave.current);
      return noSeEnvio({ error: r.error, faltas: r.faltas });
    }
    const material = await pedirElMaterial(r.valor.solicitudId);
    setEnviando("subiendo");
    const porSubir = PUNTOS_PROTOCOLO.flatMap((k) => archivos[k].map((a) => ({ k, a })));
    const errores = await conTope(porSubir, SUBIDAS_A_LA_VEZ, ({ k, a }) =>
      subirArchivoDePunto(r.valor.solicitudId, k, a.pdf),
    );
    const sinSubir = porSubir.flatMap(({ k, a }, i) =>
      errores[i] ? [`${a.nombre} (${PUNTO_MESES[k]}): ${errores[i]}`] : [],
    );
    olvidarEnvio(clave.current);
    setEnviando(null);
    setEnviada({
      paciente: f.nombre.replace(/\s+/g, " ").trim(),
      sinSubir,
      material,
      solicitudId: r.valor.solicitudId,
    });
    window.scrollTo({ top: 0 });
  }

  if (enviada) {
    const vale = enviada.material && "cirugiaId" in enviada.material ? enviada.material : null;
    return (
      <div className="flex flex-col gap-5 pb-10" data-solicitud-enviada="">
        <Aviso
          tono="exito"
          titulo={`${enviada.paciente} ya está en la cola de consulta externa`}
          anunciar="cortes"
        >
          La jefatura le da fecha. Entrégale su comprobante: si trae código, con él revisa si ya
          tiene fecha tentativa.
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
        {enviada.material && "error" in enviada.material ? (
          <Aviso
            tono="atencion"
            titulo={
              enviada.material.viejo ? "El material ya es otro" : "Falta completar el material"
            }
            anunciar="urgente"
          >
            <p>
              El paciente ya está en la cola y su material quedó solo como «{f.material.texto}».{" "}
              {enviada.material.error}
            </p>
            {enviada.material.viejo ? null : (
              <Boton
                className="mt-2"
                tamano="compacto"
                cargando={reintentando}
                onClick={async () => {
                  setReintentando(true);
                  const material = await pedirElMaterial(enviada.solicitudId);
                  setReintentando(false);
                  setEnviada((x) => x && { ...x, material });
                }}
                data-reintentar-material=""
              >
                Pedir otra vez
              </Boton>
            )}
          </Aviso>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <ImprimirComprobante
            solicitudId={enviada.solicitudId}
            disparador={
              <Boton variante="primario" icono="imprimir" data-imprimir-comprobante="">
                Imprimir comprobante
              </Boton>
            }
          />
          {vale ? (
            <ImprimirVale
              destino={vale}
              paciente={enviada.paciente}
              disparador={
                <Boton variante="gris" icono="imprimir" data-imprimir-solicitud="">
                  Imprimir solicitud
                </Boton>
              }
            />
          ) : null}
          <Boton variante="gris" onClick={nueva} icono="mas">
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
  const pistaNss = pistaNssQuirofano(f.nss);
  const diasInc = diasIncapacidadFormulario(f, hoy);

  return (
    <div
      ref={raiz}
      className="qx flex flex-col gap-7 pb-32 max-md:flex-1 max-md:gap-5 max-md:pb-0"
      data-formulario-externa=""
    >
      <nav className="qf-pasos md:hidden" aria-label="Pasos">
        {PASOS_SOLICITUD.map((nombre, i) => (
          <button
            key={nombre}
            type="button"
            aria-current={i === paso ? "step" : undefined}
            data-hecho={porPaso.some((x) => x.paso === i) ? undefined : ""}
            onClick={() => alIrA(i as PasoSolicitud)}
            data-paso={i}
          >
            {porPaso.some((x) => x.paso === i) ? null : (
              <Icono nombre="cheque" tamano={13} grosor={2.8} />
            )}
            {nombre}
          </button>
        ))}
      </nav>
      <EnvioAnterior oculto={enviando !== null || errorServidor !== null} />
      {!puedeEnviar ? (
        <Aviso tono="info" titulo="Los residentes no mandan solicitudes">
          La ves como la llenan los médicos de base; no se puede enviar.
        </Aviso>
      ) : null}

      <div className={clases("contents", paso !== 0 && "max-md:hidden")}>
        <Lista titulo="Paciente">
          <FilaCampo
            etiqueta="NSS"
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            placeholder="10 dígitos"
            value={f.nss}
            aria-invalid={marca(faltas.some((x) => x.startsWith("El NSS"))) || undefined}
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
          {(["telefono", "telefono2"] as const).map((campo, n) => (
            <FilaCampo
              key={campo}
              etiqueta={`Teléfono ${n + 1}`}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={20}
              placeholder={n ? "Opcional" : "10 dígitos"}
              value={f[campo]}
              aria-invalid={marca(!telefonoDiez(f[campo]) && !(n && !f[campo].trim())) || undefined}
              onChange={(e) => {
                const telefono = e.target.value.replace(/[^\d\s+()-]/g, "");
                cambiar((x) => ({ ...x, [campo]: telefono }));
              }}
              onBlur={() => {
                if (f[campo] !== telefonoVisible(f[campo]))
                  cambiar((x) => ({ ...x, [campo]: telefonoVisible(x[campo]) }));
              }}
              data-campo={campo}
            />
          ))}
        </Lista>
      </div>

      <div className={clases("contents", paso !== 1 && "max-md:hidden")}>
        <section className="flex flex-col gap-1.5" aria-label="Cirugía">
          <h3 className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
            Cirugía
          </h3>
          <div className="esquina-continua flex flex-col gap-5 rounded-grupo bg-superficie p-4">
            <BuscadorCie
              catalogo="cie10"
              buscar={buscarDiagnosticoCie}
              codigo={f.diagnostico.codigo}
              texto={f.diagnostico.texto}
              maxTexto={300}
              error={
                marca(!f.diagnostico.codigo)
                  ? "Búscalo y elígelo del catálogo."
                  : (intentado && errorComplementoDe("cie10", f.diagnostico)) || undefined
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
                  : (intentado && errorComplementoDe("cie9", f.operacion)) || undefined
              }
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
                falta={marca(!f.sangre.paquetes)}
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

        <Lista titulo="Material de osteosíntesis">
          <FilaLista
            titulo="¿Requiere material?"
            accesorio={
              // Con «Sí», lo que sigue es elegir cuál: el paciente nace con su material (Ángel, 23-dic). El
              // panel se abre solo con el toque; con las flechas, que solo recorren, hasta Enter o Espacio.
              <span
                className="contents"
                onPointerDown={() => (conFlechas.current = false)}
                onKeyDown={(e) => {
                  conFlechas.current = e.key.startsWith("Arrow");
                  const enSi = (e.target as HTMLInputElement).value === "si" && f.material.requiere;
                  if ((e.key === "Enter" || e.key === " ") && enSi && !pedido) {
                    e.preventDefault();
                    setPidiendo(true);
                  }
                }}
              >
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
                    if (v === "si" && !pedido && !conFlechas.current) setPidiendo(true);
                  }}
                />
              </span>
            }
          />
          {f.material.requiere ? (
            <li className="mto-pedido-externa" data-campo="material">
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
                  <Boton variante="gris" tamano="compacto" onClick={() => setPidiendo(true)}>
                    Cambiar
                  </Boton>
                </>
              ) : (
                <>
                  <span className="mto-falta" data-falta-material="">
                    Falta elegir el material
                  </span>
                  <Boton
                    variante="primario"
                    onClick={() => setPidiendo(true)}
                    data-pedir-material=""
                  >
                    Elegir material
                  </Boton>
                </>
              )}
            </li>
          ) : null}
        </Lista>

        <PanelPedirMaterial
          abierto={pidiendo}
          alCerrar={() => setPidiendo(false)}
          descripcion={[f.nombre.trim(), f.operacion.texto.trim()].filter(Boolean).join(" · ")}
          cie9={f.operacion.codigo?.codigo ?? null}
          contexto={`${f.diagnostico.texto} ${f.operacion.texto}`}
          borrador={pedido}
          fuentes={fuentesDePedir(esJefe)}
          alGuardar={async () => ({ ok: true, valor: null })}
          alGuardado={(b) => {
            setPidiendo(false);
            setPedido(b);
            claveMaterial.current = "";
            cambiar((x) => ({
              ...x,
              material: {
                ...x.material,
                texto: b.opciones[0]?.nombre.slice(0, MATERIAL_MAX) ?? "",
              },
            }));
          }}
          textoGuardar="Listo"
        />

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
                className="qf-ancha"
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
            className="qf-ancha"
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
            className="qf-ancha"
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
      </div>

      <div className={clases("contents", paso !== 2 && "max-md:hidden")}>
        <section className="flex flex-col gap-1.5" aria-label="Protocolo">
          <h3 className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
            Protocolo
            <span className="max-md:hidden"> · al poner la fecha, el estudio queda palomeado</span>
            <span className="md:hidden"> · fecha de cada estudio</span>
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
                  // Un PDF de más de 10 MB se avisa al elegirlo, no hasta enviar.
                  const pesado = fs.find(
                    (x) => x.type === "application/pdf" && x.size > BYTES_POR_ARCHIVO,
                  );
                  const admitidos = fs.filter((x) => esArchivoAdmitido(x) && x !== pesado);
                  if (pesado)
                    setAvisoArchivo(
                      `El PDF pesa ${(pesado.size / 1024 / 1024).toFixed(1)} MB y el máximo es 10 MB.`,
                    );
                  else if (admitidos.length < fs.length)
                    setAvisoArchivo("Sube un PDF o una imagen.");
                  else setAvisoArchivo(null);
                  // El PDF entra tal cual; cada foto, al recorte (sin pasarse del tope del punto).
                  const libres = ARCHIVOS_POR_PUNTO - archivos[k].length;
                  const caben = admitidos.slice(0, Math.max(0, libres));
                  const pdfs = caben.filter((x) => x.type === "application/pdf");
                  const fotos = caben.filter((x) => x.type !== "application/pdf");
                  const nuevos = pdfs.map((x) => elegido(x.name, x));
                  if (nuevos.length)
                    setArchivos((a) => ({
                      ...a,
                      [k]: [...a[k], ...nuevos],
                    }));
                  if (fotos.length)
                    setCola((c) => [
                      ...c,
                      ...fotos.map((original) => ({ punto: k, original, indice: null })),
                    ]);
                }}
                alRecortar={(i) => {
                  const original = archivos[k][i]?.original;
                  if (original) setCola([{ punto: k, original, indice: i }]);
                }}
                alQuitarArchivo={(i) =>
                  setArchivos((a) => {
                    const vista = a[k][i]?.vista;
                    if (vista) URL.revokeObjectURL(vista);
                    return { ...a, [k]: a[k].filter((_, j) => j !== i) };
                  })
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
          <RecorteDocumento
            foto={cola[0]?.original ?? null}
            titulo={cola[0] ? TITULO_RECORTE[cola[0].punto] : undefined}
            modoInicial={cola[0] ? modoDeRecorteQuirofano(cola[0].punto) : undefined}
            ladoSalida={2000}
            alUsar={(recortada) => {
              const p = cola[0];
              setCola((c) => c.slice(1));
              if (!p) return;
              const nueva = elegido(p.original.name, archivoRecortado(recortada, p.original.name), {
                original: p.original,
                vista: URL.createObjectURL(recortada),
              });
              setArchivos((a) => {
                const lista = [...a[p.punto]];
                if (p.indice !== null && lista[p.indice]) {
                  const vieja = lista[p.indice].vista;
                  if (vieja) URL.revokeObjectURL(vieja);
                  lista[p.indice] = nueva;
                } else lista.push(nueva);
                return { ...a, [p.punto]: lista.slice(0, ARCHIVOS_POR_PUNTO) };
              });
            }}
            alCancelar={() => setCola([])}
          />
          <p className="px-4 pt-1 text-pie text-texto-secundario">
            Al enviar queda registrado que tú lo declaraste completo. Vigencias: valoración
            preoperatoria {vigencias.vpo} meses, preanestésica {vigencias.vpa} meses y laboratorios{" "}
            {vigencias.laboratorios} meses (las configura la jefatura).
          </p>
        </section>
        <ObservacionesJefatura
          valor={f.observaciones}
          alCambiar={(observaciones) => cambiar((x) => ({ ...x, observaciones }))}
        />
      </div>

      <div ref={refFaltas} className={clases(!errorServidor && "max-md:hidden")}>
        {errorServidor ? (
          <Aviso tono="error" titulo={errorServidor.error} anunciar="urgente">
            {errorServidor.faltas?.length ? (
              <ul className="list-disc pl-5">
                {errorServidor.faltas.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            ) : null}
            {errorServidor.detalle}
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

      <BarraFormulario
        faltas={delPaso.map((x) => x.corto)}
        donde={otroPaso === undefined ? undefined : PASOS_SOLICITUD[otroPaso]}
        etiqueta="Enviar a la cola"
        etiquetaTelefono={paso < 2 ? "Seguir" : "Enviar a la cola"}
        variante="primario"
        alGuardar={avanzar}
        deshabilitado={!puedeEnviar}
        cargando={enviando !== null}
        textoCargando={enviando === "subiendo" ? "Subiendo archivos…" : "Enviando…"}
        datosBoton={{ "data-enviar": "" }}
      >
        {faltas.length ? (
          <>
            Falta{faltas.length === 1 ? "" : "n"} <b className="text-texto">{faltas.length}</b> cosa
            {faltas.length === 1 ? "" : "s"} para enviar
          </>
        ) : (
          <>
            <b className="text-texto">Todo completo y vigente.</b> Listo para enviar
          </>
        )}
      </BarraFormulario>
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
  falta = invalida,
}: {
  etiqueta: string;
  opciones: { valor: string; etiqueta: string }[];
  valor: string | null;
  alElegir: (v: string) => void;
  invalida?: boolean;
  /** Pendiente, para llevar ahí desde el botón del teléfono (sin marcarlo en rojo). */
  falta?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={etiqueta}
      className="flex flex-wrap gap-2"
      data-falta={falta && valor === null ? "" : undefined}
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
        className="min-h-[36px] shrink-0 rounded-md bg-relleno max-md:min-h-11 px-2.5 text-subencabezado text-texto tabular-nums aria-invalid:ring-2 aria-invalid:ring-rojo"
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
  alRecortar,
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
  /** Vuelve a abrir el recorte de una foto de la lista, desde su original. */
  alRecortar: (i: number) => void;
  alQuitarArchivo: (i: number) => void;
}) {
  const telefono = useEsTelefono();
  const campo = useRef<HTMLInputElement>(null);
  useAdoptarValor(campo, valor.fecha, (fecha) => alCambiar(puntoConFecha(fecha)));
  /** Quitar la paloma borra la fecha; ponerla lleva a la fecha, que es la que palomea. */
  function alTocarPaloma(e: MouseEvent) {
    if (valor.ok) return alCambiar(puntoConFecha(""));
    campo.current?.focus();
    // Con teclado (detail 0) la fecha se escribe: el calendario estorbaría.
    if (e.detail)
      try {
        campo.current?.showPicker?.();
      } catch {
        /* El navegador no lo permite: se escribe. */
      }
  }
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
  const elegidos = (
    <>
      {archivos.map((a, i) => {
        // La foto se nombra por su lugar (como las páginas de Piso), no por el nombre que le
        // puso la cámara; el PDF, por su nombre.
        const nombre = a.original
          ? `Foto ${archivos.slice(0, i + 1).filter((x) => x.original).length}`
          : a.nombre;
        return (
          <span
            key={`${a.nombre}-${i}`}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-relleno py-1 pr-1 pl-2.5 text-pie text-texto"
            data-archivo={punto}
          >
            {a.vista ? (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
              <img
                src={a.vista}
                alt=""
                className="-ml-1 size-6 shrink-0 rounded-[5px] bg-relleno-fuerte object-cover"
                data-vista-recorte=""
              />
            ) : (
              <Icono nombre="clip" tamano={13} className="shrink-0" />
            )}
            <span className="max-w-[14rem] min-w-0 truncate">{nombre}</span>
            {a.original ? (
              <button
                type="button"
                onClick={() => alRecortar(i)}
                aria-label={`Recortar la ${nombre.toLowerCase()}`}
                className="relative shrink-0 rounded-full px-1.5 text-pie font-semibold text-acento after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-[''] [@media(hover:hover)]:hover:bg-relleno-fuerte"
                data-recortar-archivo={punto}
              >
                Recortar
              </button>
            ) : null}
            <button
              type="button"
              aria-label={`Quitar ${a.original ? `la ${nombre.toLowerCase()}` : a.nombre}`}
              onClick={() => alQuitarArchivo(i)}
              className="relative flex size-6 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-2.5 after:content-[''] [@media(hover:hover)]:hover:bg-relleno-fuerte"
            >
              <Icono nombre="cruz" tamano={13} grosor={2.6} />
            </button>
          </span>
        );
      })}
    </>
  );
  if (telefono)
    return (
      <PuntoTelefono
        punto={punto}
        valor={valor}
        hoy={hoy}
        estado={estado}
        problema={Boolean(problema)}
        invalido={invalido}
        cabenArchivos={archivos.length < ARCHIVOS_POR_PUNTO}
        elegidos={archivos.length ? elegidos : null}
        alCambiar={alCambiar}
        alAgregarArchivos={alAgregarArchivos}
      />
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
          onClick={alTocarPaloma}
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
          ref={campo}
          type="date"
          value={valor.fecha}
          max={hoy}
          min="2000-01-01"
          aria-label={`Fecha de ${nombre.toLowerCase()}`}
          aria-invalid={(invalido && !valor.fecha) || Boolean(problema) || undefined}
          onChange={(e) => alCambiar(puntoConFecha(e.target.value))}
          data-fecha={punto}
          className="min-h-[36px] shrink-0 rounded-md bg-relleno max-md:min-h-11 px-2.5 text-subencabezado text-texto tabular-nums aria-invalid:ring-2 aria-invalid:ring-rojo"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-[38px]">
        {elegidos}
        {archivos.length < ARCHIVOS_POR_PUNTO ? (
          // Como en Piso: «Tomar foto» y «Galería» pasan por el recorte; «PDF», directo.
          <ElegirFotoOPdf
            etiqueta={`Subir ${PUNTO_MESES[punto]}`}
            data-subir={punto}
            alElegir={(fs) => alAgregarArchivos(fs)}
          />
        ) : null}
      </div>
    </li>
  );
}
