"use client";

import { useEffect, useState, type ReactNode } from "react";
import { quienYCuando, type Choque } from "@/lib/dominio/guardado";
import { Boton } from "./Boton";
import { clases } from "./clases";
import { Modal } from "./Modal";

/** Cómo se dice un egreso en la tarjeta. */
const EGRESO: Record<string, string> = {
  alta: "Alta a su casa",
  alta_voluntaria: "Alta voluntaria",
  defuncion: "Defunción",
  traslado: "Traslado a otra unidad",
  cambio_servicio: "Pasó a otro servicio",
  registro_invalido: "Se anuló el registro",
};

interface Comun {
  /** null: cerrada. */
  choque: Choque | null;
  alCerrar: () => void;
  /** «Paciente de ejemplo», o «Qué vigilar · Paciente de ejemplo». */
  descripcion?: string;
  /** La zona de la unidad, para la hora. Sin ella solo se dice cuánto hace. */
  zona?: string | null;
  /** Cómo se escribe un valor de la base («208», «Penicilina, Látex»). Vacío o null: «Sin dato». */
  escribir?: (dato: string, valor: unknown) => string;
}

export type PropsChoqueDeGuardado = Comun &
  (
    | {
        /** Alguien cambió antes el mismo dato, o se va a quitar algo que ya está anotado. */
        modo: "elegir";
        titulo: string;
        /** Lo que la persona quería guardar, ya escrito. */
        tuyo: string;
        /** «Al abrir decía 201». */
        alAbrir?: string;
        /** «Dejar 208» y «Poner 214» (o «Quitar Penicilina»). */
        textoDejar: string;
        textoPoner: string;
        alPoner: () => void;
        /**
         * «Dejar…»: gana lo que ya está. Quita de la ficha lo que no se guardó y cierra la tarjeta (choque en null).
         * Sin ella, «Dejar…» solo cierra la tarjeta, como la X.
         */
        alDejar?: () => void;
        /** Solo en textos: «Guardar los dos». */
        alJuntar?: () => void;
        guardando?: boolean;
      }
    | {
        /** «Deshacer» cuando otra persona ya lo cambió. */
        modo: "deshacer";
        tuyo: string;
        /** «Lo pusiste a las 10:40». */
        cuandoTuyo?: string;
      }
    | {
        /** El paciente egresó: lo escrito queda a la vista, en solo lectura. */
        modo: "egreso";
        tuyo: string;
      }
  );

function escribirSimple(_dato: string, valor: unknown): string {
  if (Array.isArray(valor)) return valor.join(", ");
  return typeof valor === "string" || typeof valor === "number" ? String(valor) : "";
}

function Renglon({
  etiqueta,
  valor,
  nota,
  tono = "text-texto",
  dato,
}: {
  etiqueta: string;
  valor: ReactNode;
  nota?: string;
  tono?: string;
  dato: string;
}) {
  return (
    <div
      className="flex gap-3 border-separador px-4 py-3 not-last:border-b"
      data-choque-renglon={dato}
    >
      <dt className="w-18 shrink-0 text-subencabezado leading-[1.375rem] text-texto-secundario">
        {etiqueta}
      </dt>
      <dd className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={clases("text-encabezado wrap-anywhere whitespace-pre-line", tono)}>
          {valor}
        </span>
        {nota ? <span className="text-pie text-texto-secundario">{nota}</span> : null}
      </dd>
    </div>
  );
}

/** El botón que copia lo escrito cuando ya no se puede guardar. */
function CopiarEscrito({ texto }: { texto: string }) {
  const [estado, setEstado] = useState<"nada" | "copiado" | "fallo">("nada");
  return (
    <Boton
      variante="tintado"
      onClick={() => {
        void Promise.resolve(navigator.clipboard?.writeText(texto) ?? Promise.reject()).then(
          () => setEstado("copiado"),
          () => setEstado("fallo"),
        );
      }}
    >
      <span aria-live="polite">
        {estado === "copiado"
          ? "Copiado"
          : estado === "fallo"
            ? "No se pudo copiar"
            : "Copiar lo que escribí"}
      </span>
    </Boton>
  );
}

/**
 * La tarjeta de cuando alguien cambió antes el mismo dato: qué hay ahora, quién lo puso y cuándo, y lo que la persona
 * quería guardar, sin perderlo (maqueta aprobada por Ángel el 25-dic-2026). Una para todos los módulos.
 *
 * Gana lo que ya está: es el botón principal. La X no guarda nada y deja lo escrito en la ficha; «Dejar…» también lo
 * quita de ahí, si la pantalla pasa `alDejar`. «Guardar los dos» es solo para textos.
 */
