"use client";

import { useEffect, useState } from "react";
import { Campo, ControlSegmentado } from "@/componentes/ui";
import {
  AMBITO_INICIAL,
  AMBITOS,
  CATEGORIA_INICIAL,
  CATEGORIAS_ESCRITAS,
  MAX_PAQUETES,
  MAX_SERVICIO,
  PAQUETES_RAPIDOS,
  SERVICIOS_DE_FABRICA,
  TIPOS_SANGRE,
  servicioEnTexto,
  type AmbitoInterconsulta,
  type CategoriaEscrita,
  type Interconsulta,
  type PedidoPendiente,
  type TipoSangreDonacion,
} from "@/lib/dominio/censo";
import { leerServiciosAccion } from "./acciones";
import { Opcion } from "./PedirPendiente";
import {
  GrupoAjustes,
  ListaDeOpciones,
  RenglonElegir,
  type OpcionAjuste,
  type RenglonAbierto,
} from "./AjustesDelPendiente";

/**
 * Lo que «Agregar pendiente» pregunta además del pendiente (u2, Ángel 4-dic;
 * docs/especificacion/origen/pendientes-con-categoria.md):
 *  - la interconsulta: «¿A qué servicio?» (los del catálogo, un toque; «Otro» con texto) y
 *    «¿Dentro o fuera de la unidad?» (dentro por omisión: 4-30-200; fuera: 4-30-8);
 *  - los donadores: «¿Cuántos paquetes?» (1·2·3·4, un toque; «Otro» hasta 10) y el tipo de sangre
 *    solo si el expediente no lo trae;
 *  - el pendiente escrito: su categoría (renglón «¿Qué es?»; «Pendiente simple» elegida al abrir).
 * Sirve igual en la ficha, el pase, el censo del jefe, el médico de base y el prioritario.
 */

/** Servicios para «¿A qué servicio?»: los de fábrica de inmediato y los del catálogo al llegar. */
export function useServicios(abierto: boolean): readonly string[] {
  const [lista, setLista] = useState<readonly string[]>(SERVICIOS_DE_FABRICA);
  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    void leerServiciosAccion()
      .catch(() => null)
      .then((r) => {
        if (vigente && r && r.ok && r.valor.length) setLista(r.valor);
      });
    return () => {
      vigente = false;
    };
  }, [abierto]);
  return lista;
}

// ── Interconsulta ─────────────────────────────────────────────────────────────
export interface EstadoInterconsulta {
  ambito: AmbitoInterconsulta;
  servicio: string | null;
  /** «Otro»: el servicio se escribe. */
  otro: boolean;
  otroTexto: string;
}
export const INTERCONSULTA_VACIA: EstadoInterconsulta = {
  ambito: AMBITO_INICIAL,
  servicio: null,
  otro: false,
  otroTexto: "",
};

/** La interconsulta elegida, o null si falta el servicio. */
export function interconsultaElegida(e: EstadoInterconsulta): Interconsulta | null {
  const servicio = (e.otro ? e.otroTexto : (e.servicio ?? "")).trim().replace(/\s+/g, " ");
  return servicio ? { servicio: servicio.slice(0, MAX_SERVICIO), ambito: e.ambito } : null;
}

/**
 * «¿Dentro o fuera de la unidad?» y «¿A qué servicio?». Con `alTocar`, tocar un servicio ya
 * agrega el pendiente (un toque); sin él, lo deja elegido (el escrito se agrega con «Agregar»).
 */
export function ElegirInterconsulta({
  servicios,
  valor,
  alCambiar,
  alTocar,
  deshabilitado,
}: {
  servicios: readonly string[];
  valor: EstadoInterconsulta;
  alCambiar: (v: EstadoInterconsulta) => void;
  alTocar?: (i: Interconsulta) => void;
  deshabilitado?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3" data-elegir-interconsulta="">
      <ControlSegmentado
        etiqueta="¿Dentro o fuera de la unidad?"
        anchoCompleto
        opciones={AMBITOS.map((a) => ({
          valor: a.valor,
          etiqueta: (
            <span className="truncate">
              {a.valor === "dentro" ? "Dentro" : "Fuera"} · {a.formato}
            </span>
          ),
          etiquetaAccesible: `${a.titulo} (${a.formato})`,
        }))}
        valor={valor.ambito}
        alCambiar={(a) => alCambiar({ ...valor, ambito: a === "fuera" ? "fuera" : "dentro" })}
      />
      <div className="flex flex-col gap-2">
        <p className="px-1 text-pie text-texto-secundario">¿A qué servicio?</p>
        <div role="radiogroup" aria-label="¿A qué servicio?" className="flex flex-wrap gap-2">
          {servicios.map((s) => (
            <Opcion
              key={s}
              marcada={!valor.otro && valor.servicio === s}
              deshabilitado={deshabilitado}
              alElegir={() => {
                const v = { ...valor, servicio: s, otro: false };
                alCambiar(v);
                if (alTocar) alTocar({ servicio: s, ambito: v.ambito });
              }}
            >
              <span data-servicio={s}>{s}</span>
            </Opcion>
          ))}
          <Opcion
            marcada={valor.otro}
            deshabilitado={deshabilitado}
            alElegir={() => alCambiar({ ...valor, otro: true, servicio: null })}
          >
            <span data-servicio-otro="">Otro</span>
          </Opcion>
        </div>
      </div>
      {valor.otro ? (
        <Campo
          etiqueta="Servicio"
          placeholder="Ej. Hematología"
          value={valor.otroTexto}
          onChange={(e) => alCambiar({ ...valor, otroTexto: e.target.value })}
          maxLength={MAX_SERVICIO}
          autoFocus
          enterKeyHint="done"
          data-servicio-escrito=""
        />
      ) : null}
    </div>
  );
}

