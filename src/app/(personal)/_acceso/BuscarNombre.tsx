"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar, Campo, FilaLista, Lista } from "@/componentes/ui";
import {
  filtrarSinPreguntar,
  letrasDe,
  MINIMO_LETRAS,
  type RespuestaPrevia,
} from "@/lib/acceso/busqueda";
import { esDeLaColegiada } from "@/lib/acceso/colegiada";
import { iniciales, TIPOS_PERSONAL, type TipoPersonal } from "@/lib/dominio/plantilla";
import { noHuboRespuesta } from "@/lib/navegacion/acciones";

/** Espera tras la última tecla antes de buscar: no una búsqueda por letra. */
const ESPERA_BUSQUEDA_MS = 220;

export interface PersonaBuscada {
  ref: string;
  nombre: string;
  grupo: string;
  detalle: string | null;
}

/** «Residente · Cirugía General · R2»: al elegir se sabe de quién se trata. */
export function describirGrupo(p: Pick<PersonaBuscada, "grupo" | "detalle">): string {
  // La colegiada (0810): la base ya manda «Colegiada · <servicio de origen>» (maqueta J).
  if (esDeLaColegiada(p.grupo)) return p.detalle ?? "Colegiada";
  return [TIPOS_PERSONAL[p.grupo as TipoPersonal] ?? null, p.detalle].filter(Boolean).join(" · ");
}

/**
 * «Escribe tu nombre» (entrada del hospital y computadora del piso): desde 3 letras, hasta 6
 * coincidencias con iniciales (nunca fotos ni la lista completa). Si lo nuevo solo alarga un texto
 * cuya respuesta trajo menos de 6, no se vuelve a preguntar: se filtra lo ya recibido.
 */
export function BuscarNombre({
  buscar,
  alElegir,
  autoFocus = true,
  deOtro = false,
  etiqueta,
}: {
  buscar: (
    texto: string,
  ) => Promise<{ ok: true; personas: PersonaBuscada[] } | { ok: false; error: string }>;
  alElegir: (p: PersonaBuscada) => void;
  autoFocus?: boolean;
  /** Buscar a otra persona (moderador de la colegiada, 0810): «Escribe su nombre». */
  deOtro?: boolean;
  /** Otra etiqueta visible («Tu nombre» en «Tengo un código», maqueta de Telegram). */
  etiqueta?: string;
}) {
  const [texto, setTexto] = useState("");
  // Última respuesta de la base (con el texto que se buscó) o su error.
  const [respuesta, setRespuesta] = useState<RespuestaPrevia<PersonaBuscada> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turno = useRef(0);
  const suficiente = letrasDe(texto) >= MINIMO_LETRAS;
  const local =
    respuesta?.texto === texto ? respuesta.personas : filtrarSinPreguntar(respuesta, texto);

  useEffect(() => {
    const mio = ++turno.current;
    if (!suficiente || local) return;
    const espera = window.setTimeout(() => {
      void buscar(texto)
        .catch(noHuboRespuesta)
        .then((r) => {
          // Solo la respuesta de lo último que se escribió.
          if (mio !== turno.current) return;
          if (r.ok) {
            setRespuesta({ texto, personas: r.personas });
            setError(null);
          } else {
            setRespuesta(null);
            setError(r.error);
          }
        });
    }, ESPERA_BUSQUEDA_MS);
    return () => window.clearTimeout(espera);
  }, [texto, suficiente, local, buscar]);

  const visibles = suficiente ? (local ?? respuesta?.personas ?? null) : null;
  const pie = !suficiente
    ? `Escribe al menos 3 letras de ${deOtro ? "su" : "tu"} nombre o apellido.`
    : error && !local
      ? error
      : visibles && visibles.length === 0
        ? "Sin coincidencias. Revisa cómo lo escribiste."
        : visibles && visibles.length >= 6
          ? "Hay más coincidencias. Escribe más letras."
          : null;

  return (
    <div className="flex flex-col gap-2">
      <Campo
        etiqueta={etiqueta ?? (deOtro ? "Escribe su nombre" : "Escribe tu nombre")}
        type="search"
        placeholder="Nombre o apellido"
        autoComplete="off"
        autoCapitalize="words"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={60}
        autoFocus={autoFocus}
        value={texto}
        onChange={(e) => setTexto(e.currentTarget.value)}
      />
      {visibles && visibles.length > 0 ? (
        <Lista aria-label="Coincidencias">
          {visibles.map((p) => (
            <FilaLista
              key={p.ref}
              inicio={<Avatar texto={iniciales(p.nombre)} semilla={p.ref} tamano="chico" />}
              titulo={p.nombre}
              detalle={describirGrupo(p)}
              onClick={() => alElegir(p)}
            />
          ))}
        </Lista>
      ) : null}
      <p
        className="min-h-[1.25rem] px-1 text-pie text-texto-secundario"
        role={error ? "alert" : "status"}
        aria-live="polite"
      >
        {pie}
      </p>
    </div>
  );
}
