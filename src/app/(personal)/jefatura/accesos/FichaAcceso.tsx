"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Aviso,
  Avatar,
  FilaLista,
  Hoja,
  Icono,
  Insignia,
  Lista,
  Menu,
  useZona,
} from "@/componentes/ui";
import {
  aparato,
  cuandoFue,
  diaCorto,
  insigniasDe,
  TEXTO_EVENTO,
  textoGrupo,
  textoSinCodigo,
  tipoDeCodigoPara,
  type AccionAcceso,
  type PersonaAcceso,
} from "@/lib/acceso/accesos-jefatura";
import { horaDe } from "@/lib/acceso/cuando";
import { fechaEn } from "@/lib/dominio/fechas";
import { iniciales } from "@/lib/dominio/plantilla";
import { leerTelefono } from "@/lib/servidor/envio-codigos";
import { CambiarTelefono } from "../../_acceso/CambiarTelefono";
import { MandarCodigo } from "../../_acceso/MandarCodigo";
import type { EmpresaProveedora } from "@/lib/acceso/proveedor";
import { revocarDispositivo } from "../acciones";
import { CambiarDatosProveedor } from "./CambiarDatosProveedor";
import { fichaDeAcceso, type EquipoDePersona, type EventoDePersona } from "./acciones";
import { TONO_INSIGNIA } from "./tonos";
import { noHuboRespuesta, guardarAccion } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

export type VistaFicha = "ficha" | "codigo" | "telefono" | "datos";

/** Lo que la ficha pide a la pantalla (cerrar equipos, fecha de fin, foto, baja…). */
export type PedidoFicha = AccionAcceso | "quitar_foto" | "baja";

/**
 * Ficha de una persona en Jefatura › Accesos (maqueta F1 y acceso-telegram.html, secciones 4A y
 * 5A): su estado, «Mandar código para crear PIN nuevo» (o «Mandar otro código de alta» a quien aún
 * no crea su PIN), su teléfono (completo solo aquí), sus equipos y su registro. Los flujos de
 * código y de teléfono son las piezas comunes de _acceso/ (MandarCodigo y CambiarTelefono). Un
 * proveedor tiene la MISMA ficha (sin foto), más «Cambiar datos» (nombre y empresa; maqueta 9A).
 */
export function FichaAcceso({
  persona,
  foto,
  vistaInicial,
  telegram,
  empresas = [],
  alCerrar,
  alPedir,
  alAviso,
  alImprimir,
  restablecer = false,
}: {
  persona: PersonaAcceso | null;
  foto: string | null;
  vistaInicial: VistaFicha;
  telegram: boolean;
  /** Empresas que ya existen (para «Cambiar datos» de un proveedor). */
  empresas?: readonly EmpresaProveedora[];
  alCerrar: () => void;
  alPedir: (pedido: PedidoFicha, persona: PersonaAcceso) => void;
  alAviso: (texto: string) => void;
  /** Código de alta a la hoja impresa (respaldo). */
  alImprimir: (persona: PersonaAcceso, codigo: string, venceEn: string) => void;
  /** Desde la ficha de Personas: «Restablecer PIN». */
  restablecer?: boolean;
}) {
  return (
    <Hoja
      abierto={persona !== null}
      alCerrar={alCerrar}
      titulo={persona?.nombre ?? ""}
      tituloLargo
      tamano="mediano"
    >
      {persona ? (
        <Contenido
          // Una ficha nueva por persona y por vista de entrada: sin estado de la anterior.
          key={`${persona.id}-${vistaInicial}`}
          persona={persona}
          foto={foto}
          vistaInicial={vistaInicial}
          telegram={telegram}
          empresas={empresas}
          alCerrar={alCerrar}
          alPedir={alPedir}
          alAviso={alAviso}
          alImprimir={alImprimir}
          restablecer={restablecer}
        />
      ) : null}
    </Hoja>
  );
}

