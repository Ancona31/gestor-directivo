"use client";

import { AYUDA_TIEMPO_SALA, ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { useRouter } from "next/navigation";
import { forwardRef, useEffect, useRef, useState, type FormEvent } from "react";
import { Boton, Icono, Interruptor, Notificacion, useZona } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import {
  errorComplementoDe,
  nombreDelCatalogo,
  textoParaMostrar,
  type OpcionCie,
} from "@/lib/dominio/quirofano/cie";
import {
  agregadoValido,
  DURACIONES_CORTO,
  limpiarAgregado,
  pistaAgregado,
  type PendienteColegiada,
  type ServicioDelHospital,
} from "@/lib/dominio/quirofano/colegiada/pendientes";
import {
  limpiarNssCaptura,
  nssParaGuardar,
  pistaNssQuirofano,
  validarNssQuirofano,
} from "@/lib/dominio/quirofano/nss";
import { TIPOS_SANGRE, tipoVisible, type TipoSangre } from "@/lib/dominio/quirofano/sangre";
import {
  claveDe,
  type ClaveDeGuardado,
  type DatoCambiado,
  type Visto,
} from "@/lib/dominio/guardado";
import { duracionCorta } from "@/lib/dominio/quirofano/tiempo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  buscarCie10ColegiadaAccion,
  buscarCie9ColegiadaAccion,
  sugerirProcedimientoColegiadaAccion,
} from "@/lib/servidor/quirofano/colegiada-buscadores";
import {
  anotarPendienteAccion,
  editarPendienteAccion,
  type DatosPendiente,
} from "@/lib/servidor/quirofano/colegiada-pendientes";
import {
  textosDePendiente,
  vistaDeCapturada,
  vistaDePendiente,
  vistoDeLoTocado,
  type PendienteVista,
} from "@/lib/dominio/quirofano/choque-pendiente";
import { BuscadorCie } from "../BuscadorCie";
import { useChoque } from "../useChoque";
import { CodigoYTexto } from "../CodigoYTexto";
import { estiloServicio, MarcasPendiente } from "./PiezasPendiente";
import "../quirofano.css";
import "./pendientes.css";
import { conTope } from "@/lib/navegacion/fila";

const buscarCie10ColegiadaConTope = conTope(buscarCie10ColegiadaAccion);
const buscarCie9ColegiadaConTope = conTope(buscarCie9ColegiadaAccion);

const RUTA_INICIO = "/colegiada";
const RUTA_TABLERO = "/colegiada/tablero";
const PASOS = ["Paciente", "Diagnóstico y operación", "Detalles"] as const;

interface Formulario {
  paciente: string;
  nss: string;
  agregado: string;
  edad: string;
  /** La edad la escribió a mano (ya no se recalcula del agregado). */
  edadAMano: boolean;
  /** De dónde sale el paciente (1244): de su cama o de su casa. null = sin elegir. */
  lugar: "externo" | "cama" | null;
  cama: string;
  dx: { codigo: OpcionCie | null; texto: string };
  op: { codigo: OpcionCie | null; texto: string };
  cirujano: string;
  duracion: number | null;
  material: boolean;
  materialTexto: string;
  sangre: boolean;
  paquetes: number;
  tipo: TipoSangre | null;
}

const vacio = (cirujano: string): Formulario => ({
  paciente: "",
  nss: "",
  agregado: "",
  edad: "",
  edadAMano: false,
  lugar: null,
  cama: "",
  dx: { codigo: null, texto: "" },
  op: { codigo: null, texto: "" },
  cirujano,
  duracion: null,
  material: false,
  materialTexto: "",
  sangre: false,
  paquetes: 2,
  tipo: null,
});

const deProcedencia = (v: string | null): Pick<Formulario, "lugar" | "cama"> => ({
  lugar: v === "Externo" ? "externo" : v ? "cama" : null,
  cama: v?.startsWith("Cama ") ? v.slice(5) : "",
});

