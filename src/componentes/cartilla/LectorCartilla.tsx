"use client";

/**
 * Pieza del embudo de ingreso: foto de la cartilla → "Revisa lo que se leyó" → datos
 * confirmados (nombre, NSS, agregado). El usuario SIEMPRE revisa y confirma; "Escribir a mano"
 * está siempre a la vista. Solo compone componentes de src/componentes/ui/.
 *
 * Lo dudoso se marca de forma discreta (ícono y texto ámbar bajo el campo, sin rojo ni
 * animación: docs/decisiones/2026-11-29-jerarquia-visual.md). La cámara se abre con el selector
 * nativo (<input capture>), sin getUserMedia.
 */
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Aviso, BarraProgreso, Boton, Campo, Icono, Tarjeta } from "@/componentes/ui";
import {
  preparacionLocal,
  type EtapaLectura,
  type FuncionLeer,
  type RespuestaLectura,
} from "@/lib/cartilla/cliente";
import { avanzarPorcentaje, type EstadoPreparacion } from "@/lib/cartilla/ocr/preparacion";
import type {
  CampoCartilla,
  DatosConfirmadosCartilla,
  ResultadoCartilla,
} from "@/lib/cartilla/tipos";
import { validarAgregado } from "@/lib/dominio/agregado";
import { validarNss } from "@/lib/dominio/nss";
import { useOcupacion } from "@/lib/navegacion/useOcupacion";

export interface PropsLectorCartilla {
  /** Cómo leer la foto; null si no hay lector (solo "Escribir a mano"). */
  leer: FuncionLeer | null;
  /** Se llama al tocar "Tomar foto" (p. ej. para empezar a bajar el lector local). */
  alAbrirCamara?: () => void;
  onConfirmar: (datos: DatosConfirmadosCartilla) => void;
  onEscribirAMano: () => void;
}

type Estado =
  | { fase: "inicio" }
  | { fase: "leyendo"; etapa: EtapaLectura }
  | { fase: "error"; respuesta: Extract<RespuestaLectura, { ok: false }> }
  | { fase: "revisar"; resultado: ResultadoCartilla };

/** Textos de la primera descarga del lector (iguales en la pieza y en el embudo). */
export const TEXTOS_CONFIGURANDO = {
  titulo: "Configurando el lector",
  detalle: "Solo la primera vez · unos segundos",
  errorTitulo: "No se pudo descargar el lector",
  error: "Revisa la conexión e intenta otra vez, o escribe los datos a mano.",
} as const;

/** Etapa visible de la lectura: "configurando" solo cuando de verdad se descarga el lector. */
export type EtapaVisible = EtapaLectura | "configurando";

/**
 * Porcentaje mostrado de la primera descarga: sigue los bytes reales y, mientras el motor
 * arranca, avanza estimado sin retroceder, sin quedarse quieto más de ~2 s y sin llegar a 100 %
 * antes de estar listo (avanzarPorcentaje).
 */
function usePorcentajeSuave(estado: EstadoPreparacion | null): number {
  const [mostrado, setMostrado] = useState(0);
  const quieto = useRef({ valor: 0, desde: 0 });
  const fraccion = estado?.fase === "preparando" ? estado.fraccion : 0;
  const lista = estado?.fase === "lista";
  const activo = estado?.fase === "preparando";
  useEffect(() => {
    if (!activo && !lista) return;
    const paso = () =>
      setMostrado((m) => {
        const ahora = performance.now();
        if (quieto.current.valor !== m) quieto.current = { valor: m, desde: ahora };
        return avanzarPorcentaje(m, fraccion, ahora - quieto.current.desde, lista);
      });
    paso();
    if (lista) return;
    const t = window.setInterval(paso, 400);
    return () => window.clearInterval(t);
  }, [fraccion, lista, activo]);
  return mostrado;
}

/**
 * Lectura de una foto de cartilla con el lector elegido (local por omisión), reutilizable: la usa
 * esta pieza y el embudo de ingreso real. Devuelve el <input capture> oculto que hay que montar,
 * `abrir()` para la cámara, la etapa en curso, `cancelar()` y, durante la primera descarga del
 * lector, el porcentaje (`porcentaje`), el fallo (`falloDescarga`) y `reintentar()`.
 */
