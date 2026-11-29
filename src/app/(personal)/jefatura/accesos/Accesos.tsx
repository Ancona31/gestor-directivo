"use client";

import { useState, useTransition } from "react";
import {
  Alerta,
  Aviso,
  Boton,
  EstadoVacio,
  FilaLista,
  Lista,
  Menu,
  Modal,
  Notificacion,
  Pantalla,
  copiarTexto,
} from "@/componentes/ui";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import { generarEnlacePersonal } from "@/lib/servidor/jefatura";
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
 * Enlace del servicio y dispositivos con acceso. El enlace se muestra una sola vez al crearlo
 * (la base guarda su huella); crear uno nuevo saca a todos los que entraron con el anterior.
 */
export function Accesos({ dispositivos }: { dispositivos: Dispositivo[] }) {
  const [confirmarEnlace, setConfirmarEnlace] = useState(false);
  const [enlace, setEnlace] = useState<string | null>(null);
  const [errorEnlace, setErrorEnlace] = useState<string | null>(null);
  const [revocar, setRevocar] = useState<Dispositivo | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [creando, iniciar] = useTransition();
  const { guardar, avisos } = useCambios();
  const personales = dispositivos.filter(
    (d) => d.ambito === "personal" || d.ambito === "quirofano",
  );

  function crearEnlace() {
    setConfirmarEnlace(false);
    setErrorEnlace(null);
    iniciar(async () => {
      const r = await generarEnlacePersonal();
      if ("enlace" in r) setEnlace(r.enlace);
      else setErrorEnlace(r.error);
    });
  }

  return (
    <Pantalla
      titulo="Accesos"
      subtitulo="Enlace del servicio y dispositivos"
      volver={{ href: "/jefatura", etiqueta: "Jefatura" }}
    >
      <div className="flex flex-col gap-8 pb-8">
        {avisos}
        {errorEnlace ? (
          <Aviso tono="error" titulo="No se creó el enlace" anunciar="urgente">
            {errorEnlace}
          </Aviso>
        ) : null}

        <Lista
          titulo="Enlace del personal"
          pie="Residentes y médicos lo abren en su celular, eligen su nombre y entran. Compártelo solo con el personal del servicio."
        >
          <FilaLista
            accion
            titulo={creando ? "Creando enlace…" : "Crear enlace nuevo…"}
            deshabilitada={creando}
            onClick={() => (personales.length ? setConfirmarEnlace(true) : crearEnlace())}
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
        abierto={confirmarEnlace}
        alCerrar={() => setConfirmarEnlace(false)}
        icono="escudo"
        tonoIcono="naranja"
        titulo="¿Crear un enlace nuevo?"
        mensaje={`El enlace anterior deja de servir y ${personales.length} dispositivo${personales.length === 1 ? "" : "s"} tendrá${personales.length === 1 ? "" : "n"} que abrir el nuevo.`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmarEnlace(false) },
          { etiqueta: "Crear enlace", estilo: "destructiva", alElegir: crearEnlace },
        ]}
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

      <Modal
        abierto={enlace !== null}
        alCerrar={() => setEnlace(null)}
        titulo="Enlace nuevo"
        descripcion="Cópialo ahora: por seguridad no se vuelve a mostrar."
        tamano="chico"
        acciones={
          <>
            <Boton
              tamano="grande"
              icono="copiar"
              onClick={async () => {
                if (enlace && (await copiarTexto(enlace))) setCopiado(true);
              }}
            >
              Copiar enlace
            </Boton>
            <Boton variante="gris" tamano="grande" onClick={() => setEnlace(null)}>
              Listo
            </Boton>
          </>
        }
      >
        <p
          data-enlace
          className="esquina-continua rounded-grupo bg-relleno px-4 py-3 text-subencabezado break-all text-texto select-all"
        >
          {enlace}
        </p>
      </Modal>

      <Notificacion
        visible={copiado}
        alCerrar={() => setCopiado(false)}
        titulo="Enlace copiado"
        icono="copiar"
        tono="verde"
        duracion={2600}
      />
    </Pantalla>
  );
}
