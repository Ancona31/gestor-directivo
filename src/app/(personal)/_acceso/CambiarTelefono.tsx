"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { Avatar, Aviso, Boton, useVisto } from "@/componentes/ui";
import { nombreParaTitulo } from "@/lib/acceso/accesos-jefatura";
import { formatoTelefono, soloNumeros } from "@/lib/acceso/formulario-personas";
import { escribirTelefono, textosDelChoque, type TelefonoVisto } from "@/lib/acceso/guardado-datos";
import { revisarTelefono } from "@/lib/acceso/mensaje-codigo";
import { vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import { iniciales } from "@/lib/dominio/plantilla";
import { leerTelefono, ponerTelefono } from "@/lib/servidor/envio-codigos";
import { useTarjetaDeChoque } from "../jefatura/_componentes/useTarjetaDeChoque";
import { Encabezado } from "./PiezasEnvio";
import { noHuboRespuesta, guardarAccion } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * «Teléfono de …» (maqueta acceso-telegram.html, sección 5A, «Cambiar teléfono»): el número
 * completo solo aquí (leerTelefono, con la sesión de la jefatura o del moderador), revisado al
 * escribirlo, «Guardar» y «Quitar teléfono». En listas y menús va tapado («···· 0177»).
 */
export function CambiarTelefono({
  persona,
  tieneTelefono,
  foto,
  alCancelar,
  alGuardado,
  alAviso,
}: {
  persona: { id: string; nombre: string };
  tieneTelefono: boolean;
  foto?: string | null;
  alCancelar: () => void;
  alGuardado: (tapado: string | null) => void;
  alAviso: (texto: string) => void;
}) {
  const id = useId();
  const [valor, setValor] = useState("");
  const [cargado, setCargado] = useState(!tieneTelefono);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const { visto, clave, guardado } = useVisto<TelefonoVisto>(persona.id, { telefono: null });
  const { abrir, tarjeta } = useTarjetaDeChoque();

  useEffect(() => {
    if (!tieneTelefono) return;
    let vivo = true;
    void soloLeer(leerTelefono, persona.id)
      .catch(noHuboRespuesta)
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          setValor(r.telefono ?? "");
          guardado({ telefono: r.telefono });
        } else setError(r.error);
        setCargado(true);
      });
    return () => {
      vivo = false;
    };
  }, [persona.id, tieneTelefono, guardado]);

  const revision = revisarTelefono(valor);
  const aviso = !valor.trim()
    ? null
    : revision.ok
      ? { texto: "10 números ✓", bien: true }
      : { texto: revision.error, bien: false };

  function guardar(telefono: string | null, v: Visto<TelefonoVisto>) {
    setError(null);
    guardarAccion(
      iniciar,
      {
        nombre: "Guardar el teléfono",
        accion: ponerTelefono,
        args: () => [persona.id, telefono, { visto: v, clave: clave([telefono, v]) }],
        repetible: false,
      },
      (r) => {
        if (r.ok) {
          alAviso(telefono ? "Teléfono guardado." : "Teléfono quitado.");
          return alGuardado(r.tapado);
        }
        const choque = r.choque;
        if (!choque) return setError(r.error);
        abrir(choque, {
          modo: "elegir",
          descripcion: persona.nombre,
          ...textosDelChoque(choque, {
            nombres: { telefono: { nombre: "Teléfono", cambio: "El teléfono ya cambió" } },
            escribir: (_, tel) => escribirTelefono(tel),
            mio: { telefono },
            visto: v,
          }),
          alPoner: () => guardar(telefono, guardado(vistoTrasChoque(v, choque))),
          alDejar: () => {
            const ahora = guardado(vistoTrasChoque(v, choque));
            setValor(ahora.telefono ?? "");
          },
        });
      },
    );
  }

  return (
    <form
      className="flex flex-col gap-5 pb-4"
      data-vista-telefono=""
      onSubmit={(e) => {
        e.preventDefault();
        if (revision.ok && revision.telefono) guardar(revision.telefono, visto);
      }}
    >
      {tarjeta}
      <Encabezado
        arriba={
          <Avatar
            texto={iniciales(persona.nombre)}
            semilla={persona.id}
            tamano="grande"
            foto={foto}
          />
        }
        titulo={`Teléfono de ${nombreParaTitulo(persona.nombre)}`}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="px-4 text-pie text-texto-secundario uppercase">
          Número de 10 dígitos
        </label>
        <div className="esquina-continua flex min-h-12 items-center gap-2 rounded-grupo bg-superficie px-4 focus-within:shadow-[inset_0_0_0_2px_var(--color-foco)]">
          <span className="text-cuerpo text-texto-secundario">+52</span>
          <input
            id={id}
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            placeholder={cargado ? "10 números" : "Cargando…"}
            disabled={!cargado}
            value={formatoTelefono(valor)}
            onChange={(e) => {
              setValor(soloNumeros(e.currentTarget.value));
              setError(null);
            }}
            aria-invalid={aviso && !aviso.bien ? true : undefined}
            aria-describedby={`${id}-revision ${id}-ayuda`}
            className="min-w-0 flex-1 bg-transparent py-2.5 text-cuerpo tracking-[0.02em] text-texto tabular-nums outline-none placeholder:text-texto-terciario"
          />
        </div>
        <p
          id={`${id}-revision`}
          role="status"
          className={
            aviso?.bien
              ? "px-4 text-pie text-verde-texto"
              : "px-4 text-pie font-semibold text-rojo-texto empty:hidden"
          }
        >
          {aviso?.texto ?? ""}
        </p>
        <p id={`${id}-ayuda`} className="px-4 text-pie text-texto-secundario">
          El que usa en Telegram. Solo sirve para mandarle sus códigos; no se muestra a nadie más.
        </p>
      </div>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <div className="flex flex-col gap-2.5">
        <Boton
          type="submit"
          ancho="completo"
          tamano="grande"
          cargando={ocupado}
          disabled={!cargado || !revision.ok || !revision.telefono}
        >
          Guardar
        </Boton>
        {tieneTelefono ? (
          <Boton
            ancho="completo"
            variante="plano"
            className="text-rojo-texto"
            disabled={ocupado || !cargado}
            onClick={() => guardar(null, visto)}
          >
            Quitar teléfono
          </Boton>
        ) : null}
        <Boton ancho="completo" variante="plano" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