export function useLecturaDeCartilla(
  leer: FuncionLeer | null,
  alLeer: (respuesta: RespuestaLectura) => void,
) {
  const entrada = useRef<HTMLInputElement>(null);
  const cancelador = useRef<AbortController | null>(null);
  const pendiente = useRef<Blob | null>(null);
  const [etapa, setEtapa] = useState<EtapaVisible | null>(null);
  const [preparacion, setPreparacion] = useState<EstadoPreparacion | null>(null);
  // Leyendo la foto (o bajando el lector): la app no se recarga sola por versión nueva.
  useOcupacion("captura", etapa !== null);
  const alLeerRef = useRef(alLeer);
  useEffect(() => {
    alLeerRef.current = alLeer;
  });
  useEffect(() => () => cancelador.current?.abort(), []);
  const porcentaje = usePorcentajeSuave(preparacion);

  const leerAhora = async (archivo: Blob, control: AbortController) => {
    if (!leer) return;
    setEtapa("leyendo");
    const respuesta = await leer(archivo, {
      senal: control.signal,
      alProgresar: (x) => setEtapa((s) => (s !== null && s !== x ? x : s)),
    });
    if (control.signal.aborted) return;
    setEtapa(null);
    setPreparacion(null);
    pendiente.current = null;
    alLeerRef.current(respuesta);
  };

  /** Prepara el motor local (si hace falta) y luego lee la foto pendiente. */
  const continuar = async (control: AbortController) => {
    const archivo = pendiente.current;
    if (!archivo || !leer) return;
    if (leer.motorLocal) {
      const prep = await preparacionLocal(leer.motorLocal);
      if (control.signal.aborted) return;
      if (prep.estado.fase !== "lista") {
        const quitar = prep.suscribir((e) => {
          if (control.signal.aborted) return;
          setPreparacion(e);
          // Solo se anuncia "Configurando" si de verdad se baja algo (no con la caché llena).
          if (e.fase === "preparando" && e.descargando) setEtapa("configurando");
          if (e.fase === "error") setEtapa("configurando");
        });
        setPreparacion(prep.estado);
        if (prep.estado.fase === "preparando" && prep.estado.descargando) setEtapa("configurando");
        else setEtapa("leyendo");
        try {
          await prep.obtener();
        } catch {
          quitar();
          return; // queda el fallo a la vista con "Reintentar" y "Escribir a mano"
        }
        quitar();
        if (control.signal.aborted) return;
        setPreparacion({ fase: "lista" });
      }
    }
    await leerAhora(archivo, control);
  };

  const alElegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = ""; // permite volver a elegir la misma foto
    if (!archivo || !leer) return;
    cancelador.current?.abort();
    const control = new AbortController();
    cancelador.current = control;
    pendiente.current = archivo;
    await continuar(control);
  };

  const selector = (
    <input
      ref={entrada}
      type="file"
      accept="image/*"
      capture="environment"
      className="sr-only"
      tabIndex={-1}
      aria-label="Foto de la cartilla"
      data-prueba="entrada-cartilla"
      onChange={alElegir}
    />
  );
  return {
    selector,
    etapa,
    /** 0–100 durante "configurando". */
    porcentaje,
    /** Mensaje si falló la primera descarga del lector (con `reintentar`). */
    falloDescarga:
      etapa === "configurando" && preparacion?.fase === "error" ? TEXTOS_CONFIGURANDO.error : null,
    reintentar: () => {
      cancelador.current?.abort();
      const control = new AbortController();
      cancelador.current = control;
      setPreparacion({ fase: "preparando", fraccion: 0, descargando: true });
      void continuar(control);
    },
    abrir: () => entrada.current?.click(),
    cancelar: () => {
      cancelador.current?.abort();
      pendiente.current = null;
      setEtapa(null);
      setPreparacion(null);
    },
  };
}

/**
 * Pantalla "Configurando el lector" (primera descarga): barra con porcentaje real, una línea de
 * texto y "Escribir a mano" siempre visible; si falla, mensaje claro con "Reintentar".
 */
