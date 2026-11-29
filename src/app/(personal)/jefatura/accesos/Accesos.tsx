"use client";

import { useState } from "react";
import { Alerta, EstadoVacio, FilaLista, Lista, Menu, Pantalla } from "@/componentes/ui";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { revocarDispositivo } from "../acciones";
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
 * Dispositivos con acceso al servicio. Los enlaces son por persona (0032) y se administran en
 * la ficha de cada una; aquí se ve quién está dentro y se cierra un dispositivo suelto.
 */
export function Accesos({ dispositivos }: { dispositivos: Dispositivo[] }) {
  const [revocar, setRevocar] = useState<Dispositivo | null>(null);
  const { guardar, avisos } = useCambios();
  return (
    <Pantalla
      titulo="Dispositivos"
      subtitulo="Quién tiene acceso en este momento"
      volver={{ href: "/jefatura", etiqueta: "Jefatura" }}
    >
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
                  titulo={d.persona ?? "Sin nombre elegido"}
                  detalle={`${d.etiqueta ?? a.nombre} · ${AMBITOS[d.ambito] ?? d.ambito} · ${fechaHoraMerida(new Date(d.ultimoUso))}`}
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
