"use client";

import { useEffect, useRef, useState } from "react";
import { Boton } from "@/componentes/ui";
import type { CodigoYComplemento } from "@/lib/dominio/quirofano/cie";
import {
  codigosParaProgramar,
  errorVisibleComplemento,
} from "@/lib/dominio/quirofano/codigo-al-programar";
import type { CodigosVistos } from "@/lib/dominio/quirofano/choque-codigo";
import {
  faltaParaCorregir,
  textoAntes,
  textoRevisar,
  textosDeCorreccion,
  vistoDeProcedimiento,
} from "@/lib/dominio/quirofano/corregir-procedimiento";
import type { Visto } from "@/lib/dominio/guardado";
import type { Resultado } from "@/lib/dominio/quirofano/guardar-sin-pisar";
import type { CirugiaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { SE_CORTO } from "@/lib/dominio/quirofano/sin-respuesta";
import { buscarOperacionAlProgramarAccion } from "@/lib/servidor/quirofano/programar";
import { BuscadorProcedimiento } from "./BuscadorProcedimiento";
import { useChoque } from "./useChoque";
import "./quirofano.css";
import { conTope } from "@/lib/navegacion/fila";

const buscarOperacionAlProgramarConTope = conTope(buscarOperacionAlProgramarAccion);

export interface DatosDeCorreccion {
  programacionId: string;
  operacion: { codigo: string; complemento: string };
  visto: Visto<CodigosVistos>;
  clave: string;
}
/** null: se perdió la respuesta. */
type Corregir = (
  d: DatosDeCorreccion,
) => Promise<(Exclude<Resultado, null> & { mensaje?: string }) | null>;

/**
 * El procedimiento de la ficha de una cirugía ya programada (1498), igual en «Mi servicio» y en la colegiada: «Cambiar»
 * junto a él, lo que decía antes con quién y cuándo, y el buscador de siempre para corregirlo.
 *
 *   const p = useCorregirProcedimiento({ … });   p.boton · p.antes · p.panel
 */
export function useCorregirProcedimiento({
  cirugia: c,
  puede,
  zona,
  material,
  hoja,
  diagnostico,
  corregir,
  alGuardar,
}: {
  cirugia: CirugiaMesa | null;
  puede: boolean;
  zona: string;
  /** Ya se pidió su material, o ya se imprimió su hoja: se avisa para que se revisen. */
  material: boolean;
  hoja: boolean;
  diagnostico?: { codigo: string | null; texto: string } | null;
  corregir: Corregir;
  /** Volver a leer: se guardó, o lo que se ve ya no es lo que hay. */
  alGuardar: () => void;
}) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const [hecha, setHecha] = useState<string | null>(null);
  const id = c?.programacionId ?? null;
  const revisar = textoRevisar({ material, hoja });
  const antes = c ? textoAntes(c, zona) : "";
  return {
    boton:
      puede && id && abierta !== id ? (
        <Boton
          variante="gris"
          tamano="compacto"
          aria-label="Cambiar el procedimiento"
          onClick={() => setAbierta(id)}
          data-corregir-procedimiento=""
        >
          Cambiar
        </Boton>
      ) : null,
    antes: antes ? (
      <small className="qx-antes" data-procedimiento-antes="">
        {antes}
      </small>
    ) : null,
    panel:
      c && abierta === id ? (
        <Panel
          key={id}
          cirugia={c}
          zona={zona}
          revisar={revisar}
          diagnostico={diagnostico}
          corregir={corregir}
          alCerrar={(cambio, guardo) => {
            setAbierta(null);
            if (guardo) setHecha(id);
            if (cambio) alGuardar();
          }}
        />
      ) : hecha === id && id && revisar ? (
        <p className="qx-revisar" role="status" data-procedimiento-revisar="">
          {revisar}
        </p>
      ) : null,
  };
}