/** Lo que dejó otra persona, de un dato, en el formulario (`nombres`: los del catálogo, por código). */
function loDeAhora(
  dato: keyof PendienteVista,
  ahora: unknown,
  nombres: Record<string, string> = {},
): Partial<Formulario> {
  const v = { [dato]: ahora } as unknown as PendienteVista;
  const codigo = (c: PendienteVista["diagnostico"]) => ({
    codigo: { codigo: c.codigo, descripcion: nombres[c.codigo] ?? "" },
    texto: c.texto ?? "",
  });
  switch (dato) {
    case "edad":
      return { edad: String(v.edad ?? ""), edadAMano: true };
    case "diagnostico":
      return { dx: codigo(v.diagnostico) };
    case "operacion":
      return { op: codigo(v.operacion) };
    case "material":
      return { material: v.material !== null, materialTexto: v.material ?? "" };
    case "sangre":
      return {
        sangre: !!v.sangre,
        paquetes: v.sangre?.paquetes ?? 2,
        tipo: (v.sangre?.tipo as TipoSangre | undefined) ?? null,
      };
    case "procedencia":
      return deProcedencia(v.procedencia);
    default:
      return { [dato]: ahora } as Partial<Formulario>;
  }
}

const dePendiente = (p: PendienteColegiada): Formulario => ({
  paciente: p.paciente,
  nss: p.nss,
  agregado: p.agregado,
  edad: String(p.edad),
  edadAMano: true,
  ...deProcedencia(p.procedencia),
  dx: {
    codigo: { codigo: p.diagnosticoCie10, descripcion: p.diagnosticoCatalogo },
    texto: p.diagnosticoComplemento,
  },
  op: {
    codigo: { codigo: p.procedimientoCie9, descripcion: p.procedimientoCatalogo },
    texto: p.procedimientoComplemento,
  },
  cirujano: p.cirujano,
  duracion: p.duracionMin,
  material: p.material,
  materialTexto: p.materialTexto ?? "",
  sangre: !!p.sangre,
  paquetes: p.sangre?.paquetes ?? 2,
  tipo: p.sangre?.tipo ?? null,
});

function falta(f: Formulario, paso: number, hoy: string): string {
  if (paso === 1) {
    if (f.paciente.trim().length < 3) return "Falta el nombre";
    const nss = validarNssQuirofano(f.nss);
    if (!nss.valido) return nss.motivo === "verificador" ? nss.mensaje : "Falta el NSS";
    if (!agregadoValido(f.agregado, hoy)) return "Falta el agregado";
    const e = Number(f.edad);
    if (f.edad === "" || !Number.isInteger(e) || e < 0 || e > 120) return "Falta la edad";
    if (!f.lugar) return "Falta cama o externo";
    if (f.lugar === "cama" && !f.cama.trim()) return "Falta la cama";
    return "";
  }
  if (paso === 2) {
    if (!f.dx.codigo) return "Falta elegir el diagnóstico";
    if (!f.op.codigo) return "Falta elegir la operación";
    // 1136: el complemento es obligatorio (también al editar una anotada que no lo tenía).
    return errorComplementoDe("cie10", f.dx) ?? errorComplementoDe("cie9", f.op) ?? "";
  }
  if (!f.cirujano.trim()) return "Falta el cirujano";
  if (!f.duracion) return "Falta la duración";
  if (f.material && !f.materialTexto.trim()) return "Falta decir qué material";
  if (f.sangre && !f.tipo) return "Falta el tipo de sangre";
  return "";
}

function aDatos(f: Formulario): DatosPendiente {
  return {
    paciente: f.paciente.trim(),
    nss: nssParaGuardar(f.nss) ?? f.nss,
    agregado: f.agregado,
    edad: f.edad === "" ? null : Number(f.edad),
    diagnosticoCie10: f.dx.codigo?.codigo ?? "",
    // Solo el complemento del médico (obligatorio): el nombre del catálogo no se copia.
    diagnostico: f.dx.texto.trim(),
    procedimientoCie9: f.op.codigo?.codigo ?? "",
    procedimiento: f.op.texto.trim(),
    cirujano: f.cirujano.trim(),
    duracionMin: f.duracion ?? 0,
    material: f.material,
    materialTexto: f.material ? f.materialTexto.trim() : "",
    sangre: f.sangre ? { paquetes: f.paquetes, tipo: f.tipo ?? "sin_tipificar" } : null,
    procedencia: f.lugar === "externo" ? "Externo" : f.cama.trim() ? `Cama ${f.cama.trim()}` : null,
  };
}