export function ConfigurandoLector({
  porcentaje,
  fallo,
  onReintentar,
  botonAMano,
}: {
  porcentaje: number;
  fallo: string | null;
  onReintentar: () => void;
  botonAMano: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4" data-prueba="configurando-lector">
      {fallo ? (
        <Aviso
          tono="atencion"
          titulo={TEXTOS_CONFIGURANDO.errorTitulo}
          anunciar="cortes"
          accion={
            <Boton variante="tintado" tamano="compacto" onClick={onReintentar}>
              Reintentar
            </Boton>
          }
        >
          {fallo}
        </Aviso>
      ) : (
        <Tarjeta titulo={TEXTOS_CONFIGURANDO.titulo}>
          <div className="flex flex-col gap-2" role="status">
            <BarraProgreso valor={porcentaje} etiqueta={TEXTOS_CONFIGURANDO.titulo} />
            <p className="text-pie text-texto-secundario">{TEXTOS_CONFIGURANDO.detalle}</p>
          </div>
        </Tarjeta>
      )}
      {botonAMano}
    </div>
  );
}

/** Motivo breve de un campo leído que hay que revisar (null si es seguro). */
export function motivoDeCampo(campo: CampoCartilla): string | null {
  if (campo.confianza === "segura") return null;
  return campo.confianza === "no_leida"
    ? `${campo.motivos[0] ?? "No se leyó."} Escríbelo.`
    : (campo.motivos[0] ?? "Revisa este dato.");
}