function Contenido({
  persona: p,
  foto,
  vistaInicial,
  telegram,
  empresas,
  alCerrar,
  alPedir,
  alAviso,
  alImprimir,
  restablecer = false,
}: {
  persona: PersonaAcceso;
  foto: string | null;
  vistaInicial: VistaFicha;
  telegram: boolean;
  empresas: readonly EmpresaProveedora[];
  alCerrar: () => void;
  alPedir: (pedido: PedidoFicha, persona: PersonaAcceso) => void;
  alAviso: (texto: string) => void;
  alImprimir: (persona: PersonaAcceso, codigo: string, venceEn: string) => void;
  /** Desde la ficha de Personas: «Restablecer PIN». */
  restablecer?: boolean;
}) {
  const zona = useZona();
  const [vista, setVista] = useState<VistaFicha>(vistaInicial);
  const [error, setError] = useState<string | null>(null);
  const [telefono, setTelefono] = useState<string | null>(null);
  const tapado = p.telefonoTapado;
  const [datos, setDatos] = useState<{
    equipos: EquipoDePersona[];
    registro: EventoDePersona[];
  } | null>(null);
  const [, iniciar] = useTransition();
  const hoy = fechaEn(new Date(), zona);
  const anio = Number(hoy.slice(0, 4));
  const sinCodigo = textoSinCodigo(p, hoy, anio);
  const tipo = tipoDeCodigoPara(p);
  const volver = () => (vistaInicial === "ficha" ? setVista("ficha") : alCerrar());

  useEffect(() => {
    let vivo = true;
    void soloLeer(fichaDeAcceso, p.id)
      .catch(noHuboRespuesta)
      .then((r) => {
        if (vivo && r.ok) setDatos({ equipos: r.equipos, registro: r.registro });
      });
    return () => {
      vivo = false;
    };
  }, [p.id, p.equipos]);

  // El número completo, solo en la ficha (y solo si tiene).
  useEffect(() => {
    if (!tapado || p.grupo === "colegiada") return;
    let vivo = true;
    void soloLeer(leerTelefono, p.id)
      .catch(noHuboRespuesta)
      .then((r) => {
        if (vivo && r.ok) setTelefono(r.telefono);
      });
    return () => {
      vivo = false;
    };
  }, [p.id, p.grupo, tapado]);

  if (vista === "codigo") {
    return (
      <MandarCodigo
        persona={{ id: p.id, nombre: p.nombre, telefonoTapado: tapado }}
        tipo={tipo}
        restablecer={restablecer}
        telegram={telegram}
        foto={foto}
        alCerrar={alCerrar}
        alCancelar={volver}
        alAviso={alAviso}
        alImprimir={(codigo, venceEn) => {
          alImprimir(p, codigo, venceEn);
          alCerrar();
        }}
      />
    );
  }

  if (vista === "telefono") {
    return (
      <CambiarTelefono
        persona={{ id: p.id, nombre: p.nombre }}
        tieneTelefono={Boolean(tapado)}
        foto={foto}
        alCancelar={volver}
        alAviso={alAviso}
        // Guardado, la ficha se cierra (el aviso va a la pantalla, como en la maqueta 5A).
        alGuardado={alCerrar}
      />
    );
  }

  if (vista === "datos") {
    return (
      <CambiarDatosProveedor
        persona={{ id: p.id, nombre: p.nombre }}
        empresa={p.detalle ?? ""}
        ligada={p.ligada === true}
        referencia={p.referencia ?? null}
        empresas={empresas}
        alCancelar={volver}
        alAviso={alAviso}
        // Guardado, la ficha se cierra (el aviso va a la pantalla, como el teléfono).
        alGuardado={alCerrar}
      />
    );
  }

  const piso = p.grupo !== "colegiada" && p.estado !== "baja";
  return (
    <div className="flex flex-col gap-6 pb-4" data-vista-ficha="ficha">
      <div className="flex flex-col items-center gap-2 pt-1 text-center">
        <Avatar texto={iniciales(p.nombre)} semilla={p.id} tamano="grande" foto={foto} />
        <p className="text-subencabezado text-texto-secundario">{textoGrupo(p)}</p>
        <div className="flex flex-wrap justify-center gap-1.5">
          {insigniasDe(p, anio).map((i) => (
            <Insignia key={i.texto} tono={TONO_INSIGNIA[i.tono]}>
              {i.texto}
            </Insignia>
          ))}
        </div>
      </div>
      {error ? (
        <Aviso tono="error" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      {piso ? (
        <Lista pie="Solo sirve para alguien que ya está en la plantilla. No da de alta a nadie.">
          {sinCodigo ? (
            <FilaLista icono="reloj" colorIcono="gris" titulo={sinCodigo} />
          ) : (
            <FilaLista
              icono="enviar"
              colorIcono="azul"
              titulo={
                <span className="text-acento">
                  {tipo === "alta"
                    ? "Mandar otro código de alta"
                    : "Mandar código para crear PIN nuevo"}
                </span>
              }
              detalle={
                telegram && tapado
                  ? `Por Telegram al ${tapado}`
                  : tapado
                    ? "Se lo compartes tú"
                    : "Sin teléfono: se lo compartes tú"
              }
              chevron
              onClick={() => {
                setError(null);
                setVista("codigo");
              }}
            />
          )}
          <FilaLista
            icono="telefono"
            colorIcono="gris"
            titulo="Teléfono"
            detalle={
              <span className="tabular-nums">{tapado ? (telefono ?? tapado) : "Sin teléfono"}</span>
            }
            chevron
            onClick={() => setVista("telefono")}
          />
          {p.grupo === "proveedor" ? (
            <FilaLista
              icono="lapiz"
              colorIcono="gris"
              titulo="Cambiar datos"
              detalle="Nombre y empresa"
              chevron
              onClick={() => setVista("datos")}
            />
          ) : null}
          {p.codigo ? (
            <FilaLista
              icono="reloj"
              colorIcono="gris"
              titulo="Anular su código"
              detalle={
                p.codigo.tipo === "alta"
                  ? `Código de alta · válido hasta el ${diaCorto(p.codigo.venceEn, new Date(), zona)}`
                  : `Código para PIN nuevo · vence a las ${horaDe(p.codigo.venceEn, zona)}`
              }
              onClick={() => alPedir("anular_codigo", p)}
            />
          ) : null}
          {p.equipos > 0 ? (
            <FilaLista
              icono="telefono"
              colorIcono="gris"
              titulo="Cerrar sus equipos"
              detalle={`${p.equipos} ${p.equipos === 1 ? "equipo recordado" : "equipos recordados"}`}
              onClick={() => alPedir("cerrar_equipos", p)}
            />
          ) : null}
          {(p.estado === "termina_rotacion" && p.fuera === undefined) ||
          (p.grupo === "residente" && p.fin) ? (
            <FilaLista
              icono="calendario"
              colorIcono="gris"
              titulo="Cambiar fecha de fin"
              onClick={() => alPedir("fecha_fin", p)}
            />
          ) : null}
          {foto ? (
            <FilaLista
              icono="persona"
              colorIcono="gris"
              titulo="Quitar foto"
              onClick={() => alPedir("quitar_foto", p)}
            />
          ) : null}
        </Lista>
      ) : null}

      {datos?.equipos.length ? (
        <Lista titulo="Sus equipos">
          {datos.equipos.map((e) => {
            const a = aparato(e.navegador);
            return (
              <FilaLista
                key={e.id}
                icono={e.compartida ? "barra-lateral" : a.icono}
                colorIcono="gris"
                titulo={e.compartida ? "Computadora del piso" : (e.etiqueta ?? a.nombre)}
                detalle={`Último uso: ${cuandoFue(e.ultimoUso, new Date(), zona).toLowerCase()}`}
                accesorio={
                  e.compartida ? undefined : (
                    <Menu
                      etiqueta={`Opciones de ${e.etiqueta ?? a.nombre}`}
                      claseDisparador="relative inline-flex size-9 items-center justify-center rounded-full text-acento active:bg-relleno after:absolute after:-inset-1 after:content-['']"
                      opciones={[
                        {
                          etiqueta: "Cerrar este equipo",
                          icono: "basura",
                          destructiva: true,
                          alElegir: () =>
                            guardarAccion(
                              iniciar,
                              {
                                nombre: "Cerrar el equipo",
                                accion: revocarDispositivo,
                                args: () => [e.id],
                                repetible: false,
                              },
                              (r) => {
                                if (!r.ok) return setError(r.error);
                                setDatos((d) =>
                                  d ? { ...d, equipos: d.equipos.filter((x) => x.id !== e.id) } : d,
                                );
                                alAviso("Equipo cerrado.");
                              },
                            ),
                        },
                      ]}
                    />
                  )
                }
              />
            );
          })}
        </Lista>
      ) : null}

      {datos?.registro.length ? (
        <Lista titulo="Registro">
          {datos.registro.map((e, i) => (
            <FilaLista
              key={`${e.tipo}-${e.en}-${i}`}
              titulo={<span className="text-subencabezado">{TEXTO_EVENTO[e.tipo] ?? e.tipo}</span>}
              detalle={cuandoFue(e.en, new Date(), zona)}
            />
          ))}
        </Lista>
      ) : null}

      {piso ? (
        <Lista>
          <FilaLista accion destructiva titulo="Dar de baja…" onClick={() => alPedir("baja", p)} />
        </Lista>
      ) : (
        <p className="flex items-center justify-center gap-1.5 px-4 text-pie text-texto-secundario">
          <Icono nombre="info" tamano={14} />
          Su acceso lo administra el moderador de la colegiada.
        </p>
      )}
    </div>
  );
}