export function ChoqueDeGuardado(actuales: PropsChoqueDeGuardado) {
  // Mientras la tarjeta sale (su animación de cierre) conserva todo lo que decía, no solo el choque: la pantalla ya
  // quitó lo suyo y, si no, se alcanzaría a leer «Sin dato».
  const [ultimas, setUltimas] = useState(actuales);
  if (actuales.choque && actuales !== ultimas) setUltimas(actuales);
  const abierta = actuales.choque !== null;
  const props = abierta ? actuales : ultimas;
  const { choque: c, descripcion, zona, escribir = escribirSimple } = props;
  const { alCerrar } = actuales;

  // «hace 2 min» sigue corriendo si la tarjeta se queda abierta.
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!abierta) return;
    const alDia = () => setAhora(Date.now());
    const primero = setTimeout(alDia, 0);
    const cada = setInterval(alDia, 30_000);
    return () => {
      clearTimeout(primero);
      clearInterval(cada);
    };
  }, [abierta]);

  const titulo =
    props.modo === "egreso"
      ? "El paciente ya egresó"
      : props.modo === "deshacer"
        ? "Ya no se puede deshacer"
        : props.titulo;
  const quitar = c?.tipo === "confirmar";
  const guardando = props.modo === "elegir" && props.guardando === true;
  const alDejar = (props.modo === "elegir" && props.alDejar) || alCerrar;
  // Ya saliendo, un segundo toque no repite nada: lo que se ve es de antes.
  const siAbierta = (hacer: () => void) => () => {
    if (abierta) hacer();
  };

  return (
    <Modal
      abierto={abierta}
      alCerrar={alCerrar}
      titulo={titulo}
      descripcion={descripcion}
      tamano="medio"
      acciones={
        props.modo === "egreso" ? (
          <>
            <CopiarEscrito key={props.tuyo} texto={props.tuyo} />
            <Boton onClick={alCerrar}>Entendido</Boton>
          </>
        ) : props.modo === "deshacer" ? (
          <Boton onClick={alCerrar}>Entendido</Boton>
        ) : props.alJuntar ? (
          <>
            <Boton
              onClick={siAbierta(props.alJuntar)}
              cargando={guardando}
              textoCargando="Guardando…"
            >
              Guardar los dos
            </Boton>
            <Boton variante="tintado" onClick={siAbierta(alDejar)} disabled={guardando}>
              {props.textoDejar}
            </Boton>
            <Boton variante="plano" onClick={siAbierta(props.alPoner)} disabled={guardando}>
              {props.textoPoner}
            </Boton>
          </>
        ) : (
          <>
            <Boton onClick={siAbierta(alDejar)} disabled={guardando}>
              {props.textoDejar}
            </Boton>
            <Boton
              variante={quitar ? "peligro-tintado" : "tintado"}
              onClick={siAbierta(props.alPoner)}
              cargando={guardando}
              textoCargando="Guardando…"
            >
              {props.textoPoner}
            </Boton>
          </>
        )
      }
    >
      <dl
        className="esquina-continua overflow-hidden rounded-grupo bg-superficie"
        data-prueba="choque-de-guardado"
      >
        {c?.tipo === "egresado" ? (
          <Renglon
            dato="ahora"
            etiqueta="Egresó"
            valor={EGRESO[c.egreso.tipo ?? ""] ?? "Ya no está en el censo"}
            nota={quienYCuando(c.egreso, zona, ahora)}
          />
        ) : (
          c?.datos.map((d, i) => (
            <Renglon
              // Un mismo dato puede venir varias veces: el nombre de cada guardia.
              key={`${d.dato}-${i}`}
              dato="ahora"
              etiqueta="Ahora"
              valor={escribir(d.dato, d.ahora) || "Sin dato"}
              nota={quienYCuando(d, zona, ahora)}
              tono={quitar ? "text-rojo-texto" : undefined}
            />
          ))
        )}
        <Renglon
          dato="tuyo"
          etiqueta="Lo tuyo"
          valor={props.tuyo || "Sin dato"}
          tono={props.modo === "elegir" ? "text-acento" : undefined}
          nota={
            props.modo === "elegir"
              ? ["Sin guardar", props.alAbrir].filter(Boolean).join(". ")
              : props.modo === "egreso"
                ? "No se guardó"
                : props.cuandoTuyo
          }
        />
      </dl>
    </Modal>
  );
}
