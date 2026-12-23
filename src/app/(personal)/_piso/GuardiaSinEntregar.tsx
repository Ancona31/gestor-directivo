"use client";

import { useRef, useState, useTransition } from "react";
import { Boton, Campo, EnlaceTransicion, Icono, Modal, clases } from "@/componentes/ui";
import { RUTA_ENTREGA_GUARDIA } from "@/lib/navegacion/bloques";
import { darPorEntregadaAccion, pedirEntregaAccion } from "./acciones-entrega-jefe";

/** El texto que propone la base al pedir la entrega (Ángel, 4 dic). */
export const NOTA_PEDIR_ENTREGA = "Entregar la guardia · la pidió el jefe";

/**
 * La guardia pasada no se ha entregado (Ángel, 4 y 5 dic; 0581, 0592): «Cómo va la guardia» la
 * sigue mostrando todo el día, hasta las 07:00 siguientes, y aquí se dice, en rojo y para todos,
 * «No se ha entregado la guardia A · entregar guardia para actualizar». Pasada la hora de corte se
 * sigue pudiendo entregar, como tardía. Con un toque:
 *  - quien la puede cerrar (la misma regla de la base): «Entregar guardia»;
 *  - el jefe: «Dar por entregada» (queda registrado que la cerró él) y «Pedir que la entreguen»
 *    (prioritario para todos los residentes, texto editable, se cierra solo al entregarse).
 * `nota="manual"`: servicio sin residentes en la guardia; nadie la reclama, sin rojo: el jefe la
 * cierra a mano con el mismo toque.
 */
