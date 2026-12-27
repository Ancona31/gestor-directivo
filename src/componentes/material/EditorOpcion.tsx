"use client";

import { useState } from "react";
import { Icono } from "@/componentes/ui";
import {
  agregarPieza,
  ajustada,
  cambiarPieza,
  CANTIDAD_MAX,
  COMPLEMENTO_MAX,
  otraMedida,
  sugerenciasDePieza,
  type CambioDePieza,
  type OpcionBorrador,
  type PiezaBorrador,
} from "@/lib/material/pedido";
import { rangoDeDiametro } from "@/lib/material/rangos";
import { tieneSugerencia, tocarSugerencia } from "@/lib/material/sugerencias";
import { claveCompleta, unicaDe, type Terminaciones } from "@/lib/material/terminaciones";
import { BuscadorDePiezas } from "./Buscador";
import { ElegirTerminacion } from "./ElegirTerminacion";
import type { FuentesDePedir } from "./fuentes";

/** Las piezas de una opción ya elegida: todo puesto; lo que no se quiera, un toque y se quita. */
export function EditorOpcion({
  opcion,
  alCambiar,
  piezas,
  terminaciones = {},
  alGuardarSistema,
}: {
  opcion: OpcionBorrador;
  alCambiar: (o: OpcionBorrador) => void;
  piezas: FuentesDePedir["piezas"];
  terminaciones?: Terminaciones;
  /** «Guardar como sistema» (solo jefatura). */
  alGuardarSistema?: () => void;
}) {
  const [agregando, setAgregando] = useState(false);
  /** La pieza cuyo campo de medidas se está llenando (enseña sus sugerencias). */
  const [activa, setActiva] = useState<string | null>(null);
  const propias = opcion.piezas.filter((p) => !p.opcional);
  const opcionales = opcion.piezas.filter((p) => p.opcional);
  const buscar = agregando || opcion.piezas.length === 0;

  const pieza = (p: PiezaBorrador) => (
    <Pieza
      key={p.uid}
      p={p}
      terminaciones={terminaciones}
      activa={activa === p.uid}
      alActivar={() => setActiva(p.uid)}
      alCambiar={(c) => alCambiar(cambiarPieza(opcion, p.uid, c))}
      alOtra={() => {
        const r = otraMedida(opcion, p.uid);
        alCambiar(r.opcion);
        setActiva(r.uid);
      }}
    />
  );

  return (
    <div data-editor-opcion="">
      {propias.length ? (
        <>
          <p className="mto-h">
            ¿Cuántas vas a ocupar? <span>Si no lo pones, sale en blanco en el vale</span>
          </p>
          <div className="mto-piezas">{propias.map(pieza)}</div>
        </>
      ) : null}
      {opcionales.length ? (
        <>
          <p className="mto-h">También tiene</p>
          <div className="mto-piezas">{opcionales.map(pieza)}</div>
        </>
      ) : null}
      {buscar ? (
        <BuscadorDePiezas
          buscar={piezas}
          nombre={(p) => p.nombreCorto}
          enfocar={agregando}
          alElegir={(c) => {
            alCambiar(agregarPieza(opcion, c));
            setAgregando(false);
          }}
        />
      ) : (
        <button type="button" className="mto-agregar" onClick={() => setAgregando(true)}>
          <Icono nombre="mas" tamano={16} grosor={2.4} />
          Agregar otra pieza del catálogo
        </button>
      )}
      {alGuardarSistema && ajustada(opcion) ? (
        <button type="button" className="mto-agregar" onClick={alGuardarSistema}>
          <Icono nombre="bandeja" tamano={16} />
          Guardar como sistema
        </button>
      ) : null}
    </div>
  );
}