/** Lo recién anotado, para el resumen de «Anotada» (sin volver a leer). */
function vistaPrevia(f: Formulario, id: string): PendienteColegiada {
  const d = aDatos(f);
  return {
    id,
    version: 1,
    servicioHospitalId: "",
    paciente: d.paciente,
    nss: d.nss,
    agregado: d.agregado,
    edad: d.edad ?? 0,
    diagnosticoCie10: d.diagnosticoCie10,
    diagnosticoCatalogo: f.dx.codigo ? nombreDelCatalogo(f.dx.codigo) : "",
    diagnosticoComplemento: d.diagnostico,
    diagnostico: textoParaMostrar(d.diagnostico, f.dx.codigo ? nombreDelCatalogo(f.dx.codigo) : ""),
    procedimientoCie9: d.procedimientoCie9,
    procedimientoCatalogo: f.op.codigo ? nombreDelCatalogo(f.op.codigo) : "",
    procedimientoComplemento: d.procedimiento,
    procedimiento: textoParaMostrar(
      d.procedimiento,
      f.op.codigo ? nombreDelCatalogo(f.op.codigo) : "",
    ),
    cirujano: d.cirujano,
    duracionMin: d.duracionMin,
    material: d.material,
    materialTexto: d.materialTexto || null,
    sangre: d.sangre ? { paquetes: d.sangre.paquetes, tipo: d.sangre.tipo as TipoSangre } : null,
    procedencia: d.procedencia ?? null,
    solicitada: false,
    dias: 0,
    anotadaEn: "",
    anotadaPor: null,
  };
}

/**
 * «Anotar cirugía» del médico de la colegiada (E4K; maqueta aceptada el 17-dic-2026): un embudo de
 * tres pasos SIN fecha con los campos del formulario corto (paciente con NSS de 10 dígitos y el
 * agregado que calcula la edad, como el ingreso de Piso; diagnóstico CIE-10 y operación CIE-9 con
 * los buscadores de siempre y su «Complemento»; cirujano, duración, material y sangre). Al guardar,
 * «Anotada» con «Anotar otra» (conserva el cirujano), «Ir a la mesa» y «Volver al inicio». El
 * mismo embudo edita.
 */
