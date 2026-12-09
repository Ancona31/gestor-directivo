"use client";

import { useState } from "react";
import { Alerta, Boton, Campo, FilaLista, Lista, Modal } from "@/componentes/ui";
import {
  CLAVES_PARAMETRO,
  PARAMETROS,
  formatoValor,
  normalizarConfigLabs,
  textoRango,
  unidadDe,
  type ClaveCorte,
  type ClaveParametro,
  type ConfigLabs,
  type Rango,
  type UnidadPcr,
} from "@/lib/dominio/historico-labs";
import { useCambios } from "../_componentes/useCambios";
import {
  corteLabAccion,
  labsDelPaseAccion,
  rangoLabAccion,
  restaurarLabsAccion,
  unidadPcrAccion,
} from "./acciones-labs";

/** Los cortes que ya usa el censo (y los de la procalcitonina), con su nombre. */
const CORTES: { clave: ClaveCorte; titulo: string; de: ClaveParametro; ayuda: string }[] = [
  {
    clave: "hb_baja",
    titulo: "Hb: anemia (rojo)",
    de: "hb",
    ayuda: "De aquí para abajo, anemia en rojo. Es también la «Hemoglobina para operar» del censo.",
  },
  {
    clave: "hb_transfusion",
    titulo: "Hb: anemia severa",
    de: "hb",
    ayuda: "De aquí para abajo, anemia severa. Es también «Valorar transfusión» del censo.",
  },
  {
    clave: "tp_prolongado_seg",
    titulo: "TP prolongado (rojo)",
    de: "tp",
    ayuda: "En el censo, de aquí para arriba el TP va en rojo.",
  },
  {
    clave: "plaquetas_bajas",
    titulo: "Plaquetas bajas (rojo)",
    de: "plaquetas",
    ayuda: "En el censo, de aquí para abajo las plaquetas van en rojo.",
  },
  {
    clave: "glucosa_no_operable",
    titulo: "Glucosa: descontrol, no operable",
    de: "glucosa",
    ayuda:
      "De aquí para arriba la glucosa va en rojo (descontrol metabólico) y el paciente no es operable. Del máximo de su normal a este valor va en amarillo (alerta), sin bloquear. Es el mismo número para la gráfica y para el censo.",
  },
  {
    clave: "tsh_critica",
    titulo: "TSH crítica",
    de: "tsh",
    ayuda: "En el censo, de aquí para arriba la TSH es crítica.",
  },
  {
    clave: "procalcitonina_posible",
    titulo: "Procalcitonina: bacteriana posible",
    de: "procalcitonina",
    ayuda: "Solo para leer la gráfica: no se pinta en el censo.",
  },
  {
    clave: "procalcitonina_probable",
    titulo: "Procalcitonina: bacteriana probable",
    de: "procalcitonina",
    ayuda: "Línea punteada en la gráfica.",
  },
  {
    clave: "procalcitonina_sepsis",
    titulo: "Procalcitonina: sepsis probable",
    de: "procalcitonina",
    ayuda: "Línea punteada en la gráfica.",
  },
];

/** Plaquetas: se guardan por µL y se escriben en miles. */
const factor = (k: ClaveParametro) => PARAMETROS[k].factor;

type Edicion =
  | { tipo: "rango"; clave: ClaveParametro }
  | { tipo: "tsh" }
  | { tipo: "corte"; clave: ClaveCorte }
  | { tipo: "pase"; lugar: number };

/**
 * Jefatura › Servicio › «Rangos de laboratorio» (0710; Ángel, 9 dic): el rango normal de cada
 * laboratorio que se grafica (el del laboratorio del hospital), los cortes del censo, la unidad de
 * la PCR y los 5 de la tarjeta del pase. Todo con sus valores de fábrica a la vista y «Restaurar
 * valores de fábrica». Cambiar un rango no altera lo capturado: solo cómo se marca.
 */
