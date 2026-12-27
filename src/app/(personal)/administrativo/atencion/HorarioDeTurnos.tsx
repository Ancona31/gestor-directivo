"use client";

import { useRef, useState } from "react";
import { Boton, Campo, FilaLista, Hoja, Icono, Lista } from "@/componentes/ui";
import { textosDelChoque } from "@/lib/acceso/guardado-datos";
import {
  errorDelHorario,
  escribirCupo,
  escribirMensaje,
  LARGO_MENSAJE,
  mensajeDeFabrica,
  NOMBRES_DEL_DIA,
  NOMBRES_DEL_MENSAJE,
  type Atencion,
  type ParteDelHorario,
} from "@/lib/dominio/atencion";
import {
  datosDelHorario,
  escribirDatoDelServicio,
  NOMBRES_DEL_SERVICIO,
} from "@/lib/dominio/configuracion";
import { congelar, vistoTrasChoque, type Choque } from "@/lib/dominio/guardado";
import { fechaCorta } from "@/lib/dominio/plantilla";
import { describirDias, TURNOS_INICIALES } from "@/lib/dominio/turnos";
import { RUTA_HORARIO_JEFATURA } from "@/lib/navegacion/configuracion";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { useTarjetaDeChoque } from "../../jefatura/_componentes/useTarjetaDeChoque";
import { guardarHorarioDeTurnos } from "./acciones";

const FORMULARIO = "horario-de-turnos";
type Cambios = ReturnType<typeof useCambios>;
/** Cada parte sin su clave, que se pone al guardar. */
type SinClave<P> = P extends unknown ? Omit<P, "clave"> : never;
type Cambio = SinClave<ParteDelHorario>;

/** «Horario de turnos»: de qué hora a qué hora, cuántos por día, un solo día con otro límite y lo que dice la tele al acabarse. */
export function HorarioDeTurnos({
  abierto,
  alCerrar,
  atencion,
  cambios,
}: {
  abierto: boolean;
  alCerrar: () => void;
  atencion: Atencion;
  cambios: Cambios;
}) {
  const { guardar: guardarCambio, ocupado, error, limpiar } = cambios;
  const { abrir, tarjeta } = useTarjetaDeChoque(limpiar);
  // La misma parte, reintentada, lleva la misma clave aunque las demás ya hayan quedado.
  const claves = useRef(new Map<string, string>());
  const claveDe = (c: Cambio) => {
    const huella = JSON.stringify(c);
    const clave = claves.current.get(huella) ?? crypto.randomUUID();
    claves.current.set(huella, clave);
    return clave;
  };

  function cerrar() {
    limpiar();
    alCerrar();
  }

  function mandar(partes: Cambio[]) {
    if (!partes.length) return cerrar();
    let choco = false;
    guardarCambio(
      async () => {
        const r = await guardarHorarioDeTurnos(
          partes.map((p) => ({ ...p, clave: claveDe(p) }) as ParteDelHorario),
        );
        if (r.ok || !r.choque || r.parte === undefined) return r;
        choco = true;
        const { choque, parte } = r;
        claves.current.clear();
        abrir(choque, {
          modo: "elegir",
          ...textos(choque, partes[parte], atencion.hoy),
          alPoner: () =>
            mandar(
              partes
                .slice(parte)
                .map((p, i) =>
                  i ? p : ({ ...p, visto: vistoTrasChoque<object>(p.visto, choque) } as Cambio),
                ),
            ),
          alDejar: () => mandar(partes.slice(parte + 1)),
        });
        return { ok: true as const, valor: undefined };
      },
      () => (choco ? null : { mensaje: "Horario guardado." }),
      (ok) => {
        if (!ok || choco) return;
        claves.current.clear();
        alCerrar();
      },
    );
  }

  return (
    <>
      <Hoja
        abierto={abierto}
        alCerrar={cerrar}
        titulo="Horario de turnos"
        cerrarConGesto={!ocupado}
        acciones={
          <Boton
            type="submit"
            form={FORMULARIO}
            tamano="grande"
            ancho="completo"
            cargando={ocupado}
          >
            Guardar
          </Boton>
        }
      >
        {abierto ? <Formulario atencion={atencion} error={error} alGuardar={mandar} /> : null}
      </Hoja>
      {tarjeta}
    </>
  );
}

function textos(choque: Choque, p: Cambio, hoy: string) {
  const comunes = { mio: p.nuevo, visto: p.visto };
  if (p.que === "horario")
    return {
      descripcion: "Horario de turnos",
      ...textosDelChoque(choque, {
        ...comunes,
        nombres: NOMBRES_DEL_SERVICIO,
        escribir: escribirDatoDelServicio,
      }),
    };
  return p.que === "dia"
    ? {
        descripcion: nombreDelDia(p.fecha, hoy),
        ...textosDelChoque(choque, {
          ...comunes,
          nombres: NOMBRES_DEL_DIA,
          escribir: escribirCupo,
        }),
      }
    : {
        descripcion: "Cuando se acaban los turnos",
        ...textosDelChoque(choque, {
          ...comunes,
          nombres: NOMBRES_DEL_MENSAJE,
          escribir: escribirMensaje,
        }),
      };
}

const nombreDelDia = (fecha: string, hoy: string) =>
  fecha === hoy ? "Hoy" : fechaCorta(fecha, Number(hoy.slice(0, 4)));