export function EmbudoPendiente({
  servicio,
  hoy,
  cirujanoInicial,
  cirujanos,
  anotadasHoy: anotadasInicial,
  pendientesInicial,
  editar,
}: {
  servicio: ServicioDelHospital | null;
  hoy: string;
  /** El nombre del médico: el cirujano de entrada. */
  cirujanoInicial: string;
  /** Cirujanos de un toque (él y los de las pendientes de su servicio). */
  cirujanos: readonly string[];
  anotadasHoy: number;
  pendientesInicial: number;
  editar?: PendienteColegiada | null;
}) {
  const router = useRouter();
  const editando = !!editar;
  const [f, setF] = useState<Formulario>(() =>
    editar ? dePendiente(editar) : vacio(cirujanoInicial),
  );
  // Cómo se veía al abrir: al guardar solo va lo que se tocó.
  const [visto, setVisto] = useState(() => (editar ? vistaDePendiente(editar) : null));
  const choque = useChoque(useZona());
  const [paso, setPaso] = useState(1);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<PendienteColegiada | null>(null);
  const [anotadas, setAnotadas] = useState(anotadasInicial);
  const [total, setTotal] = useState(pendientesInicial);
  const [aviso, setAviso] = useState<{ titulo: string; n: number } | null>(null);
  const clave = useRef<ClaveDeGuardado | null>(null);
  const primerCampo = useRef<HTMLTextAreaElement>(null);
  const cambiar = (x: Partial<Formulario>) => setF((v) => ({ ...v, ...x }));
  const faltaTxt = falta(f, paso, hoy);
  const pistaN = pistaNssQuirofano(f.nss);
  const pistaA = pistaAgregado(f.agregado, hoy);
  const edadDelAgregado = !f.edadAMano && pistaA.edad !== null;

  // Next 16 conserva la pantalla oculta al irse: al volver, el embudo empieza en limpio.
  useEffect(
    () => () => {
      clave.current = null;
      setF(editar ? dePendiente(editar) : vacio(cirujanoInicial));
      setVisto(editar ? vistaDePendiente(editar) : null);
      setPaso(1);
      setListo(null);
      setError(null);
    },
    [editar, cirujanoInicial],
  );
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [paso, listo]);

  const guardarCambios = (p: PendienteColegiada) => {
    let escrito = f;
    let alAbrir = visto ?? vistaDePendiente(p);
    const tocado = () => vistoDeLoTocado(alAbrir, vistaDeCapturada(aDatos(escrito)));
    const paso = () => {
      const datos = aDatos(escrito);
      return {
        envio: [p.id, datos],
        lanzar: (v: Visto<Partial<PendienteVista>>, clave: string) =>
          editarPendienteAccion(p.id, datos, p.version, { visto: v, clave }).catch(
            fallaDeAccionCallada,
          ),
        textos: (
          c: DatoCambiado,
          v: Visto<Partial<PendienteVista>>,
          nombres?: Record<string, string>,
        ) => textosDePendiente(c, vistaDeCapturada(datos), v, p.paciente, nombres),
      };
    };
    return choque.guardar({
      ...paso(),
      visto: tocado(),
      // Ese dato queda como está ahora; lo demás que se escribió se guarda.
      alDejar: ({ dato, ahora }, nombres) => {
        const queda = loDeAhora(dato as keyof PendienteVista, ahora, nombres);
        escrito = { ...escrito, ...queda };
        alAbrir = { ...alAbrir, [dato]: ahora };
        cambiar(queda);
        setVisto(alAbrir);
        return Object.keys(tocado()).length ? paso() : null;
      },
    });
  };

  const anotar = (datos: DatosPendiente) => {
    // La misma mientras se reintente lo mismo; si cambia lo escrito, es otra anotación.
    clave.current = claveDe(clave.current, datos, () => crypto.randomUUID());
    return anotarPendienteAccion({ datos, clave: clave.current.clave }).catch(fallaDeAccionCallada);
  };

  const guardar = async () => {
    setOcupado(true);
    setError(null);
    const r = editar ? await guardarCambios(editar) : await anotar(aDatos(f));
    setOcupado(false);
    if (!r) return setError("No se pudo. Vuelve a intentarlo.");
    // Con la X, todo sigue escrito; si se dejó lo de la otra persona y no falta nada por guardar, se sale igual.
    const dejado = "dejo" in r && r.dejo;
    if (!r.ok && !dejado) return "choque" in r && r.choque ? undefined : setError(r.mensaje);
    if (editar) {
      router.push(RUTA_INICIO);
      router.refresh();
      return;
    }
    setAnotadas((n) => n + 1);
    setTotal((n) => n + 1);
    setListo(vistaPrevia(f, "id" in r ? String(r.id) : ""));
  };

  const siguiente = (e: FormEvent) => {
    e.preventDefault();
    if (faltaTxt || ocupado) return;
    if (paso < 3) {
      setPaso(paso + 1);
      return;
    }
    void guardar();
  };

  const anotarOtra = () => {
    const cirujano = f.cirujano;
    clave.current = null;
    setF(vacio(cirujano));
    setPaso(1);
    setListo(null);
    setAviso({ titulo: `Se conserva el cirujano: ${cirujano}`, n: Date.now() });
    window.setTimeout(() => primerCampo.current?.focus({ preventScroll: true }), 60);
  };

  const opcionesCirujano = [...new Set([cirujanoInicial, ...cirujanos].filter(Boolean))].slice(
    0,
    4,
  );

  if (listo)
    return (
      <div className="qx qp-emb" data-embudo-listo="" style={estiloServicio(servicio)}>
        <div className="qp-listo">
          <div className="qp-ok" aria-hidden="true">
            <Icono nombre="cheque" tamano={32} grosor={2.6} />
          </div>
          <h2>Anotada</h2>
          <p>Después le apartas un espacio en la mesa de la colegiada.</p>
          <div className="qp-sec">
            <div className="qp-pend" style={{ paddingRight: 16 }}>
              <div className="qp-cp">
                <span className="qp-nom">
                  {listo.paciente} <span>{listo.edad} años</span>
                </span>
                <span className="qp-dx">
                  <CodigoYTexto codigo={listo.diagnosticoCie10} texto={listo.diagnostico} /> ·{" "}
                  <CodigoYTexto codigo={listo.procedimientoCie9} texto={listo.procedimiento} />
                </span>
                <MarcasPendiente p={listo} conDias={false} />
              </div>
            </div>
          </div>
          <p style={{ fontSize: 14 }} data-total-pendientes={total}>
            Tienes <b>{total}</b> {total === 1 ? "cirugía pendiente" : "cirugías pendientes"} de
            programar.
          </p>
          <div className="qp-bts">
            <Boton ancho="completo" onClick={anotarOtra} data-anotar-otra="">
              <Icono nombre="mas" tamano={18} />
              Anotar otra
            </Boton>
            <Boton
              ancho="completo"
              variante="gris"
              onClick={() => router.push(RUTA_TABLERO)}
              data-ir-tablero=""
            >
              <Icono nombre="columnas" tamano={18} />
              Ir a la mesa
            </Boton>
          </div>
          <EnlaceTransicion
            href={RUTA_INICIO}
            transicion="volver"
            className="p-2 text-cuerpo font-semibold text-acento"
            onClick={() => router.refresh()}
          >
            Volver al inicio
          </EnlaceTransicion>
        </div>
        {aviso ? (
          <Notificacion
            key={aviso.n}
            visible
            alCerrar={() => setAviso(null)}
            titulo={aviso.titulo}
            icono="exito"
            tono="verde"
            duracion={3200}
          />
        ) : null}
      </div>
    );

  return (
    <form
      className="qx qp-emb"
      data-embudo-pendiente=""
      data-paso={paso}
      onSubmit={siguiente}
      noValidate
      style={estiloServicio(servicio)}
    >
      <EnlaceTransicion href={RUTA_INICIO} transicion="volver" className="qp-volver">
        <Icono nombre="chevron-derecha" tamano={18} className="rotate-180" />
        Inicio
      </EnlaceTransicion>
      <h1>{editando ? "Editar cirugía" : "Anotar cirugía"}</h1>
      {editando ? null : (
        <div className="qp-guia">
          <Icono nombre="info" tamano={18} />
          <span>
            <b>Anota tu cirugía aquí.</b> No lleva fecha: después le apartas un espacio en la mesa
            de la colegiada.
          </span>
        </div>
      )}
      <div className="qp-linea">
        {servicio ? (
          <span className="qp-svc">
            <i aria-hidden="true" />
            {servicio.nombre}
          </span>
        ) : (
          <span />
        )}
        {anotadas && !editando ? (
          <span className="qp-svc" data-anotadas-hoy={anotadas}>
            Llevas {anotadas} {anotadas === 1 ? "anotada" : "anotadas"} hoy
          </span>
        ) : null}
      </div>
      <div className="qp-stp" aria-label={`Paso ${paso} de 3`}>
        {PASOS.map((t, i) => (
          <div key={t} data-estado={i + 1 === paso ? "actual" : i + 1 < paso ? "hecho" : undefined}>
            {i + 1}. {t}
          </div>
        ))}
      </div>

      {paso === 1 ? (
        <>
          <div className="qp-gt">Paciente</div>
          <div className="qp-grp">
            <div className="qp-campo">
              <label className="qp-k" htmlFor="qp-nombre">
                Nombre completo
              </label>
              <CampoLargo
                id="qp-nombre"
                ref={primerCampo}
                maxLength={120}
                placeholder="Nombre y apellidos"
                value={f.paciente}
                alCambiar={(paciente) => cambiar({ paciente })}
              />
            </div>
            <div className="qp-dos">
              <div className="qp-campo">
                <label className="qp-k" htmlFor="qp-nss">
                  NSS <small>10 dígitos</small>
                </label>
                <input
                  id="qp-nss"
                  className="qp-inp tabular-nums"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={11}
                  placeholder="0000000000"
                  value={f.nss}
                  aria-describedby="qp-nss-pista"
                  aria-invalid={pistaN.tono === "error" || undefined}
                  onChange={(e) => cambiar({ nss: limpiarNssCaptura(e.target.value) })}
                />
                <div className="qp-msg" id="qp-nss-pista" data-tono={pistaN.tono ?? undefined}>
                  {pistaN.tono === "ok" ? <Icono nombre="cheque" tamano={15} /> : null}
                  {pistaN.texto}
                </div>
              </div>
              <div className="qp-campo">
                <label className="qp-k" htmlFor="qp-agregado">
                  Agregado
                </label>
                <input
                  id="qp-agregado"
                  className="qp-inp"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={10}
                  placeholder="1F1990OR"
                  value={f.agregado}
                  aria-invalid={pistaA.tono === "error" || undefined}
                  aria-describedby="qp-agregado-pista"
                  onChange={(e) => {
                    const agregado = limpiarAgregado(e.target.value);
                    const p = pistaAgregado(agregado, hoy);
                    setF((v) => ({
                      ...v,
                      agregado,
                      edadAMano: false,
                      edad: p.edad !== null ? String(p.edad) : v.edadAMano ? v.edad : "",
                    }));
                  }}
                />
                <div
                  className="qp-msg"
                  id="qp-agregado-pista"
                  data-tono={pistaA.tono ?? undefined}
                  data-pista-agregado=""
                >
                  {pistaA.tono === "ok" ? (
                    <Icono nombre="cheque" tamano={15} />
                  ) : pistaA.tono === "error" ? (
                    <Icono nombre="atencion" tamano={15} />
                  ) : null}
                  {pistaA.texto ?? (f.agregado ? null : "Así: dígito, sexo, año, régimen")}
                </div>
              </div>
            </div>
            <div className="qp-campo">
              <label className="qp-k" htmlFor="qp-edad">
                Edad {edadDelAgregado ? <small>calculada del agregado</small> : null}
              </label>
              <div className="qp-edad">
                <input
                  id="qp-edad"
                  className="qp-inp"
                  inputMode="numeric"
                  maxLength={3}
                  value={f.edad}
                  onChange={(e) =>
                    cambiar({ edad: e.target.value.replace(/\D/g, ""), edadAMano: true })
                  }
                />
                {edadDelAgregado ? (
                  <span className="qp-msg" data-tono="ok">
                    <Icono nombre="cheque" tamano={15} />
                    {f.edad} años
                  </span>
                ) : null}
              </div>
            </div>
            <div className="qp-campo">
              <span className="qp-k">Cama o externo</span>
              <div className="qp-quick" role="group" aria-label="Cama o externo">
                <button
                  type="button"
                  aria-pressed={f.lugar === "externo"}
                  onClick={() => cambiar({ lugar: "externo" })}
                >
                  Externo
                </button>
                <button
                  type="button"
                  aria-pressed={f.lugar === "cama"}
                  onClick={() => cambiar({ lugar: "cama" })}
                >
                  En cama
                </button>
              </div>
              {f.lugar === "cama" ? (
                <input
                  className="qp-inp"
                  aria-label="Número de cama"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoFocus={!f.cama}
                  maxLength={20}
                  placeholder="218"
                  value={f.cama}
                  onChange={(e) => cambiar({ cama: e.target.value })}
                />
              ) : null}
            </div>
          </div>
        </>
      ) : null}

      {paso === 2 ? (
        <>
          <div className="qp-gt">Diagnóstico</div>
          <div className="qp-grp">
            <div className="qp-campo">
              <BuscadorCie
                catalogo="cie10"
                buscar={buscarCie10ColegiadaConTope}
                codigo={f.dx.codigo}
                texto={f.dx.texto}
                alCambiar={(dx) => cambiar({ dx })}
                maxTexto={300}
                autoFocus={!f.dx.codigo}
              />
            </div>
          </div>
          <div className="qp-gt">Operación</div>
          <div className="qp-grp">
            <div className="qp-campo">
              <BuscadorCie
                catalogo="cie9"
                buscar={buscarCie9ColegiadaConTope}
                sugerir={sugerirProcedimientoColegiadaAccion}
                diagnostico={{ codigo: f.dx.codigo?.codigo, texto: f.dx.texto }}
                codigo={f.op.codigo}
                texto={f.op.texto}
                alCambiar={(op) => cambiar({ op })}
              />
            </div>
          </div>
        </>
      ) : null}

      {paso === 3 ? (
        <>
          <div className="qp-gt">Cirugía</div>
          <div className="qp-grp">
            <div className="qp-campo">
              <label className="qp-k" htmlFor="qp-cirujano">
                Cirujano
              </label>
              <CampoLargo
                id="qp-cirujano"
                maxLength={120}
                value={f.cirujano}
                alCambiar={(cirujano) => cambiar({ cirujano })}
              />
              {opcionesCirujano.length > 1 ? (
                <div className="qp-quick" role="group" aria-label="Cirujanos">
                  {opcionesCirujano.map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={f.cirujano === n}
                      onClick={() => cambiar({ cirujano: n })}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="qp-campo">
              <span className="qp-k">
                {ETIQUETA_TIEMPO_SALA}
                <small>{AYUDA_TIEMPO_SALA}</small>
              </span>
              <div className="qp-quick" role="group" aria-label={ETIQUETA_TIEMPO_SALA}>
                {DURACIONES_CORTO.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={f.duracion === d}
                    onClick={() => cambiar({ duracion: d })}
                  >
                    {duracionCorta(d)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="qp-gt">Material y sangre</div>
          <div className="qp-grp">
            <div className="qp-sw">
              <Interruptor
                className="w-full"
                etiqueta="Requiere material"
                checked={f.material}
                onChange={(e) => cambiar({ material: e.target.checked })}
              />
            </div>
            {f.material ? (
              <div className="qp-campo">
                <label className="qp-k" htmlFor="qp-material">
                  ¿Cuál?
                </label>
                <CampoLargo
                  id="qp-material"
                  maxLength={300}
                  placeholder="Por ejemplo: fibra láser 365 µm"
                  value={f.materialTexto}
                  alCambiar={(materialTexto) => cambiar({ materialTexto })}
                />
              </div>
            ) : null}
            <div className="qp-sw">
              <Interruptor
                className="w-full"
                etiqueta="Requiere sangre"
                checked={f.sangre}
                onChange={(e) => cambiar({ sangre: e.target.checked })}
              />
            </div>
            {f.sangre ? (
              <div className="qp-campo">
                <span className="qp-k">Paquetes</span>
                <div className="qp-quick" role="group" aria-label="Paquetes">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={f.paquetes === n}
                      onClick={() => cambiar({ paquetes: n })}
                    >
                      {n}
                    </button>
                  ))}
                  <select
                    aria-label="Otro número de paquetes"
                    value={f.paquetes > 4 ? f.paquetes : ""}
                    onChange={(e) =>
                      e.target.value && cambiar({ paquetes: Number(e.target.value) })
                    }
                  >
                    <option value="">Otro</option>
                    {[5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
                <span className="qp-k">
                  Tipo <small>Si no se sabe, «Sin tipificar» queda como pendiente</small>
                </span>
                <div className="qp-quick" role="group" aria-label="Tipo de sangre">
                  {TIPOS_SANGRE.map((x) => (
                    <button
                      key={x}
                      type="button"
                      aria-pressed={f.tipo === x}
                      onClick={() => cambiar({ tipo: x })}
                    >
                      {tipoVisible(x)}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={f.tipo === "sin_tipificar"}
                    onClick={() => cambiar({ tipo: "sin_tipificar" })}
                  >
                    Sin tipificar
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      {error ? (
        <p className="qp-av" data-tono="mal" role="alert">
          <Icono nombre="atencion" tamano={16} />
          {error}
        </p>
      ) : null}

      {choque.tarjeta}
      <div className="qp-pie">
        <Boton
          type="button"
          variante="gris"
          onClick={() => (paso === 1 ? router.push(RUTA_INICIO) : setPaso(paso - 1))}
        >
          {paso === 1 ? "Cancelar" : "Atrás"}
        </Boton>
        <span className="qp-gap" />
        <span className="qp-falta" aria-live="polite" data-falta="">
          {faltaTxt}
        </span>
        <Boton type="submit" disabled={!!faltaTxt} cargando={ocupado} data-siguiente="">
          {paso < 3 ? "Siguiente" : editando ? "Guardar cambios" : "Guardar"}
        </Boton>
      </div>
    </form>
  );
}

/**
 * Un campo de texto de un renglón que crece hacia abajo con el texto (un nombre largo nunca se
 * corta a 390 px). Enter no hace salto de línea: avanza, como en una casilla.
 */
const CampoLargo = forwardRef<
  HTMLTextAreaElement,
  {
    id: string;
    value: string;
    maxLength: number;
    placeholder?: string;
    alCambiar: (v: string) => void;
  }
>(function CampoLargo({ id, value, maxLength, placeholder, alCambiar }, ref) {
  return (
    <textarea
      id={id}
      ref={ref}
      className="qp-inp qp-inp-largo"
      rows={1}
      autoComplete="off"
      maxLength={maxLength}
      placeholder={placeholder}
      value={value}
      onChange={(e) => alCambiar(e.target.value.replace(/\s*\n\s*/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }
      }}
    />
  );
});