export function RangosLaboratorio({ config }: { config: unknown }) {
  const cfg = normalizarConfigLabs(config);
  const { guardar, ocupado, avisos, error, limpiar } = useCambios();
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [restaurar, setRestaurar] = useState(false);

  const cerrar = () => setEdicion(null);
  const abrir = (e: Edicion) => {
    limpiar();
    setEdicion(e);
  };

  return (
    <div className="flex flex-col gap-6" data-rangos-laboratorio="">
      {avisos}
      <Lista
        titulo="Rangos de laboratorio"
        pie="El rango normal del laboratorio del hospital: lo de adentro va sombreado en la gráfica y lo de afuera, en rojo con ↑ ↓. La glucosa tiene además una banda amarilla de alerta, del máximo de su normal al corte de no operable; debajo de su mínimo, hipoglucemia en rojo. Cambiarlo no altera lo capturado; solo cómo se marca."
      >
        {CLAVES_PARAMETRO.map((k) => {
          const fabrica = textoRango(k, cfg, cfg.fabrica.rangos[k]);
          const actual = textoRango(k, cfg);
          const unidad = unidadDe(k, cfg);
          return (
            <FilaLista
              key={k}
              titulo={PARAMETROS[k].nombre}
              detalle={
                actual === fabrica && cfg.pcrUnidad === cfg.fabrica.pcrUnidad
                  ? "De fábrica"
                  : `De fábrica: ${fabrica}`
              }
              valor={`${actual}${unidad ? ` ${unidad}` : ""}`}
              etiqueta={`${PARAMETROS[k].nombre}: normal ${actual} ${unidad}${k === "glucosa" ? `, alerta hasta ${formatoValor(k, cfg.cortes.glucosa_no_operable, cfg)}` : ""}. Cambiar`}
              onClick={() =>
                k === "hb"
                  ? abrir({ tipo: "corte", clave: "hb_baja" })
                  : k === "tsh"
                    ? abrir({ tipo: "tsh" })
                    : abrir({ tipo: "rango", clave: k })
              }
            />
          );
        })}
      </Lista>

      <Lista
        titulo="Cortes del servicio"
        pie="Las líneas punteadas de la gráfica. Los de Hb, TP, plaquetas, glucosa y TSH son los mismos que pintan el censo."
      >
        {CORTES.map((c) => {
          const v = formatoValor(c.de, cfg.cortes[c.clave], cfg);
          const f = formatoValor(c.de, cfg.fabrica.cortes[c.clave], cfg);
          const unidad = unidadDe(c.de, cfg);
          return (
            <FilaLista
              key={c.clave}
              titulo={c.titulo}
              detalle={v === f ? "De fábrica" : `De fábrica: ${f}`}
              valor={`${v}${unidad ? ` ${unidad}` : ""}`}
              onClick={() => abrir({ tipo: "corte", clave: c.clave })}
            />
          );
        })}
      </Lista>

      <Lista
        titulo="Unidad de la PCR"
        pie="Al cambiarla cambia también su rango de fábrica (menor de 5 mg/L o de 0.5 mg/dL). Lo ya capturado conserva su unidad y se convierte para la gráfica (1 mg/dL = 10 mg/L); la pantalla lo dice."
      >
        {(["mg/L", "mg/dL"] as UnidadPcr[]).map((u) => (
          <FilaLista
            key={u}
            titulo={u}
            detalle={u === cfg.fabrica.pcrUnidad ? "De fábrica" : undefined}
            seleccionada={cfg.pcrUnidad === u}
            deshabilitada={ocupado}
            chevron={false}
            onClick={() =>
              cfg.pcrUnidad !== u &&
              guardar(
                () => unidadPcrAccion(u),
                () => ({
                  mensaje: `PCR en ${u}.`,
                  deshacer: () => unidadPcrAccion(cfg.pcrUnidad),
                }),
              )
            }
          />
        ))}
      </Lista>

      <Lista
        titulo="Laboratorios de la tarjeta del pase"
        pie="Los cinco que se ven en la tarjeta de cada paciente, en este orden. Tocar uno en el pase abre su gráfica."
      >
        {cfg.pase.map((k, i) => (
          <FilaLista
            key={`${i}:${k}`}
            titulo={`${i + 1}. ${PARAMETROS[k].nombre}`}
            valor={PARAMETROS[k].corto}
            etiqueta={`Lugar ${i + 1}: ${PARAMETROS[k].nombre}. Cambiar`}
            onClick={() => abrir({ tipo: "pase", lugar: i })}
          />
        ))}
        {cfg.pase.join() !== cfg.fabrica.pase.join() ? (
          <FilaLista
            accion
            titulo="Volver a los de fábrica"
            deshabilitada={ocupado}
            onClick={() =>
              guardar(
                () => labsDelPaseAccion(cfg.fabrica.pase),
                () => ({
                  mensaje: "Tarjeta del pase: los de fábrica.",
                  deshacer: () => labsDelPaseAccion(cfg.pase),
                }),
              )
            }
          />
        ) : null}
      </Lista>

      <Lista>
        <FilaLista
          accion
          titulo="Restaurar valores de fábrica"
          deshabilitada={ocupado}
          onClick={() => setRestaurar(true)}
        />
      </Lista>

      <Alerta
        abierto={restaurar}
        alCerrar={() => setRestaurar(false)}
        titulo="¿Restaurar los valores de fábrica?"
        mensaje="Rangos, cortes y unidad de la PCR vuelven a los de fábrica. Los laboratorios del pase no cambian. Lo capturado no se toca."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setRestaurar(false) },
          {
            etiqueta: "Restaurar",
            alElegir: () => {
              setRestaurar(false);
              guardar(restaurarLabsAccion, () => ({ mensaje: "Valores de fábrica restaurados." }));
            },
          },
        ]}
      />

      <Editor
        edicion={edicion}
        cfg={cfg}
        ocupado={ocupado}
        error={error}
        alCerrar={cerrar}
        alGuardarRango={(clave, r) =>
          guardar(
            () => rangoLabAccion(clave, r.min, r.max),
            () => ({
              mensaje: `${PARAMETROS[clave].nombre}: normal ${textoRango(clave, cfg, r)}.`,
              deshacer: () => rangoLabAccion(clave, cfg.rangos[clave].min, cfg.rangos[clave].max),
            }),
            (ok) => ok && cerrar(),
          )
        }
        alGuardarCorte={(clave, v) =>
          guardar(
            () => corteLabAccion(clave, v),
            () => ({
              mensaje: `${CORTES.find((c) => c.clave === clave)?.titulo ?? "Corte"}: ${v}.`,
              deshacer: () => corteLabAccion(clave, cfg.cortes[clave]),
            }),
            (ok) => ok && cerrar(),
          )
        }
        alGuardarTsh={(baja, alta) =>
          guardar(
            async () => {
              // En el orden que no choca con el otro extremo (la base exige baja < alta).
              const primero = baja >= cfg.cortes.tsh_alta ? "tsh_alta" : "tsh_baja";
              const r1 = await corteLabAccion(primero, primero === "tsh_alta" ? alta : baja);
              if (!r1.ok) return r1;
              return corteLabAccion(
                primero === "tsh_alta" ? "tsh_baja" : "tsh_alta",
                primero === "tsh_alta" ? baja : alta,
              );
            },
            () => ({ mensaje: `TSH: normal ${baja}–${alta} mUI/L.` }),
            (ok) => ok && cerrar(),
          )
        }
        alGuardarPase={(lugar, k) => {
          const nuevo = [...cfg.pase];
          const otro = nuevo.indexOf(k);
          // Si ya estaba en otro lugar, se intercambian.
          if (otro >= 0) nuevo[otro] = nuevo[lugar];
          nuevo[lugar] = k;
          guardar(
            () => labsDelPaseAccion(nuevo),
            () => ({
              mensaje: `Tarjeta del pase: ${nuevo.map((x) => PARAMETROS[x].corto).join(", ")}.`,
              deshacer: () => labsDelPaseAccion(cfg.pase),
            }),
            (ok) => ok && cerrar(),
          );
        }}
      />
    </div>
  );
}

