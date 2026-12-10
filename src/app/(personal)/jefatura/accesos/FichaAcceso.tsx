"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Aviso,
  Avatar,
  Boton,
  FilaLista,
  Hoja,
  Icono,
  Insignia,
  Lista,
  Menu,
} from "@/componentes/ui";
import {
  aparato,
  cuandoFue,
  diaCorto,
  insigniasDe,
  nombreTres,
  TEXTO_EVENTO,
  textoGrupo,
  type AccionAcceso,
  type PersonaAcceso,
} from "@/lib/acceso/accesos-jefatura";
import { usarPasskey } from "@/lib/acceso/passkey-cliente";
import { paredMerida } from "@/lib/dominio/fechas";
import { iniciales } from "@/lib/dominio/plantilla";
import { anularCodigos, darCodigoPin } from "@/lib/servidor/codigos-jefatura";
import { opcionesVerificacionCuenta, verificarCuenta } from "@/lib/servidor/passkeys";
import { revocarDispositivo } from "../acciones";
import { fichaDeAcceso, type EquipoDePersona, type EventoDePersona } from "./acciones";
import { TONO_INSIGNIA } from "./tonos";

export type VistaFicha = "ficha" | "confirmar" | "codigo";

/** Lo que la ficha pide a la pantalla (códigos de la hoja, cerrar equipos, foto, baja…). */
export type PedidoFicha = AccionAcceso | "quitar_foto" | "baja";

/**
 * Ficha de una persona en Jefatura › Accesos (maqueta F1): su estado, las acciones del «⋯», sus
 * equipos y su registro. Aquí vive «Dar código para crear PIN nuevo»: confirmar con la huella o la
 * cara del jefe o del suplente → código de 10 minutos con su cuenta regresiva (se ve una sola vez,
 * en memoria) → «Listo» o «Anular este código».
 */
export function FichaAcceso({
  persona,
  foto,
  vistaInicial,
  alCerrar,
  alPedir,
  alAviso,
}: {
  persona: PersonaAcceso | null;
  foto: string | null;
  vistaInicial: VistaFicha;
  alCerrar: () => void;
  alPedir: (pedido: PedidoFicha, persona: PersonaAcceso) => void;
  alAviso: (texto: string) => void;
}) {
  return (
    <Hoja
      abierto={persona !== null}
      alCerrar={alCerrar}
      titulo={persona?.nombre ?? ""}
      tamano="mediano"
    >
      {persona ? (
        <Contenido
          // Una ficha nueva por persona y por vista de entrada: sin estado de la anterior.
          key={`${persona.id}-${vistaInicial}`}
          persona={persona}
          foto={foto}
          vistaInicial={vistaInicial}
          alCerrar={alCerrar}
          alPedir={alPedir}
          alAviso={alAviso}
        />
      ) : null}
    </Hoja>
  );
}

function useAhora(activo: boolean): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!activo) return;
    const t = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [activo]);
  return ahora;
}