/** El reloj del navegador no sabe de 24:00: el fin del día se escribe 00:00. */
const alReloj = (cierra: string) => (cierra === "24:00" ? "00:00" : cierra);
const delReloj = (hora: string) => (hora === "00:00" ? "24:00" : hora);

function Formulario({
  atencion,
  error,
  alGuardar,
}: {
  atencion: Atencion;
  error: string | null;
  alGuardar: (partes: Cambio[]) => void;
}) {
  // Lo que se veía al abrir, aunque la pantalla se ponga al día mientras tanto.
  const [visto] = useState(atencion);
  const partida = visto.config ?? TURNOS_INICIALES;
  const [abre, setAbre] = useState(partida.abre);
  const [cierra, setCierra] = useState(partida.cierra);
  const [cupo, setCupo] = useState(String(partida.cupo));
  const [dias, setDias] = useState(visto.dias);
  const [fecha, setFecha] = useState(visto.hoy);
  const [deEseDia, setDeEseDia] = useState("");
  const [mensaje, setMensaje] = useState(visto.mensaje ?? "");
  const [aviso, setAviso] = useState<string | null>(null);

  function guardar() {
    const config = { ...partida, abre, cierra, cupo: cupo === "" ? Number.NaN : Number(cupo) };
    const limites = deEseDia.trim() ? { ...dias, [fecha]: Number(deEseDia) } : dias;
    const falta =
      errorDelHorario({ config, dias: limites, mensaje }) ??
      (deEseDia.trim() && !(fecha >= visto.hoy) ? "Elige un día de hoy en adelante." : null);
    setAviso(falta);
    if (falta) return;

    const partes: Cambio[] = [];
    // Con los turnos apagados se manda todo; si no, solo lo que se tocó.
    const antes = datosDelHorario(visto.config);
    const nuevo = datosDelHorario(config);
    const tocados = Object.keys(nuevo).filter(
      (d) => !visto.config || String(nuevo[d]) !== String(antes[d]),
    );
    const solo = (d: typeof nuevo) => Object.fromEntries(tocados.map((k) => [k, d[k]]));
    if (tocados.length)
      partes.push({ que: "horario", nuevo: solo(nuevo), visto: congelar(solo(antes)) });
    for (const dia of new Set([...Object.keys(visto.dias), ...Object.keys(limites)])) {
      const [era, es] = [visto.dias[dia] ?? null, limites[dia] ?? null];
      if (era !== es)
        partes.push({
          que: "dia",
          fecha: dia,
          nuevo: { cupo: es },
          visto: congelar({ cupo: era }),
        });
    }
    const dice = mensaje.trim().replace(/\s+/g, " ") || null;
    if (dice !== visto.mensaje)
      partes.push({
        que: "mensaje",
        nuevo: { mensaje: dice },
        visto: congelar({ mensaje: visto.mensaje }),
      });
    alGuardar(partes);
  }

  const conLimite = Object.entries(dias).sort(([a], [b]) => a.localeCompare(b));
  return (
    <form
      id={FORMULARIO}
      noValidate
      className="flex flex-col gap-5 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Campo
          etiqueta="Desde"
          type="time"
          value={abre}
          onChange={(e) => setAbre(e.currentTarget.value)}
        />
        <Campo
          etiqueta="Hasta"
          type="time"
          value={alReloj(cierra)}
          onChange={(e) => setCierra(delReloj(e.currentTarget.value))}
        />
      </div>
      <Campo
        variante="numero"
        etiqueta="Turnos por día"
        inputMode="numeric"
        value={cupo}
        onChange={(e) => setCupo(e.currentTarget.value)}
      />
      <Lista>
        <FilaLista titulo="Días" valor={describirDias(partida.dias)} href={RUTA_HORARIO_JEFATURA} />
      </Lista>
      <fieldset className="flex flex-col gap-3">
        <legend className="pb-2 text-encabezado font-semibold">Un solo día con otro límite</legend>
        {conLimite.length ? (
          <Lista>
            {conLimite.map(([dia, n]) => (
              <FilaLista
                key={dia}
                titulo={nombreDelDia(dia, visto.hoy)}
                valor={escribirCupo("", n)}
                extremo={
                  <button
                    type="button"
                    aria-label={`Quitar el límite: ${nombreDelDia(dia, visto.hoy)}`}
                    className="grid size-11 place-items-center text-rojo-texto"
                    onClick={() =>
                      setDias(Object.fromEntries(conLimite.filter(([d]) => d !== dia)))
                    }
                  >
                    <Icono nombre="basura" tamano={18} />
                  </button>
                }
              />
            ))}
          </Lista>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <Campo
            etiqueta="Día"
            type="date"
            min={visto.hoy}
            value={fecha}
            onChange={(e) => setFecha(e.currentTarget.value)}
          />
          <Campo
            variante="numero"
            etiqueta="Turnos ese día"
            inputMode="numeric"
            placeholder="Igual"
            value={deEseDia}
            onChange={(e) => setDeEseDia(e.currentTarget.value)}
          />
        </div>
      </fieldset>
      <Campo
        etiqueta="Mensaje cuando se acaban"
        value={mensaje}
        maxLength={LARGO_MENSAJE}
        placeholder={mensajeDeFabrica(visto)}
        onChange={(e) => setMensaje(e.currentTarget.value)}
        error={aviso ?? error}
      />
    </form>
  );
}