function Pieza({
  p,
  terminaciones,
  activa,
  alActivar,
  alCambiar,
  alOtra,
}: {
  p: PiezaBorrador;
  terminaciones: Terminaciones;
  activa: boolean;
  alActivar: () => void;
  alCambiar: (c: CambioDePieza) => void;
  alOtra: () => void;
}) {
  const [verClaves, setVerClaves] = useState(false);
  const sugerencias = sugerenciasDePieza(p);
  // Un clavillo de 1.0 a 2.5 mm se puede pedir en dos calibres: cada uno es su renglón.
  const diametro = p.medida ? null : rangoDeDiametro(p.descripcion);
  const variasMedidas = diametro !== null && diametro.max > diametro.min;
  const n = p.cantidad ?? 0;
  const suyas = (p.clave && terminaciones[p.clave]) || [];
  // Sin elegir, la única que trae su contrato.
  const terminacion = p.terminacion ?? unicaDe(terminaciones, p.clave);
  return (
    <div
      className="mto-pz"
      data-pieza={p.clave ?? p.juegoId ?? ""}
      data-quitada={p.puesta ? undefined : ""}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={p.puesta}
        className="mto-pz-t"
        onClick={() => alCambiar({ puesta: !p.puesta })}
      >
        <i>
          <Icono nombre={p.puesta ? "cheque" : "mas"} tamano={14} grosor={2.8} />
        </i>
        <span className="mto-cr">
          <b>{p.nombre}</b>
          <small>
            {p.tipo === "juego"
              ? "Juego completo, todas las medidas"
              : claveCompleta({ ...p, terminacion })}
          </small>
        </span>
      </button>
      {p.tipo === "juego" && p.puesta && p.claves.length ? (
        <button
          type="button"
          className="mto-icono"
          aria-expanded={verClaves}
          aria-label={`Qué trae ${p.nombre}`}
          title="Qué trae"
          onClick={() => setVerClaves(!verClaves)}
        >
          <Icono nombre="info" tamano={18} />
        </button>
      ) : null}
      {verClaves && p.puesta ? (
        <p className="mto-claves">Trae: {p.claves.map((c) => c.nombreCorto).join(", ")}</p>
      ) : null}
      {p.tipo === "pieza" && p.puesta ? (
        <span className="mto-pz-c">
          <span className="mto-cuantas" role="group" aria-label={`Cuántas: ${p.nombre}`}>
            <button
              type="button"
              aria-label="Una menos"
              disabled={!n}
              onClick={() => alCambiar({ cantidad: n > 1 ? n - 1 : null })}
            >
              <Icono nombre="menos" tamano={16} grosor={2.4} />
            </button>
            <output aria-live="polite" data-vacio={n ? undefined : ""}>
              {n || "—"}
            </output>
            <button
              type="button"
              aria-label="Una más"
              disabled={n >= CANTIDAD_MAX}
              onClick={() => alCambiar({ cantidad: n + 1 })}
            >
              <Icono nombre="mas" tamano={16} grosor={2.4} />
            </button>
          </span>
          <input
            type="text"
            autoComplete="off"
            maxLength={COMPLEMENTO_MAX}
            value={p.complemento}
            placeholder={
              (sugerencias[0]?.length ?? 99) < 17 ? `p. ej. ${sugerencias[0]}` : "Medidas"
            }
            aria-label={`Medidas de ${p.nombre}`}
            onFocus={alActivar}
            onChange={(e) => alCambiar({ complemento: e.target.value })}
          />
        </span>
      ) : null}
      {p.tipo === "pieza" && p.puesta ? (
        <ElegirTerminacion
          opciones={suyas}
          elegida={terminacion}
          nombre={p.nombre}
          alElegir={(t) => {
            alActivar();
            alCambiar({ terminacion: t });
          }}
        />
      ) : null}
      {p.tipo === "pieza" && p.puesta && activa ? (
        <span className="mto-sug" role="group" aria-label={`Sugerencias para ${p.nombre}`}>
          {sugerencias.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={tieneSugerencia(p.complemento, s)}
              onClick={() =>
                alCambiar({ complemento: tocarSugerencia(p.complemento, s, COMPLEMENTO_MAX) })
              }
            >
              {s}
            </button>
          ))}
          {variasMedidas ? (
            <button type="button" onClick={alOtra}>
              + Otra medida
            </button>
          ) : suyas.length > 1 ? (
            <button type="button" onClick={alOtra}>
              + Otra terminación
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