function Contenido({
  persona: p,
  foto,
  vistaInicial,
  alCerrar,
  alPedir,
  alAviso,
}: {
  persona: PersonaAcceso;
  foto: string | null;
  vistaInicial: VistaFicha;
  alCerrar: () => void;
  alPedir: (pedido: PedidoFicha, persona: PersonaAcceso) => void;
  alAviso: (texto: string) => void;
}) {
  const [vista, setVista] = useState<VistaFicha>(vistaInicial);
  const [codigo, setCodigo] = useState<{ codigo: string; venceEn: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [datos, setDatos] = useState<{
    equipos: EquipoDePersona[];
    registro: EventoDePersona[];
  } | null>(null);
  const [ocupado, iniciar] = useTransition();
  const ahora = useAhora(vista === "codigo");
  const corto = nombreTres(p.nombre);
  const anio = new Date().getFullYear();

  useEffect(() => {
    let vivo = true;
    void fichaDeAcceso(p.id).then((r) => {
      if (vivo && r.ok) setDatos({ equipos: r.equipos, registro: r.registro });
    });
    return () => {
      vivo = false;
    };
  }, [p.id, p.equipos]);

  function confirmar() {
    setError(null);
    iniciar(async () => {
      const e = await usarPasskey(opcionesVerificacionCuenta, verificarCuenta);
      if (e) return setError(e);
      const r = await darCodigoPin(p.id);
      if (!r.ok) return setError(r.error);
      setCodigo({ codigo: r.codigo, venceEn: r.venceEn });
      setVista("codigo");
    });
  }

  if (vista === "confirmar") {
    return (
      <div className="flex flex-col gap-6 pb-4" data-vista-ficha="confirmar">
        <div className="flex flex-col items-center gap-3 pt-2 text-center">
          <Avatar texto={iniciales(p.nombre)} semilla={p.id} tamano="grande" foto={foto} />
          <h3 className="text-titulo-3 text-texto">¿Dar un código a {corto}?</h3>
        </div>
        <Aviso tono="info">
          Solo sirve para alguien que ya está en la plantilla. No da de alta a nadie.
        </Aviso>
        <Lista>
          <FilaLista titulo="Sirve para" valor="Crear un PIN nuevo" />
          <FilaLista titulo="Dura" valor="10 minutos, una vez" />
          <FilaLista titulo="Se avisa a" valor={corto} />
        </Lista>
        <p className="-mt-3 px-4 text-pie text-texto-secundario">
          Dáselo en persona. Queda registrado quién lo dio y cuándo.
        </p>
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        <div className="flex flex-col gap-2.5">
          <Boton
            ancho="completo"
            tamano="grande"
            icono="escudo"
            cargando={ocupado}
            textoCargando="Confirmando…"
            onClick={confirmar}
          >
            Confirmar con huella o cara
          </Boton>
          <Boton
            ancho="completo"
            variante="plano"
            onClick={() => (vistaInicial === "confirmar" ? alCerrar() : setVista("ficha"))}
          >
            Cancelar
          </Boton>
        </div>
      </div>
    );
  }

  if (vista === "codigo" && codigo) {
    const resta = Math.max(0, Math.round((Date.parse(codigo.venceEn) - ahora) / 1000));
    const mmss = `${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, "0")}`;
    return (
      <div className="flex flex-col gap-5 pb-4" data-vista-ficha="codigo">
        <h3 className="pt-2 text-center text-titulo-3 text-texto">Código para {corto}</h3>
        <div
          data-codigo-pin=""
          aria-label={`Código ${codigo.codigo.replace(/\s/g, "").split("").join(" ")}`}
          className="rounded-2xl bg-superficie px-2 py-[18px] text-center font-mono text-[2.875rem] leading-none font-bold tracking-[0.08em] text-texto"
        >
          {codigo.codigo}
        </div>
        <p className="text-center text-subencabezado text-texto-secundario" aria-live="off">
          {resta > 0 ? (
            <>
              Vence en <b className="text-texto tabular-nums">{mmss}</b>
            </>
          ) : (
            "Este código ya venció."
          )}
        </p>
        <p className="-mt-2 px-2 text-center text-pie text-texto-secundario">
          Díctaselo o enséñale la pantalla. Lo escribe en «Olvidé mi PIN».
        </p>
        <Aviso tono="info">Se le avisará a {corto} y queda en su registro.</Aviso>
        <div className="flex flex-col gap-2.5">
          <Boton ancho="completo" tamano="grande" onClick={alCerrar}>
            Listo
          </Boton>
          <Boton
            ancho="completo"
            variante="plano"
            cargando={ocupado}
            onClick={() =>
              iniciar(async () => {
                const r = await anularCodigos(p.id);
                if (!r.ok) return setError("No se pudo anular. Vuelve a intentarlo.");
                alAviso("Código anulado. Ya no sirve.");
                alCerrar();
              })
            }
          >
            Anular este código
          </Boton>
        </div>
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </div>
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
          {p.estado === "falta_pin" ? (
            <FilaLista
              icono="imprimir"
              colorIcono="azul"
              titulo="Reimprimir su código"
              onClick={() => alPedir("reimprimir", p)}
            />
          ) : null}
          {p.estado === "codigo_vencido" ? (
            <FilaLista
              icono="imprimir"
              colorIcono="azul"
              titulo="Imprimir código nuevo"
              onClick={() => alPedir("codigo_nuevo", p)}
            />
          ) : null}
          <FilaLista
            icono="sello"
            colorIcono="azul"
            titulo={<span className="text-acento">Dar código para crear PIN nuevo</span>}
            chevron
            onClick={() => {
              setError(null);
              setVista("confirmar");
            }}
          />
          {p.codigo ? (
            <FilaLista
              icono="reloj"
              colorIcono="gris"
              titulo="Anular su código"
              detalle={
                p.codigo.tipo === "alta"
                  ? `Código de la hoja · válido hasta el ${diaCorto(p.codigo.venceEn, new Date())}`
                  : `Código para PIN nuevo · vence a las ${paredMerida(new Date(p.codigo.venceEn)).slice(11, 16)}`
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
          {p.estado === "termina_rotacion" || (p.grupo === "residente" && p.fin) ? (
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
                detalle={`Último uso: ${cuandoFue(e.ultimoUso, new Date()).toLowerCase()}`}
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
                            iniciar(async () => {
                              const r = await revocarDispositivo(e.id);
                              if (!r.ok) return setError(r.error);
                              setDatos((d) =>
                                d ? { ...d, equipos: d.equipos.filter((x) => x.id !== e.id) } : d,
                              );
                              alAviso("Equipo cerrado.");
                            }),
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
              detalle={cuandoFue(e.en, new Date())}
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
