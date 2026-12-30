"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Boton, Icono, Notificacion } from "@/componentes/ui";
import type { Resultado } from "@/lib/datos/material/comun";
import type { Impresion } from "@/lib/material/pedido";
import { claveDeEnvio } from "./fuentes";
import { ValeDeMaterial } from "./ValeDeMaterial";

/** Lo que guarda la impresión; sin red, contestan que no. `clave`: el id de esa impresión. */
export interface FuentesDeVale {
  /** `enElPapel`: a nombre de quién salió la hoja. Si ya no es quien toca, no se anota y contesta `viejo`. */
  marcar: (clave: string, enElPapel: string | null) => Promise<Resultado<Impresion>>;
  /** ¿Ya sale a nombre de otra persona? null: no; si sí, quién. */
  otraPersona: (enElPapel: string | null) => Promise<Resultado<{ ahora: string } | null>>;
  /** Cambia cuando algo cambió en el servicio (en vivo). */
  cambios?: number;
  /** null: ya no estaba; hay que volver a leer el pedido. */
  quitar: (clave: string) => Promise<Resultado<Impresion | null>>;
}

export interface OpcionesDeVale {
  /** `rutaDelVale(destino)`. */
  ruta: string;
  paciente: string;
  fuentes: FuentesDeVale;
  /** Ya guardado: cómo quedó lo impreso. null: hay que volver a leer el pedido. */
  alCambiar?: (i: Impresion | null) => void;
}

type AvisoDeVale =
  | { tipo: "impresa"; clave: string }
  | { tipo: "falla"; titulo: string; error: string; repetir: () => void; imprimir?: true };

/** La persona volvió a la página: el diálogo de impresión ya se cerró (ver `limpiarAlVolver` en entrega.ts). */
const VUELVE = ["pointermove", "pointerdown", "keydown"] as const;

/**
 * Imprimir la solicitud de material (105, Ángel, 26-dic). El navegador no dice si la hoja salió o si se
 * canceló: queda como impresa y se ofrece corregirlo. «No se imprimió» quita solo esa impresión y abre
 * otra vez la impresión; «Dejar sin imprimir» solo la quita. Ninguna toca el material ni el pendiente.
 * `piezas` va una vez, donde se use (dentro de su ventana, si la hay).
 */
