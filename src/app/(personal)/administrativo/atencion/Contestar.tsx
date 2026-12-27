"use client";

import { useState } from "react";
import { Aviso, Boton, Campo, FilaLista, Hoja, Icono, Lista, useVisto } from "@/componentes/ui";
import { textosDelChoque } from "@/lib/acceso/guardado-datos";
import {
  errorDeRespuesta,
  escribirRespuestas,
  LARGO_RESPUESTA,
  MAXIMO_DE_RESPUESTAS,
  NOMBRES_DE_RESPUESTAS,
  RESPUESTAS_DE_FABRICA,
  type Caso,
} from "@/lib/dominio/atencion";
import { congelar, vistoTrasChoque, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { useTarjetaDeChoque } from "../../jefatura/_componentes/useTarjetaDeChoque";
import { contestarPaciente, guardarMisRespuestas } from "./acciones";

const FORMULARIO = "contestar";
type Cambios = ReturnType<typeof useCambios>;
type Guardadas = string[] | null;

/** Lo que el jefe le contesta a un paciente: escrito ahí mismo o con una de sus respuestas, que también se cambian aquí. */
export function Contestar({
  caso,
  alCerrar,
  guardadas,
  cambios,
}: {
  /** null: cerrada. */
  caso: Caso | null;
  alCerrar: () => void;
  guardadas: Guardadas;
  cambios: Cambios;
}) {
  // El de cuando se abrió: aunque la lista se ponga al día, se sigue contestando a la misma persona.
  const [ultimo, setUltimo] = useState(caso);
  const [texto, setTexto] = useState("");
  const [mias, setMias] = useState(false);
  if (caso && caso !== ultimo) {
    setUltimo(caso);
    setTexto(caso.respuesta ?? "");
    setMias(false);
  }
  const { guardar: guardarCambio, ocupado, error, limpiar } = cambios;
  const { clave, soltarClave } = useVisto(caso?.id ?? null, { respuesta: caso?.respuesta ?? null });
  const respuestas = guardadas ?? RESPUESTAS_DE_FABRICA;

  function cerrar() {
    limpiar();
    alCerrar();
  }

  function contestar() {
    if (!caso) return;
    const envio = {
      caso: caso.id,
      suspendida: caso.suspension !== null,
      persona: caso.suspension?.persona ?? null,
      texto: texto.trim(),
      visto: caso.respuesta,
    };
    guardarCambio(
      () => contestarPaciente({ ...envio, clave: clave(envio) }),
      () => ({ mensaje: `Respuesta enviada a ${caso.corto}.` }),
      (ok) => {
        if (!ok) return;
        soltarClave();
        alCerrar();
      },
    );
  }

  return (
    <Hoja
      abierto={caso !== null}
      alCerrar={cerrar}
      titulo={mias ? "Mis respuestas" : ultimo ? `Contestar a ${ultimo.corto}` : ""}
      cerrarConGesto={!ocupado}
      accionIzquierda={
        mias ? (
          <Boton
            variante="plano"
            tamano="compacto"
            onClick={() => {
              limpiar();
              setMias(false);
            }}
          >
            Atrás
          </Boton>
        ) : undefined
      }
      acciones={
        <Boton
          type="submit"
          form={FORMULARIO}
          tamano="grande"
          ancho="completo"
          cargando={ocupado}
          disabled={!mias && errorDeRespuesta(texto) !== null}
        >
          {mias ? "Guardar respuesta" : "Enviar"}
        </Boton>
      }
    >
      {mias ? (
        <MisRespuestas guardadas={guardadas} cambios={cambios} />
      ) : (
        <div className="flex flex-col gap-5 pt-1">
          <Aviso tono="info">Esto lo lee el paciente o su familiar</Aviso>
          <form
            id={FORMULARIO}
            onSubmit={(e) => {
              e.preventDefault();
              contestar();
            }}
          >
            <Campo
              variante="area"
              etiqueta="Respuesta"
              rows={4}
              maxLength={LARGO_RESPUESTA}
              value={texto}
              onChange={(e) => setTexto(e.currentTarget.value)}
              error={error}
            />
          </form>
          <Lista
            titulo="Mis respuestas"
            accion={
              <Boton
                variante="plano"
                tamano="compacto"
                onClick={() => {
                  limpiar();
                  setMias(true);
                }}
              >
                Cambiar mis respuestas
              </Boton>
            }
          >
            {respuestas.map((r) => (
              <FilaLista
                key={r}
                titulo={r}
                chevron={false}
                onClick={() => setTexto(r.endsWith(":") ? `${r} ` : r)}
              />
            ))}
          </Lista>
        </div>
      )}
    </Hoja>
  );
}

/** Crear, cambiar y borrar. Cada cosa se guarda en el momento. */
function MisRespuestas({
  guardadas,
  cambios: { guardar: guardarCambio, ocupado, error, limpiar },
}: {
  guardadas: Guardadas;
  cambios: Cambios;
}) {
  const respuestas = guardadas ?? RESPUESTAS_DE_FABRICA;
  const [texto, setTexto] = useState("");
  /** La que se está cambiando, como estaba; null, es una nueva. */
  const [cambia, setCambia] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { abrir, tarjeta } = useTarjetaDeChoque(limpiar);
  const { clave, soltarClave } = useVisto("respuestas", { respuestas: guardadas });

  function limpio() {
    setTexto("");
    setCambia(null);
    setAviso(null);
  }

  function mandar(nuevas: string[], alQuedar: () => void, visto: Visto<{ respuestas: Guardadas }>) {
    const envio = { nuevo: { respuestas: nuevas }, visto };
    let choco: Choque | null = null;
    guardarCambio(
      async () => {
        const r = await guardarMisRespuestas({ ...envio, clave: clave(envio) });
        if (r.ok || !r.choque) return r;
        choco = r.choque;
        soltarClave(choco);
        abrir(choco, {
          modo: "elegir",
          descripcion: "Mis respuestas",
          ...textosDelChoque(choco, {
            mio: envio.nuevo,
            visto,
            nombres: NOMBRES_DE_RESPUESTAS,
            escribir: escribirRespuestas,
          }),
          alPoner: () => mandar(nuevas, alQuedar, vistoTrasChoque(visto, choco!)),
          alDejar: limpio,
        });
        return { ok: true as const, valor: undefined };
      },
      () => null,
      (ok) => {
        if (!ok || choco) return;
        soltarClave();
        alQuedar();
      },
    );
  }

  function guardarEsta() {
    const nueva = texto.trim();
    const otras = respuestas.filter((r) => r !== cambia);
    const falta =
      errorDeRespuesta(nueva) ??
      (otras.includes(nueva)
        ? "Ya tienes esa respuesta."
        : cambia === null && otras.length >= MAXIMO_DE_RESPUESTAS
          ? `Caben ${MAXIMO_DE_RESPUESTAS}. Borra una para agregar otra.`
          : null);
    setAviso(falta);
    if (falta) return;
    mandar(
      cambia !== null && respuestas.includes(cambia)
        ? respuestas.map((r) => (r === cambia ? nueva : r))
        : [...respuestas, nueva],
      limpio,
      congelar({ respuestas: guardadas }),
    );
  }

  const boton = "grid size-11 shrink-0 place-items-center active:opacity-50";
  return (
    <div className="flex flex-col gap-5 pt-1">
      {respuestas.length ? (
        <Lista>
          {respuestas.map((r) => (
            <FilaLista
              key={r}
              titulo={r}
              extremo={
                <span className="flex">
                  <button
                    type="button"
                    aria-label={`Cambiar: ${r}`}
                    className={`${boton} text-acento`}
                    onClick={() => {
                      setCambia(r);
                      setTexto(r);
                      setAviso(null);
                    }}
                  >
                    <Icono nombre="lapiz" tamano={18} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Borrar: ${r}`}
                    disabled={ocupado}
                    className={`${boton} text-rojo-texto disabled:opacity-40`}
                    onClick={() =>
                      mandar(
                        respuestas.filter((x) => x !== r),
                        () => {
                          if (cambia === r) limpio();
                        },
                        congelar({ respuestas: guardadas }),
                      )
                    }
                  >
                    <Icono nombre="basura" tamano={18} />
                  </button>
                </span>
              }
            />
          ))}
        </Lista>
      ) : null}
      <form
        id={FORMULARIO}
        onSubmit={(e) => {
          e.preventDefault();
          guardarEsta();
        }}
      >
        <Campo
          variante="area"
          etiqueta={cambia !== null ? "Cambiar respuesta" : "Nueva respuesta"}
          rows={3}
          maxLength={LARGO_RESPUESTA}
          value={texto}
          onChange={(e) => setTexto(e.currentTarget.value)}
          error={aviso ?? error}
        />
      </form>
      {tarjeta}
    </div>
  );
}