const texto = (v: number | null, k: ClaveParametro) =>
  v === null ? "" : String(Number((v / factor(k)).toFixed(4)));

const numero = (t: string): number | null => {
  const x = t.trim().replace(",", ".");
  if (!x) return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : Number.NaN;
};

function Editor({
  edicion,
  cfg,
  ocupado,
  error,
  alCerrar,
  alGuardarRango,
  alGuardarCorte,
  alGuardarTsh,
  alGuardarPase,
}: {
  edicion: Edicion | null;
  cfg: ConfigLabs;
  ocupado: boolean;
  error: string | null;
  alCerrar: () => void;
  alGuardarRango: (k: ClaveParametro, r: Rango) => void;
  alGuardarCorte: (k: ClaveCorte, v: number) => void;
  alGuardarTsh: (baja: number, alta: number) => void;
  alGuardarPase: (lugar: number, k: ClaveParametro) => void;
}) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [antes, setAntes] = useState<Edicion | null>(null);
  if (edicion !== antes) {
    setAntes(edicion);
    setAviso(null);
    if (edicion?.tipo === "rango") {
      setA(texto(cfg.rangos[edicion.clave].min, edicion.clave));
      setB(texto(cfg.rangos[edicion.clave].max, edicion.clave));
    } else if (edicion?.tipo === "tsh") {
      setA(String(cfg.cortes.tsh_baja));
      setB(String(cfg.cortes.tsh_alta));
    } else if (edicion?.tipo === "corte") {
      const de = CORTES.find((c) => c.clave === edicion.clave)!.de;
      setA(texto(cfg.cortes[edicion.clave], de));
    }
  }
  if (!edicion) return <Modal abierto={false} alCerrar={alCerrar} titulo="" />;

  if (edicion.tipo === "pase") {
    const actual = cfg.pase[edicion.lugar];
    return (
      <Modal
        abierto
        alCerrar={alCerrar}
        titulo={`Lugar ${edicion.lugar + 1} de la tarjeta`}
        descripcion="Si ya está en otro lugar, se intercambian."
        tamano="chico"
      >
        <Lista>
          {CLAVES_PARAMETRO.map((k) => (
            <FilaLista
              key={k}
              titulo={PARAMETROS[k].nombre}
              detalle={
                cfg.pase.includes(k) && k !== actual
                  ? `Ahora en el lugar ${cfg.pase.indexOf(k) + 1}`
                  : undefined
              }
              seleccionada={k === actual}
              deshabilitada={ocupado}
              chevron={false}
              onClick={() => (k === actual ? alCerrar() : alGuardarPase(edicion.lugar, k))}
            />
          ))}
        </Lista>
        {error ? <p className="px-1 text-pie font-medium text-rojo-texto">{error}</p> : null}
      </Modal>
    );
  }

  const clave: ClaveParametro =
    edicion.tipo === "rango"
      ? edicion.clave
      : edicion.tipo === "tsh"
        ? "tsh"
        : CORTES.find((c) => c.clave === edicion.clave)!.de;
  const unidad = clave === "plaquetas" ? "mil/µL" : unidadDe(clave, cfg);
  const titulo =
    edicion.tipo === "rango"
      ? `${PARAMETROS[clave].nombre}: rango normal`
      : edicion.tipo === "tsh"
        ? "TSH: rango normal"
        : (CORTES.find((c) => c.clave === edicion.clave)?.titulo ?? "Corte");
  const corteGlucosa = cfg.cortes.glucosa_no_operable;
  const descripcion =
    edicion.tipo === "rango" && clave === "glucosa"
      ? `De fábrica: ${textoRango(clave, cfg, cfg.fabrica.rangos[clave])} ${unidad}. Debajo del mínimo, hipoglucemia (rojo). Del máximo al corte de no operable (${corteGlucosa} ${unidad}), alerta (amarillo). El máximo va debajo de ese corte.`
      : edicion.tipo === "rango"
        ? `De fábrica: ${textoRango(clave, cfg, cfg.fabrica.rangos[clave])} ${unidad}. Deja vacío el mínimo o el máximo si no tiene.`
        : edicion.tipo === "tsh"
          ? `De fábrica: ${cfg.fabrica.cortes.tsh_baja}–${cfg.fabrica.cortes.tsh_alta} mUI/L. Son los mismos cortes que usa el censo.`
          : `${CORTES.find((c) => c.clave === edicion.clave)?.ayuda ?? ""} De fábrica: ${texto(cfg.fabrica.cortes[edicion.clave], clave)} ${unidad}.`;

  function enviar() {
    setAviso(null);
    const x = numero(a);
    const y = numero(b);
    if (edicion?.tipo === "corte") {
      if (x === null || Number.isNaN(x)) return setAviso("Escribe un número.");
      const normal = cfg.rangos.glucosa.max;
      if (edicion.clave === "glucosa_no_operable" && normal !== null && x <= normal)
        return setAviso(`Va arriba del normal de la glucosa (hasta ${normal}).`);
      return alGuardarCorte(edicion.clave, x * factor(clave));
    }
    if (Number.isNaN(x) || Number.isNaN(y)) return setAviso("Escribe solo números.");
    if (edicion?.tipo === "tsh") {
      if (x === null || y === null) return setAviso("La TSH lleva mínimo y máximo.");
      if (x >= y) return setAviso("El mínimo va antes que el máximo.");
      return alGuardarTsh(x, y);
    }
    if (edicion?.tipo === "rango") {
      if (x === null && y === null) return setAviso("Escribe al menos el mínimo o el máximo.");
      if (clave === "glucosa" && (x === null || y === null))
        return setAviso("La glucosa lleva mínimo (hipoglucemia) y máximo (alerta).");
      if (x !== null && y !== null && x >= y) return setAviso("El mínimo va antes que el máximo.");
      if (clave === "glucosa" && y !== null && y >= corteGlucosa)
        return setAviso(`El máximo va debajo del corte de no operable (${corteGlucosa}).`);
      const f = factor(clave);
      return alGuardarRango(edicion.clave, {
        min: x === null ? null : x * f,
        max: y === null ? null : y * f,
      });
    }
  }

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={titulo}
      descripcion={descripcion}
      tamano="chico"
      acciones={
        <>
          <Boton onClick={enviar} cargando={ocupado} textoCargando="Guardando…">
            Guardar
          </Boton>
          <Boton variante="gris" onClick={alCerrar} disabled={ocupado}>
            Cancelar
          </Boton>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          enviar();
        }}
      >
        {edicion.tipo === "corte" ? (
          <Campo
            variante="numero"
            etiqueta="Valor"
            inputMode="decimal"
            sufijo={unidad}
            value={a}
            onChange={(e) => setA(e.target.value)}
            autoFocus
          />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Campo
              variante="numero"
              etiqueta="Mínimo"
              inputMode="decimal"
              sufijo={unidad}
              value={a}
              onChange={(e) => setA(e.target.value)}
              autoFocus
            />
            <Campo
              variante="numero"
              etiqueta="Máximo"
              inputMode="decimal"
              sufijo={unidad}
              value={b}
              onChange={(e) => setB(e.target.value)}
            />
          </div>
        )}
        {aviso || error ? (
          <p role="alert" className="px-1 text-pie font-medium text-rojo-texto">
            {aviso ?? error}
          </p>
        ) : null}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