// ── Donadores ─────────────────────────────────────────────────────────────────
export interface EstadoDonacion {
  /** «Otro»: los paquetes se escriben (5 a 10). */
  otro: boolean;
  otroTexto: string;
  tipoSangre: TipoSangreDonacion | null;
}
export const DONACION_VACIA: EstadoDonacion = { otro: false, otroTexto: "", tipoSangre: null };

export function paquetesEscritos(e: EstadoDonacion): number | null {
  const n = Number(e.otroTexto.trim());
  return e.otro && Number.isInteger(n) && n >= 1 && n <= MAX_PAQUETES ? n : null;
}

/**
 * «¿Cuántos paquetes?»: un toque agrega el pendiente. El tipo de sangre se pregunta solo si el
 * expediente no lo trae (`pideTipo`), antes, y es opcional.
 */
export function ElegirDonacion({
  valor,
  alCambiar,
  alTocar,
  pideTipo,
  deshabilitado,
}: {
  valor: EstadoDonacion;
  alCambiar: (v: EstadoDonacion) => void;
  alTocar: (paquetes: number) => void;
  pideTipo: boolean;
  deshabilitado?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3" data-elegir-donacion="">
      {pideTipo ? (
        <div className="flex flex-col gap-2">
          <p className="px-1 text-pie text-texto-secundario">
            Tipo de sangre <span className="text-leyenda">(si lo sabes)</span>
          </p>
          <div role="radiogroup" aria-label="Tipo de sangre" className="flex flex-wrap gap-2">
            {TIPOS_SANGRE.map((t) => (
              <Opcion
                key={t}
                marcada={valor.tipoSangre === t}
                deshabilitado={deshabilitado}
                alElegir={() =>
                  alCambiar({ ...valor, tipoSangre: valor.tipoSangre === t ? null : t })
                }
              >
                <span data-tipo-sangre={t}>{t}</span>
              </Opcion>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <p className="px-1 text-pie text-texto-secundario">¿Cuántos paquetes globulares?</p>
        <div
          role="group"
          aria-label="¿Cuántos paquetes globulares?"
          className="flex flex-wrap gap-2"
        >
          {PAQUETES_RAPIDOS.map((n) => (
            <button
              key={n}
              type="button"
              disabled={deshabilitado}
              data-paquetes={n}
              onClick={() => alTocar(n)}
              className="boton-resorte inline-flex h-9 min-w-11 items-center justify-center rounded-full bg-superficie px-3.5 text-subencabezado text-texto disabled:opacity-50"
            >
              {n}
            </button>
          ))}
          <Opcion
            marcada={valor.otro}
            deshabilitado={deshabilitado}
            alElegir={() => alCambiar({ ...valor, otro: !valor.otro })}
          >
            <span data-paquetes-otro="">Otro</span>
          </Opcion>
        </div>
      </div>
      {valor.otro ? (
        <Campo
          etiqueta={`Paquetes (hasta ${MAX_PAQUETES})`}
          inputMode="numeric"
          placeholder="Ej. 6"
          value={valor.otroTexto}
          onChange={(e) => alCambiar({ ...valor, otroTexto: e.target.value.replace(/\D/g, "") })}
          maxLength={2}
          autoFocus
          enterKeyHint="done"
          data-paquetes-escritos=""
        />
      ) : null}
    </div>
  );
}

// ── Escrito con su categoría ──────────────────────────────────────────────────
export interface EstadoEscrito {
  categoria: CategoriaEscrita;
  interconsulta: EstadoInterconsulta;
  /**
   * «Hb posquirúrgica», dentro de Laboratorio (z1): se guarda como el tipo `hb_posquirurgica` de
   * siempre (con su nombre de siempre), no como un laboratorio escrito: de eso depende que la
   * captura de la Hb la marque posquirúrgica y cierre el pendiente (0593).
   */
  hb: boolean;
}
export const ESCRITO_INICIAL: EstadoEscrito = {
  categoria: CATEGORIA_INICIAL,
  interconsulta: INTERCONSULTA_VACIA,
  hb: false,
};

/** El pedido del texto escrito con su categoría; null si falta algo (texto o servicio). */
export function pedidoEscrito(texto: string, e: EstadoEscrito): PedidoPendiente | null {
  if (!texto.trim()) return null;
  if (e.categoria === "laboratorio" && e.hb) return { tipo: "hb_posquirurgica" };
  if (e.categoria !== "interconsulta") return { texto, categoria: e.categoria };
  const i = interconsultaElegida(e.interconsulta);
  return i ? { texto, categoria: "interconsulta", interconsulta: i } : null;
}

const HB = "hb_posquirurgica";

/**
 * «¿Qué es?»: la categoría del pendiente escrito, en su renglón (z1, lista de ajustes). Al tocarlo
 * se abre en el sitio la lista con la ayuda de cada una; elegir cierra. Dentro de Laboratorio, si
 * `hbDisponible`, va «Hb posquirúrgica». La interconsulta pregunta lo suyo debajo del renglón.
 */
export function CategoriaDelEscrito({
  texto,
  valor,
  alCambiar,
  servicios,
  renglones,
  hbDisponible = false,
  deshabilitado,
}: {
  texto: string;
  valor: EstadoEscrito;
  alCambiar: (v: EstadoEscrito) => void;
  servicios: readonly string[];
  renglones: RenglonAbierto;
  hbDisponible?: boolean;
  deshabilitado?: boolean;
}) {
  const hb = valor.hb && valor.categoria === "laboratorio";
  const elegida = CATEGORIAS_ESCRITAS.find((c) => c.valor === valor.categoria);
  const opciones: OpcionAjuste[] = [];
  for (const c of CATEGORIAS_ESCRITAS) {
    opciones.push({
      valor: c.valor,
      titulo: c.titulo,
      detalle: c.ayuda,
      datos: { "data-categoria": c.valor },
    });
    if (c.valor === "laboratorio" && hbDisponible)
      opciones.push({
        valor: HB,
        titulo: "Hb posquirúrgica",
        detalle: "La de siempre: al capturar la Hb se marca posquirúrgica y se cierra.",
        dentro: true,
        datos: { "data-categoria": HB },
      });
  }
  function elegir(v: string) {
    renglones.cerrar();
    if (v === HB) return alCambiar({ ...valor, categoria: "laboratorio", hb: true });
    const nueva = { ...valor, categoria: v as CategoriaEscrita, hb: false };
    // El servicio que ya viene en el texto («… a Hematología») queda elegido.
    if (v === "interconsulta" && !nueva.interconsulta.servicio && !nueva.interconsulta.otro) {
      const s = servicioEnTexto(texto, servicios);
      if (s) nueva.interconsulta = { ...nueva.interconsulta, servicio: s };
    }
    alCambiar(nueva);
  }
  const ayuda = hb
    ? "Se guarda como «Hb posquirúrgica», con su solicitud y su captura de siempre."
    : elegida?.ayuda;
  return (
    <div className="flex flex-col gap-2" data-categoria-escrito="">
      <GrupoAjustes>
        <RenglonElegir
          clave="categoria"
          etiqueta="¿Qué es?"
          valor={hb ? "Hb posquirúrgica" : (elegida?.titulo ?? "")}
          resaltado={hb || valor.categoria !== CATEGORIA_INICIAL}
          renglones={renglones}
          deshabilitado={deshabilitado}
        >
          <ListaDeOpciones
            etiqueta="Categoría del pendiente"
            opciones={opciones}
            elegida={hb ? HB : valor.categoria}
            alElegir={elegir}
            deshabilitado={deshabilitado}
          />
        </RenglonElegir>
      </GrupoAjustes>
      {ayuda && renglones.abierto !== "categoria" ? (
        <p className="px-4 text-pie text-texto-secundario">{ayuda}</p>
      ) : null}
      {valor.categoria === "interconsulta" ? (
        <ElegirInterconsulta
          servicios={servicios}
          valor={valor.interconsulta}
          alCambiar={(i) => alCambiar({ ...valor, interconsulta: i })}
          deshabilitado={deshabilitado}
        />
      ) : null}
    </div>
  );
}