export function GuardiaSinEntregar({
  nota,
  guardia,
  enCurso,
  puedoCerrar,
  esJefe,
  puedoDarPorEntregada,
  pedida,
  tarde = false,
  className,
}: {
  nota: "sin_entregar" | "manual";
  /** Letra de la guardia que la debe («A»); null sin rol. */
  guardia: string | null;
  /** Lo que ya lleva la guardia de hoy desde sus 07:00 («2 ingresos»), o null. */
  enCurso?: string | null;
  puedoCerrar: boolean;
  esJefe: boolean;
  puedoDarPorEntregada: boolean;
  /** Ya se pidió (el texto del pedido vigente), o null. */
  pedida?: string | null;
  /** Ya pasó la hora de corte: si la entregan ahora, queda como tardía (0592). */
  tarde?: boolean;
  className?: string;
}) {
  const roja = nota === "sin_entregar";
  const [hoja, setHoja] = useState(false);
  const [texto, setTexto] = useState(NOTA_PEDIR_ENTREGA);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [cerrando, iniciarCierre] = useTransition();
  const [pidiendo, iniciarPedido] = useTransition();
  // Una clave por toque: un doble toque o un reintento no duplican nada.
  const claveCierre = useRef<string>("");
  const clavePedido = useRef<string>("");

  const darPorEntregada = () => {
    if (!claveCierre.current) claveCierre.current = crypto.randomUUID();
    setError(null);
    iniciarCierre(async () => {
      const r = await darPorEntregadaAccion(claveCierre.current);
      if (!r.ok) setError(r.error);
      else setHecho("La diste por entregada: queda registrado que la cerró el jefe.");
    });
  };
  const pedir = () => {
    if (!clavePedido.current) clavePedido.current = crypto.randomUUID();
    setError(null);
    iniciarPedido(async () => {
      const r = await pedirEntregaAccion(texto, clavePedido.current);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setHoja(false);
      setHecho("Se pidió la entrega a todos los residentes.");
    });
  };

  return (
    <div
      data-guardia-sin-entregar={nota}
      // Lo rojo de adentro va con el título en rojo de «Cómo va la guardia» (§5.4.3).
      data-rojo={roja ? "" : undefined}
      role={roja ? "status" : undefined}
      className={clases("flex items-start gap-2.5 px-4 py-3 lg:px-3 lg:py-2.5", className)}
    >
      <Icono
        nombre={roja ? "atencion" : "reloj"}
        tamano={16}
        grosor={2.2}
        className={clases("mt-0.5 shrink-0", roja ? "text-rojo-texto" : "text-texto-secundario")}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1 text-subencabezado lg:text-pie">
        <b className={clases("font-semibold", roja ? "text-rojo-texto" : "text-texto")}>
          {roja
            ? `No se ha entregado la guardia${guardia ? ` ${guardia}` : ""} · entregar guardia para actualizar`
            : "Guardia sin entregar · la cierra el jefe"}
        </b>
        <span className="text-texto-secundario">
          {roja
            ? `Aquí se ve la guardia${guardia ? ` ${guardia}` : ""} hasta que se entregue.`
            : "Sin residentes en la guardia: aquí se ve la anterior hasta que la cierres."}
          {enCurso ? ` La de hoy ya lleva ${enCurso} desde las 07:00.` : ""}
          {roja && tarde ? " Ya pasó la hora de corte: se entrega como tardía." : ""}
        </span>
        {pedida ? (
          <span data-entrega-pedida="" className="flex items-center gap-1 text-rojo-texto">
            <Icono nombre="bandera" tamano={12} grosor={2.6} />
            {pedida}
          </span>
        ) : null}
        {hecho ? <span className="text-verde-texto">{hecho}</span> : null}
        {error ? (
          <span role="alert" className="text-rojo-texto">
            {error}
          </span>
        ) : null}
        {puedoCerrar || (esJefe && puedoDarPorEntregada) ? (
          <span className="mt-1 flex flex-wrap gap-2">
            {puedoCerrar ? (
              <EnlaceTransicion
                href={RUTA_ENTREGA_GUARDIA}
                transicion="avanzar"
                data-entregar-desde-nota=""
                // Tintado, no relleno: en Resumen de piso el único botón relleno es el de la tarjeta
                // «Ahora» (que ya lleva a la entrega cuando toca); este bloque ya no se pliega.
                className="inline-flex h-9 items-center rounded-full bg-acento-suave px-4 font-semibold text-acento"
              >
                Entregar guardia
              </EnlaceTransicion>
            ) : null}
            {esJefe && puedoDarPorEntregada ? (
              <>
                <Boton
                  tamano="compacto"
                  variante={puedoCerrar ? "gris" : "primario"}
                  onClick={darPorEntregada}
                  cargando={cerrando}
                  data-dar-por-entregada=""
                >
                  Dar por entregada
                </Boton>
                {roja && !pedida ? (
                  <Boton
                    tamano="compacto"
                    variante="peligro-tintado"
                    onClick={() => {
                      clavePedido.current = "";
                      setTexto(NOTA_PEDIR_ENTREGA);
                      setError(null);
                      setHoja(true);
                    }}
                    data-pedir-entrega=""
                  >
                    Pedir que la entreguen
                  </Boton>
                ) : null}
              </>
            ) : null}
          </span>
        ) : null}
      </span>
      <Modal
        abierto={hoja}
        alCerrar={() => setHoja(false)}
        titulo="Pedir que entreguen la guardia"
        descripcion="Les llega a todos los residentes como prioritario y se quita solo al entregarse."
        tamano="chico"
        acciones={
          <>
            <Boton
              onClick={pedir}
              cargando={pidiendo}
              disabled={!texto.trim()}
              data-confirmar-pedir-entrega=""
            >
              Pedir
            </Boton>
            <Boton variante="gris" onClick={() => setHoja(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        <form
          className="flex flex-col gap-3 pb-1"
          onSubmit={(e) => {
            e.preventDefault();
            pedir();
          }}
        >
          <Campo
            etiqueta="Texto"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={140}
            error={error ?? undefined}
          />
        </form>
      </Modal>
    </div>
  );
}
