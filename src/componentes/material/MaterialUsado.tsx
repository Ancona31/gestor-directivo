"use client";

import { useState } from "react";
import { Boton, Icono, Modal, useVisto } from "@/componentes/ui";
import type { Choque, Visto } from "@/lib/dominio/guardado";
import type { ChoqueEscrito } from "@/lib/material/pedido";
import {
  agregarUsada,
  avisoFueraDeRango,
  borradorDeUsado,
  cambiarMedida,
  cambiarUsada,
  cargaDeUsado,
  choqueDeUsado,
  conOpcionVigente,
  conUnica,
  dejarLoDeAhora,
  elegirOpcion,
  elegirTerminacion,
  faltaDeUsado,
  fueraDeRango,
  noSeUso,
  seDijo,
  sumarMedidas,
  totalUsadas,
  unidadCorta,
  usadoVisto,
  type BorradorUsado,
  type MaterialUsadoVista,
  type PiezaUsada,
  type UsadoVisto,
} from "@/lib/material/usado";
import { loQueSeManda } from "@/lib/material/repetir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { claveCompleta, type Terminacion } from "@/lib/material/terminaciones";
import { BuscadorDePiezas } from "./Buscador";
import { ChoqueDeMaterial } from "./ChoqueDeMaterial";
import { ElegirTerminacion } from "./ElegirTerminacion";
import { SIN_CONEXION, type FuentesDeUsado } from "./fuentes";
import "./material.css";

/**
 * Anotar el material usado, para poner dentro de otra pantalla (el cierre): controlado, sin botón de
 * guardar. Qué opción se usó o «No se usó»; de cada pieza, sus medidas a mano (longitud en mm;
 * orificios en placas) y cuántas de cada una. Nunca impide guardar.
 */
export function CapturaMaterialUsado({
  vista,
  valor,
  alCambiar,
  piezas,
  pedidoEscrito,
}: {
  vista: MaterialUsadoVista;
  valor: BorradorUsado;
  alCambiar: (b: BorradorUsado) => void;
  piezas: FuentesDeUsado["piezas"];
  /** Lo que se pidió solo en texto, sin piezas: «DHS». */
  pedidoEscrito?: string | null;
}) {
  const [agregando, setAgregando] = useState(false);
  const b = valor;
  return (
    <div className="mto">
      <div className="mto-usado" data-material-usado="">
        {vista.opciones.length ? null : (
          <p className="mto-mini">
            {pedidoEscrito ? `Se pidió escrito: ${pedidoEscrito}.` : "No se pidió material."}
          </p>
        )}
        <div className="mto-cual" role="group" aria-label="¿Cuál se usó?">
          {vista.opciones.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={!b.noSeUso && b.opcionId === o.id}
              onClick={() => b.opcionId !== o.id && alCambiar(elegirOpcion(b, o))}
            >
              <b>{o.nombre}</b>
              <small>
                Opción {o.orden}
                {o.confirmada ? " · confirmada" : ""}
              </small>
            </button>
          ))}
          <button
            type="button"
            aria-pressed={b.noSeUso}
            onClick={() => {
              setAgregando(false);
              alCambiar(noSeUso());
            }}
          >
            <b>No se usó</b>
            <small>Ningún implante</small>
          </button>
        </div>
        {b.piezas.length ? (
          <div className="mto-grupo">
            {b.piezas.map((p, i) => (
              <Usada
                key={p.uid}
                p={p}
                juego={p.juego && p.juego !== b.piezas[i - 1]?.juego ? p.juego : null}
                terminaciones={vista.terminaciones[p.clave] ?? []}
                alElegir={(t) => alCambiar(elegirTerminacion(b, p.uid, t))}
                alCambiar={(c) => alCambiar(cambiarUsada(b, p.uid, c))}
              />
            ))}
          </div>
        ) : null}
        {b.noSeUso ? null : agregando ? (
          <BuscadorDePiezas
            buscar={piezas}
            nombre={(p) => p.nombre}
            // Una clave con varias terminaciones se agrega otra vez hasta tenerlas todas.
            ya={
              new Set(
                b.piezas
                  .filter(
                    (p, _, l) =>
                      !p.medida &&
                      (!p.terminacion ||
                        l.filter((x) => x.clave === p.clave).length >=
                          (vista.terminaciones[p.clave]?.length ?? 1)),
                  )
                  .map((p) => p.clave),
              )
            }
            enfocar
            alElegir={(p) => {
              alCambiar(agregarUsada(b, conUnica(p, vista.terminaciones)));
              setAgregando(false);
            }}
          />
        ) : (
          <button type="button" className="mto-agregar" onClick={() => setAgregando(true)}>
            <Icono nombre="mas" tamano={16} grosor={2.4} />
            Agregar del catálogo
          </button>
        )}
      </div>
    </div>
  );
}