export function useImprimirVale({ ruta, paciente, fuentes, alCambiar }: OpcionesDeVale) {
  const [abierta, setAbierta] = useState<{ vez: number; directo: boolean } | null>(null);
  const [aviso, setAviso] = useState<AvisoDeVale | null>(null);
  const [visible, setVisible] = useState(false);
  // En orden: no se quita una impresión que todavía se está guardando.
  const cola = useRef<Promise<unknown>>(Promise.resolve());
  const soltar = useRef<(() => void) | null>(null);
  useEffect(() => () => soltar.current?.(), []);

  const enOrden = <T,>(f: () => Promise<Resultado<T>>): Promise<Resultado<T>> => {
    const r = cola.current.then(f);
    cola.current = r;
    return r;
  };
  const decir = (a: AvisoDeVale) => {
    setAviso(a);
    setVisible(true);
  };
  const cerrarAviso = useCallback(() => setVisible(false), []);

  const abrir = (directo = false) => {
    setVisible(false);
    setAbierta((a) => ({ vez: (a?.vez ?? 0) + 1, directo }));
  };

  const marcar = async (clave: string, enElPapel: string | null, listo: Promise<void>) => {
    const r = await enOrden(() => fuentes.marcar(clave, enElPapel));
    if (r.ok) alCambiar?.(r.valor);
    await listo;
    if (r.ok) decir({ tipo: "impresa", clave });
    else if (r.viejo)
      decir({
        tipo: "falla",
        titulo: "Hay que imprimirla otra vez",
        error: r.error,
        repetir: () => abrir(true),
        imprimir: true,
      });
    else
      decir({
        tipo: "falla",
        titulo: "No se anotó como impresa",
        error: r.error,
        repetir: () => void marcar(clave, enElPapel, Promise.resolve()),
      });
  };

  const quitar = async (clave: string) => {
    const r = await enOrden(() => fuentes.quitar(clave));
    if (r.ok) alCambiar?.(r.valor);
    else
      decir({
        tipo: "falla",
        titulo: "Sigue como impresa",
        error: r.error,
        repetir: () => void quitar(clave),
      });
  };

  /** Sin red no se detiene: lo revisa la base al anotarla. */
  const otraPersona = async (enElPapel: string | null) => {
    const r = await fuentes.otraPersona(enElPapel);
    return r.ok ? r.valor : null;
  };

  /** Quita esa impresión y abre otra vez la impresión. */
  const noSeImprimio = (clave: string) => {
    void quitar(clave);
    abrir(true);
  };
  const dejarSinImprimir = (clave: string) => {
    setVisible(false);
    void quitar(clave);
  };

  /** La hoja se queda hasta que la persona vuelve: quitarla con el diálogo abierto puede imprimirla en blanco. */
  const cerrarAlVolver = () =>
    new Promise<void>((listo) => {
      soltar.current?.();
      const alVolver = () => {
        soltar.current?.();
        setAbierta(null);
        listo();
      };
      VUELVE.forEach((e) => window.addEventListener(e, alVolver, { capture: true }));
      soltar.current = () => {
        VUELVE.forEach((e) => window.removeEventListener(e, alVolver, { capture: true }));
        soltar.current = null;
      };
    });

  // En su propia caja: el pie de una ventana estira lo que lleva dentro, y el aviso no es un botón.
  const piezas = (
    <div className="contents">
      {abierta ? (
        <ValeDeMaterial
          key={abierta.vez}
          ruta={ruta}
          paciente={paciente}
          imprimirAlAbrir={abierta.directo}
          cambios={fuentes.cambios}
          otraPersona={otraPersona}
          alImprimir={(enElPapel) => void marcar(claveDeEnvio(), enElPapel, cerrarAlVolver())}
        />
      ) : null}
      <Notificacion
        visible={visible}
        alCerrar={cerrarAviso}
        duracion={9000}
        icono={aviso?.tipo === "falla" ? "atencion" : "imprimir"}
        tono={aviso?.tipo === "falla" ? "naranja" : "verde"}
        titulo={aviso?.tipo === "falla" ? aviso.titulo : "Solicitud de material impresa"}
        mensaje={aviso?.tipo === "falla" ? aviso.error : undefined}
        deQuien={paciente}
        accionIcono={
          aviso?.tipo === "impresa"
            ? {
                etiqueta: "No se imprimió",
                texto: "No se imprimió",
                icono: "imprimir",
                alElegir: () => noSeImprimio(aviso.clave),
              }
            : undefined
        }
        accion={
          aviso?.tipo === "impresa"
            ? { etiqueta: "Dejar sin imprimir", alElegir: () => dejarSinImprimir(aviso.clave) }
            : aviso
              ? {
                  etiqueta: aviso.imprimir ? "Imprimir otra vez" : "Volver a intentar",
                  alElegir: aviso.repetir,
                }
              : undefined
        }
      />
    </div>
  );
  return { piezas, abrir: () => abrir(), noSeImprimio, dejarSinImprimir };
}

/** El botón que abre la solicitud (un `<button type="button">` sin manejador propio), con todo lo suyo. */
export function ImprimirVale({
  disparador,
  ...opciones
}: OpcionesDeVale & { disparador: ReactNode }) {
  const vale = useImprimirVale(opciones);
  return (
    <>
      <span className="contents" onClick={vale.abrir}>
        {disparador}
      </span>
      {vale.piezas}
    </>
  );
}

/** Los dos botones, a la mano mientras la impresión es reciente (el aviso ya se fue). */
export function CorregirImpresion({
  clave,
  vale,
}: {
  clave: string;
  vale: ReturnType<typeof useImprimirVale>;
}) {
  return (
    <div className="mto-pie flex flex-wrap gap-2" data-corregir-impresion="">
      <Boton tamano="compacto" variante="gris" onClick={() => vale.noSeImprimio(clave)}>
        <Icono nombre="imprimir" tamano={15} className="mr-1.5" />
        No se imprimió
      </Boton>
      <Boton tamano="compacto" variante="gris" onClick={() => vale.dejarSinImprimir(clave)}>
        Dejar sin imprimir
      </Boton>
    </div>
  );
}