function Panel({
  cirugia: c,
  zona,
  revisar,
  diagnostico,
  corregir,
  alCerrar,
}: {
  cirugia: CirugiaMesa;
  zona: string;
  revisar: string;
  diagnostico?: { codigo: string | null; texto: string } | null;
  corregir: Corregir;
  /** `cambio`: hay que volver a leer. `guardo`: quedó lo que se eligió aquí. */
  alCerrar: (cambio: boolean, guardo: boolean) => void;
}) {
  // Lo que se tenía enfrente al abrir: no se mueve aunque la ficha se refresque sola.
  const [antes] = useState({ codigo: c.codigo, complemento: c.complemento });
  const [valor, setValor] = useState<CodigoYComplemento>({ codigo: null, texto: c.complemento });
  const [guardando, setGuardando] = useState(false);
  const [cambio, setCambio] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { guardar, tarjeta } = useChoque(zona);
  const caja = useRef<HTMLDivElement>(null);
  // Abre con el código de ahora buscado y seleccionado: se escribe encima, o se elige para cambiar solo el complemento.
  useEffect(() => {
    const campo = caja.current?.querySelector<HTMLInputElement>('input[type="search"]');
    campo?.focus();
    campo?.select();
  }, []);
  const falta = faltaParaCorregir(antes, valor);
  const mandar = async () => {
    const { operacion } = codigosParaProgramar(
      { operacion: true, diagnostico: false },
      { operacion: valor, diagnostico: { codigo: null, texto: "" } },
    );
    if (!operacion) return;
    setGuardando(true);
    setError(null);
    const r = await guardar({
      envio: [c.programacionId, operacion],
      visto: vistoDeProcedimiento(antes),
      lanzar: async (visto: Visto<CodigosVistos>, clave) => {
        const uno = () => corregir({ programacionId: c.programacionId, operacion, visto, clave });
        // Con la misma clave la base contesta lo mismo.
        return (await uno()) ?? (await uno());
      },
      textos: (d, _visto, nombres) =>
        textosDeCorreccion(d, antes, operacion, nombres, c.paciente.nombre ?? c.paciente.iniciales),
    });
    setGuardando(false);
    if (r?.ok) return alCerrar(true, true);
    if (r?.dejo) return alCerrar(true, false);
    if (!r || r.choque || r.codigo === "conflicto") setCambio(true);
    if (!r) setError(SE_CORTO);
    else if (!r.choque) setError(r.mensaje ?? "");
  };
  return (
    <div ref={caja} className="qx flex flex-col gap-2" data-corregir-panel={c.programacionId}>
      <div className="qx-grp">
        <div className="qx-set" data-columna="">
          <p className="w-full text-pie break-words text-texto-secundario">
            Ahora dice <b className="text-texto">{antes.codigo}</b> {antes.complemento}
          </p>
          <div className="w-full min-w-0">
            <BuscadorProcedimiento
              buscar={buscarOperacionAlProgramarConTope}
              busquedaInicial={antes.codigo ?? ""}
              diagnostico={diagnostico ?? undefined}
              codigo={valor.codigo}
              texto={valor.texto}
              error={errorVisibleComplemento("cie9", valor)}
              alCambiar={setValor}
            />
          </div>
        </div>
      </div>
      {revisar ? (
        <p className="qx-revisar" role="note" data-procedimiento-revisar="">
          {revisar}
        </p>
      ) : null}
      {error ? (
        <p className="mx-1 text-pie font-medium break-words text-rojo-texto" role="alert">
          {error}
        </p>
      ) : falta ? (
        <p className="mx-1 text-pie break-words text-texto-secundario" role="status">
          {falta}
        </p>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="gris" onClick={() => alCerrar(cambio, false)}>
          Cancelar
        </Boton>
        <Boton
          disabled={!!falta || guardando}
          onClick={() => void mandar()}
          data-guardar-procedimiento=""
        >
          Guardar
        </Boton>
      </div>
      {tarjeta}
    </div>
  );
}