export function LectorCartilla({
  leer,
  alAbrirCamara,
  onConfirmar,
  onEscribirAMano,
}: PropsLectorCartilla) {
  const [estado, setEstado] = useState<Estado>({ fase: "inicio" });
  const lectura = useLecturaDeCartilla(leer, (respuesta) =>
    setEstado(
      respuesta.ok
        ? { fase: "revisar", resultado: respuesta.resultado }
        : { fase: "error", respuesta },
    ),
  );
  const selector = lectura.selector;
  const enCurso = lectura.etapa;
  const visible: Estado =
    enCurso && enCurso !== "configurando" ? { fase: "leyendo", etapa: enCurso } : estado;

  const abrirCamara = () => {
    alAbrirCamara?.();
    lectura.abrir();
  };

  const escribirAMano = () => {
    lectura.cancelar();
    onEscribirAMano();
  };

  const botonAMano = (
    <Boton variante="plano" ancho="completo" icono="lapiz" onClick={escribirAMano}>
      Escribir a mano
    </Boton>
  );

  if (enCurso === "configurando") {
    return (
      <>
        {selector}
        <ConfigurandoLector
          porcentaje={lectura.porcentaje}
          fallo={lectura.falloDescarga}
          onReintentar={lectura.reintentar}
          botonAMano={botonAMano}
        />
      </>
    );
  }

  if (visible.fase === "revisar") {
    return (
      <RevisarLectura
        resultado={visible.resultado}
        onConfirmar={onConfirmar}
        onOtraFoto={abrirCamara}
        selector={selector}
        botonAMano={botonAMano}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {selector}
      {visible.fase === "error" ? (
        <Aviso tono="atencion" titulo="No se pudo leer" anunciar="cortes">
          {visible.respuesta.mensaje}
        </Aviso>
      ) : null}
      {leer ? (
        <Boton
          tamano="grande"
          ancho="completo"
          icono="documento"
          onClick={abrirCamara}
          cargando={visible.fase === "leyendo"}
          textoCargando={
            visible.fase === "leyendo" && visible.etapa === "preparando"
              ? "Preparando el lector…"
              : "Leyendo…"
          }
        >
          {visible.fase === "error" ? "Tomar otra foto" : "Tomar foto de la cartilla"}
        </Boton>
      ) : null}
      {visible.fase === "leyendo" ? (
        <p role="status" className="px-1 text-center text-pie text-texto-secundario">
          {visible.etapa === "preparando"
            ? "La primera vez se descarga el lector; después es inmediato."
            : "Leyendo nombre, NSS y agregado…"}
        </p>
      ) : leer ? (
        <p className="px-1 text-center text-pie text-texto-secundario">
          De frente, con luz y la hoja completa. Solo se leen nombre, NSS y agregado.
        </p>
      ) : null}
      {botonAMano}
    </div>
  );
}

/** Ayuda bajo un campo leído: motivo de la duda (ámbar, discreto) o la corrección hecha. */
function AyudaCampo({ campo }: { campo: CampoCartilla }) {
  if (campo.confianza === "segura") {
    return campo.correccion ? (
      <span className="inline-flex items-start gap-1.5">
        <Icono nombre="info" tamano={15} className="mt-0.5 shrink-0" />
        {campo.correccion}
      </span>
    ) : null;
  }
  const motivo = motivoDeCampo(campo);
  return (
    <span className="inline-flex items-start gap-1.5 text-amarillo-texto">
      <Icono nombre="atencion" tamano={15} className="mt-0.5 shrink-0" />
      {motivo}
    </span>
  );
}

function RevisarLectura({
  resultado,
  onConfirmar,
  onOtraFoto,
  selector,
  botonAMano,
}: {
  resultado: ResultadoCartilla;
  onConfirmar: (d: DatosConfirmadosCartilla) => void;
  onOtraFoto: () => void;
  selector: React.ReactNode;
  botonAMano: React.ReactNode;
}) {
  const nssInicial =
    resultado.nss.valor && resultado.nss.verificador
      ? `${resultado.nss.valor}-${resultado.nss.verificador}`
      : resultado.nss.valor;
  const [nombre, setNombre] = useState(resultado.nombre.valor);
  const [nss, setNss] = useState(nssInicial);
  const [agregado, setAgregado] = useState(resultado.agregado.valor);
  const [errores, setErrores] = useState<Partial<Record<"nombre" | "nss" | "agregado", string>>>(
    {},
  );
  const dudosos = [resultado.nombre, resultado.nss, resultado.agregado].filter(
    (c) => c.confianza !== "segura",
  ).length;

  const confirmar = () => {
    const e: typeof errores = {};
    const n = nombre.trim().replace(/\s+/g, " ");
    if (n.length < 3 || n.includes("?")) e.nombre = "Escribe el nombre completo.";
    const rn = validarNss(nss);
    if (!rn.valido) e.nss = rn.mensaje;
    const ra = validarAgregado(agregado);
    if (!ra.valido) e.agregado = ra.mensaje;
    setErrores(e);
    if (Object.keys(e).length || !rn.valido || !ra.valido) return;
    onConfirmar({ nombre: n, nss: rn.nss, agregado: ra.agregado });
  };

  const marca = (c: CampoCartilla) => (c.confianza === "segura" ? "segura" : c.confianza);

  return (
    <div className="flex flex-col gap-4">
      {selector}
      <Tarjeta
        titulo="Revisa lo que se leyó"
        descripcion={
          dudosos === 0
            ? "Confirma que coincide con la cartilla."
            : dudosos === 1
              ? "Un dato necesita que lo revises."
              : `${dudosos} datos necesitan que los revises.`
        }
      >
        <div className="flex flex-col gap-4">
          {resultado.avisos.map((a) => (
            <p key={a} className="flex items-start gap-1.5 px-1 text-pie text-texto-secundario">
              <Icono nombre="info" tamano={15} className="mt-0.5 shrink-0" />
              {a}
            </p>
          ))}
          <div data-campo="nombre" data-confianza={marca(resultado.nombre)}>
            <Campo
              etiqueta="Nombre"
              value={nombre}
              onChange={(ev) => setNombre(ev.target.value)}
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              ayuda={<AyudaCampo campo={resultado.nombre} />}
              error={errores.nombre}
            />
          </div>
          <div data-campo="nss" data-confianza={marca(resultado.nss)}>
            <Campo
              etiqueta="NSS"
              value={nss}
              onChange={(ev) => setNss(ev.target.value)}
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              ayuda={<AyudaCampo campo={resultado.nss} />}
              error={errores.nss}
            />
          </div>
          <div data-campo="agregado" data-confianza={marca(resultado.agregado)}>
            <Campo
              etiqueta="Agregado"
              value={agregado}
              onChange={(ev) => setAgregado(ev.target.value.toUpperCase())}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              ayuda={<AyudaCampo campo={resultado.agregado} />}
              error={errores.agregado}
            />
          </div>
        </div>
      </Tarjeta>
      <Boton tamano="grande" ancho="completo" icono="cheque" onClick={confirmar}>
        Usar estos datos
      </Boton>
      <Boton variante="gris" ancho="completo" onClick={onOtraFoto}>
        Tomar otra foto
      </Boton>
      {botonAMano}
    </div>
  );
}
