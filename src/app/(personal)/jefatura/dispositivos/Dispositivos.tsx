"use client";

import { useState, type ReactNode } from "react";
import { Alerta, EstadoVacio, FilaLista, Lista, Menu, Pantalla, useZona } from "@/componentes/ui";
import { fechaHoraEn } from "@/lib/dominio/fechas";
import { aparato } from "@/lib/acceso/accesos-jefatura";
import { etiquetaProveedor } from "@/lib/acceso/proveedor";
import { TIPOS_PERSONAL } from "@/lib/dominio/plantilla";
import { crearEnlacePiso, revocarDispositivo } from "../acciones";
import { EnlaceNuevo } from "../_componentes/EnlaceNuevo";
import type { Dispositivo } from "../datos";
import { useCambios } from "../_componentes/useCambios";

const AMBITOS: Record<string, string> = {
  personal: "Personal",
  quirofano: "Quirófano",
  kiosko: "Kiosko",
  pantalla: "Pantalla",
  // Proveedor de material (0819): sus equipos son del servicio que lo dio de alta.
  proveedor: "Proveedor",
};

/**
 * Dispositivos con acceso al servicio: aquí se ve quién está dentro, se cierra un dispositivo
 * suelto y se crea el enlace de la computadora del piso. Lo de cada persona (códigos, sus equipos,
 * su foto) vive en Jefatura › Accesos.
 */
export function Dispositivos({
  dispositivos,
  incrustado = false,
}: {
  dispositivos: Dispositivo[];
  /**
   * Dentro de otra pantalla (Configuración › Personas y acceso › Equipos, entrega 2A): sin su
   * propia Pantalla ni el renglón «Ir a Accesos» (lo de cada persona está en su ficha, al lado).
   * Por omisión, la pantalla de siempre.
   */
  incrustado?: boolean;
}) {
  const zona = useZona();
  const [revocar, setRevocar] = useState<Dispositivo | null>(null);
  const [piso, setPiso] = useState<"confirmar" | string | null>(null);
  const { guardar, avisos, ocupado } = useCambios();
  const compartidas = dispositivos.filter((d) => d.compartida).length;
  const Envoltura = incrustado ? SinPantalla : PantallaDispositivos;
  return (
    <Envoltura>
      <div className="flex flex-col gap-8 pb-8">
        {avisos}

        {incrustado ? null : (
          <Lista
            titulo="Personas"
            pie="Cada quien entra con su nombre y su PIN. Los códigos, sus equipos y su foto se ven en Accesos."
          >
            <FilaLista
              href="/jefatura/accesos"
              icono="candado"
              colorIcono="gris"
              titulo="Ir a Accesos"
            />
          </Lista>
        )}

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
                  detalle={(d.ambito === "proveedor"
                    ? // «Proveedor · empresa» (0820): el ámbito ya lo dice.
                      [
                        etiquetaProveedor(d.empresa),
                        d.etiqueta ?? a.nombre,
                        fechaHoraEn(new Date(d.ultimoUso), zona),
                      ]
                    : [
                        !d.compartida && d.personaTipo ? TIPOS_PERSONAL[d.personaTipo] : null,
                        d.etiqueta ?? a.nombre,
                        AMBITOS[d.ambito] ?? d.ambito,
                        fechaHoraEn(new Date(d.ultimoUso), zona),
                      ]
                  )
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
    </Envoltura>
  );
}

function PantallaDispositivos({ children }: { children: ReactNode }) {
  return (
    <Pantalla titulo="Dispositivos" subtitulo="Quién tiene acceso en este momento">
      {children}
    </Pantalla>
  );
}

function SinPantalla({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
