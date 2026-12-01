"use client";

import { useState } from "react";
import { Alerta, EstadoVacio, FilaLista, Lista, Menu, Pantalla } from "@/componentes/ui";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { TIPOS_PERSONAL } from "@/lib/dominio/plantilla";
import { crearEnlacePiso, revocarDispositivo } from "../acciones";
import { EnlaceNuevo } from "../_componentes/EnlaceNuevo";
import type { Dispositivo } from "../datos";
import { useCambios } from "../_componentes/useCambios";

/** "iPhone · Safari", "Mac · Chrome"…: lo justo para reconocer el aparato. */
function aparato(navegador: string | null): {
  nombre: string;
  icono: "telefono" | "barra-lateral";
} {
  const ua = navegador ?? "";
  const movil = /iPhone|Android|Mobile/i.test(ua);
  const sistema = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : "Dispositivo";
  const programa = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : null;
  return {
    nombre: programa ? `${sistema} · ${programa}` : sistema,
    icono: movil || /iPad/.test(ua) ? "telefono" : "barra-lateral",
  };
}

const AMBITOS: Record<string, string> = {
  personal: "Personal",
  quirofano: "Quirófano",
  kiosko: "Kiosko",
  pantalla: "Pantalla",
};

/**
 * Dispositivos con acceso al servicio. Los enlaces son por persona (0050) y se administran en
 * la ficha de cada una; aquí se ve quién está dentro y se cierra un dispositivo suelto.
 */
export function Dispositivos({ dispositivos }: { dispositivos: Dispositivo[] }) {
  const [revocar, setRevocar] = useState<Dispositivo | null>(null);
  const [piso, setPiso] = useState<"confirmar" | string | null>(null);
  const { guardar, avisos, ocupado } = useCambios();
  const compartidas = dispositivos.filter((d) => d.compartida).length;
  return (
    <Pantalla titulo="Dispositivos" subtitulo="Quién tiene acceso en este momento">
      <div className="flex flex-col gap-8 pb-8">
        {avisos}

        <Lista
          titulo="Enlaces"
          pie="Cada persona tiene su propio enlace: se crea, se copia y se regenera en su ficha de la plantilla."
        >
          <FilaLista
            href="/jefatura/plantilla"
            icono="persona"
            colorIcono="verde"
            titulo="Ir a la plantilla"
          />
        </Lista>

        <Lista
          titulo="Computadora del piso"
          pie="Se abre una vez en la computadora compartida. Para capturar, cada quien elige su nombre y pone su PIN; se bloquea a los 3 minutos sin uso. Crear uno nuevo saca a la computadora anterior."
        >
          <FilaLista
            icono="barra-lateral"
            colorIcono="gris"
            titulo="Computadoras del piso con acceso"
            valor={String(compartidas)}
          />
          <FilaLista
            accion
            titulo={ocupado ? "Creando enlace…" : "Crear enlace de la computadora del piso…"}
            deshabilitada={ocupado}
            onClick={() => setPiso("confirmar")}
          />
        </Lista>

        <Lista
          titulo={`Dispositivos con acceso · ${dispositivos.length}`}
          pie="Cerrar un dispositivo lo saca en su siguiente toque."
        >
          {dispositivos.length === 0 ? (
            <li className="px-4 py-6">
              <EstadoVacio
                icono="telefono"
                titulo="Nadie ha entrado todavía"
                descripcion="Crea el enlace y compártelo con el personal."
              />
            </li>
          ) : (
            dispositivos.map((d) => {
              const a = aparato(d.navegador);
              return (
                <FilaLista
                  key={d.id}
                  icono={a.icono}
                  colorIcono="gris"
                  titulo={
                    d.compartida ? "Computadora del piso" : (d.persona ?? "Sin nombre elegido")
                  }
                  detalle={[
                    !d.compartida && d.personaTipo ? TIPOS_PERSONAL[d.personaTipo] : null,
                    d.etiqueta ?? a.nombre,
                    AMBITOS[d.ambito] ?? d.ambito,
                    fechaHoraMerida(new Date(d.ultimoUso)),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  accesorio={
                    <Menu
                      etiqueta={`Opciones de ${d.persona ?? a.nombre}`}
                      claseDisparador="relative inline-flex size-9 items-center justify-center rounded-full text-acento active:bg-relleno after:absolute after:-inset-1 after:content-['']"
                      opciones={[
                        {
                          etiqueta: "Cerrar este dispositivo",
                          icono: "basura",
                          destructiva: true,
                          alElegir: () => setRevocar(d),
                        },
                      ]}
                    />
                  }
                />
              );
            })
          )}
        </Lista>
      </div>

      <Alerta
        abierto={piso === "confirmar"}
        alCerrar={() => setPiso(null)}
        icono="barra-lateral"
        tonoIcono="naranja"
        titulo="¿Crear el enlace de la computadora del piso?"
        mensaje="Si ya había una computadora del piso con acceso, queda fuera."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setPiso(null) },
          {
            etiqueta: "Crear",
            alElegir: () => {
              setPiso(null);
              guardar(
                () => crearEnlacePiso(),
                (r) => {
                  setPiso(r.enlace);
                  return { mensaje: "Enlace de la computadora del piso creado." };
                },
              );
            },
          },
        ]}
      />

      <EnlaceNuevo
        enlace={piso && piso !== "confirmar" ? piso : null}
        nombre="la computadora del piso"
        titulo="Enlace de la computadora del piso"
        descripcion="Ábrelo en la computadora compartida. No se vuelve a mostrar; si se pierde, crea otro."
        alCerrar={() => setPiso(null)}
      />

      <Alerta
        abierto={revocar !== null}
        alCerrar={() => setRevocar(null)}
        icono="telefono"
        tonoIcono="rojo"
        titulo={`¿Cerrar el dispositivo de ${revocar?.persona ?? "esta persona"}?`}
        mensaje="Tendrá que volver a abrir el enlace del servicio para entrar."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setRevocar(null) },
          {
            etiqueta: "Cerrar",
            estilo: "destructiva",
            alElegir: () => {
              const d = revocar;
              setRevocar(null);
              if (d)
                guardar(
                  () => revocarDispositivo(d.id),
                  () => ({ mensaje: `Se cerró el dispositivo de ${d.persona ?? "sin nombre"}.` }),
                );
            },
          },
        ]}
      />
    </Pantalla>
  );
}