function Usada({
  p,
  juego,
  terminaciones,
  alElegir,
  alCambiar,
}: {
  p: PiezaUsada;
  /** Encabezado cuando empieza un juego. */
  juego: string | null;
  terminaciones: readonly Terminacion[];
  alElegir: (terminacion: string) => void;
  alCambiar: (c: Partial<Pick<PiezaUsada, "usada" | "cantidad" | "medidas">>) => void;
}) {
  const [escrito, setEscrito] = useState("");
  const u = unidadCorta(p);
  const aviso = avisoFueraDeRango(p);
  const n = p.cantidad ?? 0;

  function sumar() {
    if (!p.pide) return;
    const medidas = sumarMedidas(p.medidas, escrito, p.pide);
    setEscrito("");
    if (medidas.length) alCambiar({ medidas, usada: true });
  }

  return (
    <>
      {juego ? <div className="mto-juego">{juego}</div> : null}
      <div className="mto-us" data-usada={p.usada || undefined} data-clave={p.clave}>
        <button
          type="button"
          role="checkbox"
          aria-checked={p.usada}
          aria-label={`Se usó ${p.nombre}`}
          className="mto-palomita"
          onClick={() => alCambiar(p.usada ? { usada: false, medidas: [] } : { usada: true })}
        >
          {p.usada ? <Icono nombre="cheque" tamano={17} grosor={2.8} /> : null}
        </button>
        <span className="mto-us-d">
          {p.nombre}
          <small>
            {[
              claveCompleta(p),
              p.pedida ? `pedido ${p.pedida}` : null,
              p.min !== null
                ? `${p.min} a ${p.max} ${p.pide === "orificios" ? "orificios" : "mm"}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </span>
        {p.pide ? (
          <span className="mto-us-e">
            <input
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              maxLength={40}
              value={escrito}
              placeholder={u}
              aria-label={
                p.pide === "mm"
                  ? `Longitud en milímetros de ${p.nombre}`
                  : `Número de orificios de ${p.nombre}`
              }
              onChange={(e) => setEscrito(e.target.value)}
              // Lo tecleado no se pierde si se toca otra cosa.
              onBlur={sumar}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                sumar();
              }}
            />
            <button
              type="button"
              aria-label={`Agregar la medida de ${p.nombre}`}
              title="Agregar"
              // Sin quitarle el foco al campo: se siguen tecleando medidas.
              onPointerDown={(e) => e.preventDefault()}
              onClick={sumar}
            >
              <Icono nombre="mas" tamano={18} grosor={2.4} />
            </button>
          </span>
        ) : (
          <span className="mto-cuantas" role="group" aria-label={`Cuántas: ${p.nombre}`}>
            <button
              type="button"
              aria-label="Una menos"
              disabled={!p.usada || !n}
              onClick={() =>
                alCambiar(n > 1 ? { cantidad: n - 1 } : { usada: false, cantidad: null })
              }
            >
              <Icono nombre="menos" tamano={16} grosor={2.4} />
            </button>
            <output data-vacio={p.usada ? undefined : ""}>{p.usada ? n : "—"}</output>
            <button
              type="button"
              aria-label="Una más"
              disabled={n >= 99}
              onClick={() => alCambiar({ usada: true, cantidad: p.usada ? n + 1 : n || 1 })}
            >
              <Icono nombre="mas" tamano={16} grosor={2.4} />
            </button>
          </span>
        )}
        {p.medidas.length ? (
          <span className="mto-meds">
            {p.medidas.map((m) => (
              <span
                key={m.valor}
                className="mto-med"
                data-fuera={fueraDeRango(p, m.valor) || undefined}
              >
                <b>
                  {m.valor} {u}
                </b>
                <button
                  type="button"
                  aria-label={`Uno menos de ${m.valor}`}
                  disabled={m.cantidad < 2}
                  onClick={() =>
                    alCambiar({ medidas: cambiarMedida(p.medidas, m.valor, m.cantidad - 1) })
                  }
                >
                  <Icono nombre="menos" tamano={14} grosor={2.6} />
                </button>
                <span>×{m.cantidad}</span>
                <button
                  type="button"
                  aria-label={`Uno más de ${m.valor}`}
                  onClick={() =>
                    alCambiar({ medidas: cambiarMedida(p.medidas, m.valor, m.cantidad + 1) })
                  }
                >
                  <Icono nombre="mas" tamano={14} grosor={2.6} />
                </button>
                <button
                  type="button"
                  aria-label={`Quitar ${m.valor}`}
                  onClick={() => alCambiar({ medidas: cambiarMedida(p.medidas, m.valor, 0) })}
                >
                  <Icono nombre="cruz" tamano={13} grosor={2.4} />
                </button>
              </span>
            ))}
            <span className="mto-total">Total {totalUsadas(p)}</span>
          </span>
        ) : p.usada && p.pide ? (
          <span className="mto-meds mto-falta">
            {p.pide === "mm" ? "Falta la longitud" : "Faltan los orificios"}
          </span>
        ) : null}
        {p.usada ? (
          <ElegirTerminacion
            opciones={terminaciones}
            elegida={p.terminacion}
            nombre={p.nombre}
            alElegir={alElegir}
          />
        ) : null}
        {aviso ? <span className="mto-meds mto-falta">{aviso}</span> : null}
      </div>
    </>
  );
}

/** «Material usado» en su propia hoja: para completarlo después desde donde haga falta. */
export function HojaMaterialUsado({
  abierto,
  alCerrar,
  vista: leida,
  fuentes,
  alGuardado,
  pedidoEscrito,
}: {
  abierto: boolean;
  alCerrar: () => void;
  vista: MaterialUsadoVista;
  fuentes: FuentesDeUsado;
  alGuardado: (v: MaterialUsadoVista) => void;
  pedidoEscrito?: string | null;
}) {
  // El pedido cambió con la hoja abierta: lo que se volvió a leer.
  const [releida, setReleida] = useState<MaterialUsadoVista | null>(null);
  const vista = releida ?? leida;
  const [aviso, setAviso] = useState<string | null>(null);
  const [b, setB] = useState(() => borradorDeUsado(vista));
  const [antes, setAntes] = useState({ abierto, version: leida.version });
  const { visto, clave, trasChoque, guardado } = useVisto(
    abierto ? `${leida.cirugiaId}:${leida.version}` : null,
    usadoVisto(leida),
  );
  const [choco, setChoco] = useState<{
    choque: Choque;
    escrito: ChoqueEscrito;
    abierto: boolean;
  } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (abierto !== antes.abierto || leida.version !== antes.version) {
    setAntes({ abierto, version: leida.version });
    if (abierto) {
      setB(borradorDeUsado(leida));
      setReleida(null);
      setAviso(null);
      setError(null);
    }
  }
  const falta = seDijo(b) ? faltaDeUsado(b, vista.terminaciones) : [];

  /** La opción elegida pudo salir del pedido con la hoja abierta: se relee y se propone la de ahora. */
  async function proponerOpcionVigente(loVisto: Visto<UsadoVisto>): Promise<boolean> {
    if (b.opcionId === null) return false;
    const r = await fuentes.leer().catch(siFallaLaAccion(SIN_CONEXION));
    const vigente = r.ok && conOpcionVigente(r.valor, b);
    if (!vigente) return false;
    setReleida(r.valor);
    setB(vigente.borrador);
    guardado({ ...loVisto, opcion: r.valor.opcionId });
    setChoco((x) => x && { ...x, abierto: false });
    setAviso(
      vigente.opcion
        ? `El pedido cambió: ahora es ${vigente.opcion.nombre}. Revisa y guarda.`
        : "El pedido cambió y esa opción ya no está. Revisa y guarda.",
    );
    return true;
  }

  async function guardar(loVisto: Visto<UsadoVisto> = visto, tras: Choque | null = null) {
    setGuardando(true);
    setError(null);
    setAviso(null);
    const carga = cargaDeUsado(b);
    const r = await fuentes
      .guardar(carga, leida.version, clave(loQueSeManda(carga, loVisto, tras)), loVisto)
      .catch(siFallaLaAccion(SIN_CONEXION));
    const choque = !r.ok && "choque" in r && r.choque;
    const propuesta = !r.ok && !choque && (await proponerOpcionVigente(loVisto));
    setGuardando(false);
    if (propuesta) return;
    if (choque)
      return setChoco({ choque, escrito: choqueDeUsado(vista, b, choque), abierto: true });
    setChoco((x) => x && { ...x, abierto: false });
    if (!r.ok) return setError(r.error);
    alGuardado(r.valor);
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      cerrarConVelo={false}
      titulo="Material usado"
      descripcion={vista.paciente}
      acciones={
        <>
          {error ? (
            <p className="mto-error text-center" role="alert">
              {error}
            </p>
          ) : aviso ? (
            <p className="mto-mini text-center" role="status">
              {aviso}
            </p>
          ) : falta.length ? (
            <p className="mto-falta text-center" role="status">
              Se puede guardar así. Falta: {falta.join(", ")}
            </p>
          ) : null}
          <Boton
            tamano="grande"
            disabled={!seDijo(b)}
            cargando={guardando}
            textoCargando="Guardando…"
            onClick={() => void guardar()}
          >
            Guardar
          </Boton>
        </>
      }
    >
      <CapturaMaterialUsado
        vista={vista}
        valor={b}
        alCambiar={setB}
        piezas={fuentes.piezas}
        pedidoEscrito={pedidoEscrito}
      />
      <ChoqueDeMaterial
        escrito={choco?.escrito ?? null}
        abierto={abierto && (choco?.abierto ?? false)}
        descripcion={`Material usado · ${vista.paciente}`}
        guardando={guardando}
        alPoner={() => choco && void guardar(trasChoque(choco.choque), choco.choque)}
        alCerrar={() => setChoco((x) => x && { ...x, abierto: false })}
        alDejar={() => {
          if (!choco) return;
          // Lo demás que se escribió sigue aquí, listo para «Guardar».
          setB(dejarLoDeAhora(vista, b, choco.choque));
          trasChoque(choco.choque);
          setChoco({ ...choco, abierto: false });
        }}
      />
    </Modal>
  );
}
