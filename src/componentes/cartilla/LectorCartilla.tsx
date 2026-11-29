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
import { Aviso, Boton, Campo, Icono, Tarjeta } from "@/componentes/ui";
import type { EtapaLectura, FuncionLeer, RespuestaLectura } from "@/lib/cartilla/cliente";
import type {
  CampoCartilla,
  DatosConfirmadosCartilla,
  ResultadoCartilla,
} from "@/lib/cartilla/tipos";
import { validarAgregado } from "@/lib/dominio/agregado";
import { validarNss } from "@/lib/dominio/nss";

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

export function LectorCartilla({
  leer,
  alAbrirCamara,
  onConfirmar,
  onEscribirAMano,
}: PropsLectorCartilla) {
  const [estado, setEstado] = useState<Estado>({ fase: "inicio" });
  const entrada = useRef<HTMLInputElement>(null);
  const cancelador = useRef<AbortController | null>(null);

  useEffect(() => () => cancelador.current?.abort(), []);

  const abrirCamara = () => {
    alAbrirCamara?.();
    entrada.current?.click();
  };

  const alElegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = ""; // permite volver a elegir la misma foto
    if (!archivo || !leer) return;
    cancelador.current?.abort();
    const control = new AbortController();
    cancelador.current = control;
    setEstado({ fase: "leyendo", etapa: "leyendo" });
    const respuesta = await leer(archivo, {
      senal: control.signal,
      alProgresar: (etapa) =>
        setEstado((s) =>
          s.fase === "leyendo" && s.etapa !== etapa ? { fase: "leyendo", etapa } : s,
        ),
    });
    if (control.signal.aborted) return;
    setEstado(
      respuesta.ok
        ? { fase: "revisar", resultado: respuesta.resultado }
        : { fase: "error", respuesta },
    );
  };

  const escribirAMano = () => {
    cancelador.current?.abort();
    onEscribirAMano();
  };

  const botonAMano = (
    <Boton variante="plano" ancho="completo" icono="lapiz" onClick={escribirAMano}>
      Escribir a mano
    </Boton>
  );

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

  if (estado.fase === "revisar") {
    return (
      <RevisarLectura
        resultado={estado.resultado}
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
      {estado.fase === "error" ? (
        <Aviso tono="atencion" titulo="No se pudo leer" anunciar="cortes">
          {estado.respuesta.mensaje}
        </Aviso>
      ) : null}
      {leer ? (
        <Boton
          tamano="grande"
          ancho="completo"
          icono="documento"
          onClick={abrirCamara}
          cargando={estado.fase === "leyendo"}
          textoCargando={
            estado.fase === "leyendo" && estado.etapa === "preparando"
              ? "Preparando el lector…"
              : "Leyendo…"
          }
        >
          {estado.fase === "error" ? "Tomar otra foto" : "Tomar foto de la cartilla"}
        </Boton>
      ) : null}
      {estado.fase === "leyendo" ? (
        <p role="status" className="px-1 text-center text-pie text-texto-secundario">
          {estado.etapa === "preparando"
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
  const motivo =
    campo.confianza === "no_leida"
      ? `${campo.motivos[0] ?? "No se leyó."} Escríbelo.`
      : (campo.motivos[0] ?? "Revisa este dato.");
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
