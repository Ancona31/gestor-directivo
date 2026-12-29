"use client";

import { useState } from "react";
import {
  cambiarEvento,
  cambiarUnDia,
  crearEvento,
  quitarEvento,
  regresarEvento,
} from "@/app/(personal)/administrativo/acciones";
import { Boton, Campo, Interruptor, Selector } from "@/componentes/ui";
import {
  TIPOS_EVENTO_AGENDA,
  type DatosEvento,
  type EventoAgenda,
  type TipoEventoAgenda,
} from "@/lib/dominio/agenda";
import {
  duracionesDesde,
  horarioEvento,
  nombreEvento,
  textoDuracion,
  textoMinuto,
} from "@/lib/dominio/agenda-calendario";
import {
  enPalabras,
  escribirEvento,
  loTocado,
  losMismos,
  textoEvento,
} from "@/lib/dominio/agenda-captura";
import { congelar, vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import { diasEntre, sumarDias } from "@/lib/dominio/quirofano/dia";
import { Opciones, UnDia } from "./partes";
import type { InicioAlta, Taller } from "./taller";
import type { FormaCaptura } from "./useFormAusencia";
import type { Lecturas } from "./useLeido";

const TIPOS = (Object.keys(TIPOS_EVENTO_AGENDA) as TipoEventoAgenda[]).map((valor) => ({
  valor,
  etiqueta: TIPOS_EVENTO_AGENDA[valor],
}));
/** De 07:00 a 19:30, cada media hora. */
const HORAS = Array.from({ length: 26 }, (_, i) => textoMinuto(420 + i * 30));

/** Lo que guarda la base de ese evento: el día es el primero de la serie. */
export const datosDeEvento = (e: EventoAgenda): DatosEvento => ({
  tipo: e.tipo,
  nombre: e.nombre,
  dia: e.serie,
  hora: e.hora,
  duracion: e.duracion,
  semanal: e.semanal,
});

/** Sesión, junta, COCOIT, clase u otro. Con `edita`, el día de ese evento que se abrió. */
export function useFormEvento({
  t,
  lecturas,
  inicio,
  edita,
}: {
  t: Taller;
  lecturas: Lecturas;
  inicio: InicioAlta;
  edita: EventoAgenda | null;
}): FormaCaptura {
  const { guardarEnAgenda } = t;
  const [dia, setDia] = useState(edita?.dia ?? inicio.dia);
  const [mes, setMes] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoEventoAgenda>(edita?.tipo ?? "sesion");
  const [nombre, setNombre] = useState(edita?.nombre ?? "");
  const [hora, setHora] = useState(edita?.hora ?? inicio.hora ?? "08:00");
  const [dura, setDura] = useState(edita?.duracion ?? 60);
  const [semanal, setSemanal] = useState(edita?.semanal ?? false);
  const [alAbrir] = useState(() => edita && congelar(datosDeEvento(edita)));

  const duraciones = duracionesDesde(hora, edita?.duracion ?? 60);
  const datos: DatosEvento = {
    tipo,
    nombre: nombre.replace(/\s+/g, " ").trim() || null,
    dia,
    hora,
    // Si a esa hora ya no cabe, lo más que cabe.
    duracion: duraciones.includes(dura) ? dura : duraciones[duraciones.length - 1],
    semanal,
  };
  const completo = tipo !== "otro" || !!datos.nombre;
  const listo = () => {
    t.cerrar();
    t.irA(dia, "eventos");
  };

  function crear() {
    guardarEnAgenda({
      nombre: "Guardar el evento",
      accion: crearEvento,
      args: (clave) => [datos, clave],
      alGuardar: ({ id }) => {
        listo();
        return {
          mensaje: "Evento guardado",
          deshacer: () =>
            guardarEnAgenda({
              nombre: "Deshacer el evento",
              accion: quitarEvento,
              args: (clave) => [id, { visto: congelar(datos), clave }],
              alGuardar: () => ({ mensaje: "Se quitó el evento" }),
            }),
        };
      },
    });
  }

  const tarjeta = (tuyo: string, alPoner: () => void) => ({
    modo: "elegir" as const,
    titulo: "El evento ya cambió",
    descripcion: edita ? textoEvento(edita) : "",
    escribir: escribirEvento,
    tuyo,
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
    alDejar: t.cerrar,
    alPoner,
  });

  function cambiarTodos({ id, dia: abierto }: EventoAgenda, visto: Visto<DatosEvento>) {
    // Una serie se mueve completa lo mismo que se movió este día; si deja de repetirse, queda este.
    const suDia = visto.semanal && semanal ? sumarDias(visto.dia, diasEntre(abierto, dia)) : dia;
    const nuevos = loTocado<DatosEvento>(visto, { ...datos, dia: suDia });
    if (!Object.keys(nuevos).length) return t.cerrar();
    const dejaDeRepetirse = visto.semanal && !semanal;
    guardarEnAgenda({
      nombre: "Cambiar el evento",
      accion: cambiarEvento,
      args: (clave) => [id, nuevos, { visto, clave }],
      alChocar: (c) =>
        tarjeta(enPalabras(nuevos, escribirEvento), () =>
          edita ? cambiarTodos(edita, vistoTrasChoque(visto, c)) : undefined,
        ),
      alGuardar: () => {
        listo();
        return {
          mensaje: dejaDeRepetirse ? "El evento ya no se repite" : "Evento cambiado",
          // Al dejar de repetirse se olvidan los días quitados: deshacer no la dejaría igual.
          deshacer: dejaDeRepetirse
            ? undefined
            : () =>
                guardarEnAgenda({
                  nombre: "Deshacer el cambio del evento",
                  accion: cambiarEvento,
                  args: (clave) => [
                    id,
                    losMismos<DatosEvento>(nuevos, visto),
                    { visto: congelar(nuevos), clave },
                  ],
                  alGuardar: () => ({ mensaje: "El evento volvió a como estaba" }),
                }),
        };
      },
    });
  }

  function cambiarEste(e: EventoAgenda, visto: Visto<DatosEvento>) {
    const aparte = { ...datos, semanal: false };
    if (textoEvento(aparte) === textoEvento(e)) return t.cerrar();
    guardarEnAgenda({
      nombre: "Cambiar el evento de ese día",
      accion: cambiarUnDia,
      args: (clave) => [e.id, e.dia, aparte, { visto, clave }],
      alChocar: (c) =>
        tarjeta(textoEvento(aparte), () => cambiarEste(e, vistoTrasChoque(visto, c))),
      alGuardar: ({ id }) => {
        listo();
        return {
          mensaje: "Cambió solo ese día",
          deshacer: () =>
            guardarEnAgenda({
              nombre: "Deshacer el cambio de ese día",
              accion: regresarEvento,
              args: () => [e.id, e.dia, { id, visto: congelar(aparte) }],
              repetible: false,
              alGuardar: () => ({ mensaje: "Ese día volvió a como estaba" }),
            }),
        };
      },
    });
  }

  const boton = { cargando: t.guardando, disabled: !completo, ancho: "completo" as const };
  return {
    escrito: !!edita || !!nombre,
    pie:
      edita && alAbrir ? (
        edita.semanal ? (
          <div className="grid grid-cols-2 gap-2">
            <Boton {...boton} variante="secundario" onClick={() => cambiarEste(edita, alAbrir)}>
              Solo este día
            </Boton>
            <Boton {...boton} onClick={() => cambiarTodos(edita, alAbrir)}>
              Todos
            </Boton>
          </div>
        ) : (
          <Boton {...boton} onClick={() => cambiarTodos(edita, alAbrir)}>
            Guardar
          </Boton>
        )
      ) : (
        <Boton {...boton} onClick={crear}>
          Guardar
        </Boton>
      ),
    cuerpo: (
      <>
        <UnDia
          dia={dia}
          alCambiar={setDia}
          mes={mes}
          alCambiarMes={setMes}
          leido={lecturas.leido}
        />
        <Opciones
          etiqueta="Tipo de evento"
          opciones={TIPOS}
          valor={tipo}
          alElegir={(v) => setTipo(v as TipoEventoAgenda)}
        />
        <Campo
          etiqueta={tipo === "otro" ? "Nombre" : "Nombre (opcional)"}
          value={nombre}
          placeholder={tipo === "otro" ? undefined : nombreEvento({ tipo, nombre: null })}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => setNombre(e.currentTarget.value)}
        />
        <div className="grid grid-cols-2 gap-2">
          <Selector
            etiqueta="Empieza"
            opciones={[...new Set([...HORAS, hora])].sort().map((h) => ({ valor: h, etiqueta: h }))}
            value={hora}
            onChange={(e) => setHora(e.currentTarget.value)}
          />
          <Selector
            etiqueta="Dura"
            opciones={duraciones.map((d) => ({ valor: String(d), etiqueta: textoDuracion(d) }))}
            value={String(datos.duracion)}
            onChange={(e) => setDura(Number(e.currentTarget.value))}
          />
        </div>
        <p className="ca-leve" aria-live="polite">{`De ${horarioEvento(datos)}`}</p>
        <Interruptor
          etiqueta="Se repite cada semana"
          checked={semanal}
          onChange={(e) => setSemanal(e.currentTarget.checked)}
        />
      </>
    ),
  };
}
