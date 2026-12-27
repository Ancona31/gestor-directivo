"use client";

import { useEffect, useRef, useState } from "react";
import { ElDibujo } from "@/componentes/atencion/Anuncio";
import { Aviso, Boton, Campo, Hoja, useVisto } from "@/componentes/ui";
import { textosDelChoque } from "@/lib/acceso/guardado-datos";
import { comprimirFoto } from "@/lib/archivos/comprimir";
import {
  BYTES_DE_LA_IMAGEN,
  DIBUJOS,
  escribirAnuncio,
  LARGO_ANUNCIO,
  LARGO_SEGUNDA,
  limpiarAnuncio,
  NOMBRES_DE_ANUNCIO,
  type Anuncio,
  type Dibujo,
} from "@/lib/dominio/atencion";
import { congelar, vistoTrasChoque, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { useTarjetaDeChoque } from "../../jefatura/_componentes/useTarjetaDeChoque";
import { cambiarAnuncio } from "./acciones";
import { Miniatura } from "./Anuncios";

const FORMULARIO = "anuncio-de-la-tele";
const NUEVO: Anuncio = { dibujo: "aviso", titulo: null, texto: null, imagen: null };
/** Una imagen elegida que aún no se manda: así se ve en la miniatura antes de guardar. */
const POR_SUBIR = "por-subir";
/** `era` null: es nuevo. */
export interface AnuncioAbierto {
  id: string;
  era: Anuncio | null;
}

/** Escribir un anuncio o cambiarlo, viéndolo como sale. */
export function EditarAnuncio({
  abierto,
  alCerrar,
  cambios: { guardar: guardarCambio, ocupado, error, limpiar },
}: {
  /** null: cerrada. */
  abierto: AnuncioAbierto | null;
  alCerrar: () => void;
  cambios: ReturnType<typeof useCambios>;
}) {
  // El último que se abrió: mientras la hoja se va, sigue diciendo lo mismo.
  const [{ id, era }, setCual] = useState<AnuncioAbierto>({ id: "", era: null });
  const [estaba, setEstaba] = useState<string | null>(null);
  const [a, setA] = useState(NUEVO);
  const [archivo, setArchivo] = useState<{ foto: Blob; url: string } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const subida = useRef<{ foto: Blob; imagen: string } | null>(null);
  const elegir = useRef<HTMLInputElement>(null);
  if ((abierto?.id ?? null) !== estaba) {
    setEstaba(abierto?.id ?? null);
    if (abierto) {
      setCual(abierto);
      setA(abierto.era ?? NUEVO);
      setArchivo(null);
      setAviso(null);
    }
  }
  const url = archivo?.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const { abrir, tarjeta } = useTarjetaDeChoque(limpiar);
  const { clave, soltarClave } = useVisto(id, NUEVO);

  function cerrar() {
    limpiar();
    alCerrar();
  }

  async function ponerImagen(f: File | undefined) {
    if (!f) return;
    setAviso(null);
    try {
      // Un PNG puede ser transparente: ese se manda tal cual y el servidor le pone fondo blanco.
      const foto =
        f.type === "image/png" && f.size < BYTES_DE_LA_IMAGEN ? f : await comprimirFoto(f);
      setArchivo({ foto, url: URL.createObjectURL(foto) });
      setA((antes) => ({ ...antes, imagen: POR_SUBIR }));
    } catch {
      setAviso("No se pudo abrir esa imagen. Usa una foto en JPG o PNG.");
    }
  }

  function mandar(contenido: Anuncio, visto: Visto<{ contenido: Anuncio }> | null) {
    let choco: Choque | null = null;
    guardarCambio(
      async () => {
        const foto = contenido.imagen === POR_SUBIR ? archivo?.foto : null;
        if (foto && subida.current?.foto !== foto) {
          const r = await subirImagen(foto);
          if ("error" in r) return { ok: false as const, error: r.error };
          subida.current = { foto, imagen: r.imagen };
        }
        const nuevo = {
          contenido: foto ? { ...contenido, imagen: subida.current!.imagen } : contenido,
        };
        const r = await cambiarAnuncio({ id, nuevo, visto, clave: clave({ nuevo, visto }) });
        if (r.ok || !r.choque || !visto) return r;
        choco = r.choque;
        soltarClave(choco);
        abrir(choco, {
          modo: "elegir",
          descripcion: "Anuncio de la tele",
          ...textosDelChoque(choco, {
            mio: nuevo,
            visto,
            nombres: NOMBRES_DE_ANUNCIO,
            escribir: escribirAnuncio,
          }),
          alPoner: () => mandar(contenido, vistoTrasChoque(visto, choco!)),
          alDejar: alCerrar,
        });
        return { ok: true as const, valor: undefined };
      },
      () => (choco ? null : { mensaje: "Anuncio guardado." }),
      (ok) => {
        if (!ok || choco) return;
        soltarClave();
        alCerrar();
      },
    );
  }

  const campo = (c: "titulo" | "texto") => ({
    value: a[c] ?? "",
    autoComplete: "off",
    onChange: (e: { currentTarget: { value: string } }) =>
      setA({ ...a, [c]: e.currentTarget.value }),
  });

  return (
    <Hoja
      abierto={abierto !== null}
      alCerrar={cerrar}
      titulo={era ? "Cambiar anuncio" : "Nuevo anuncio"}
      cerrarConGesto={!ocupado}
      acciones={
        <Boton type="submit" form={FORMULARIO} tamano="grande" ancho="completo" cargando={ocupado}>
          Guardar
        </Boton>
      }
    >
      <form
        id={FORMULARIO}
        className="flex flex-col gap-4 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          const limpio = limpiarAnuncio(a);
          const falta = limpio.titulo || limpio.imagen ? null : "Escriba el anuncio";
          setAviso(falta);
          if (!falta) mandar(limpio, era && congelar({ contenido: era }));
        }}
      >
        <Miniatura
          contenido={{ ...a, titulo: a.titulo?.trim() ? a.titulo : "Escriba el anuncio" }}
          src={a.imagen === POR_SUBIR ? url : undefined}
          className="mx-auto aspect-16/10 h-[210px] max-w-full shrink-0 rounded-grupo"
        />
        {(aviso ?? error) ? <Aviso tono="error">{aviso ?? error}</Aviso> : null}
        <div role="group" aria-label="Dibujo" className="grid grid-cols-5 gap-2">
          {(Object.keys(DIBUJOS) as Dibujo[]).map((d) => (
            <button
              key={d}
              type="button"
              className="anuncio-dibujo"
              data-dibujo={d}
              aria-label={DIBUJOS[d]}
              aria-pressed={!a.imagen && a.dibujo === d}
              onClick={() => setA({ ...a, dibujo: d, imagen: null })}
            >
              <ElDibujo cual={d} />
            </button>
          ))}
        </div>
        {a.imagen ? null : (
          <>
            <Campo etiqueta="Anuncio" maxLength={LARGO_ANUNCIO} {...campo("titulo")} />
            <Campo
              etiqueta="Segunda línea, si hace falta"
              maxLength={LARGO_SEGUNDA}
              {...campo("texto")}
            />
          </>
        )}
        <input
          ref={elegir}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            void ponerImagen(e.currentTarget.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
        <Boton
          type="button"
          variante="gris"
          icono="subir"
          disabled={ocupado}
          onClick={() => elegir.current?.click()}
        >
          {a.imagen ? "Cambiar imagen" : "Usar una imagen mía"}
        </Boton>
        <p className="text-subencabezado text-texto-secundario">
          No ponga nombres ni datos de pacientes.
        </p>
      </form>
      {tarjeta}
    </Hoja>
  );
}

const SIN_SUBIR = "No se pudo subir la imagen. Vuelve a intentarlo.";
async function subirImagen(foto: Blob): Promise<{ imagen: string } | { error: string }> {
  try {
    const r = await fetch("/api/atencion/anuncio", {
      method: "POST",
      body: foto,
      signal: AbortSignal.timeout(60_000),
    });
    const { imagen, error } = (await r.json()) as { imagen?: string; error?: string };
    return imagen ? { imagen } : { error: error ?? SIN_SUBIR };
  } catch {
    return { error: SIN_SUBIR };
  }
}
