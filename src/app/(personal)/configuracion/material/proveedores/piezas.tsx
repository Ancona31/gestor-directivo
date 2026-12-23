"use client";

import type { ReactNode } from "react";
import {
  Boton,
  Campo,
  clases,
  FilaCampos,
  FilaLista,
  Hoja,
  Icono,
  Lista,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import {
  NOMBRE_EMPRESA_MAX,
  NUMERO_CONTRATO_MAX,
  PARTIDA_MAX,
  type DatosContrato,
  type DatosProveedor,
} from "@/lib/material/contratos";

/** Encabezado de un apartado («Contratos», «Contacto»…), como en la maqueta. */
export function Apartado({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-4 pt-2 pb-1.5">
      <h3 className="flex-1 text-pie font-semibold text-texto-secundario">{children}</h3>
      {extra}
    </div>
  );
}

/** Caja blanca agrupada (lista de iOS). */
export function Grupo({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={clases(
        "esquina-continua overflow-hidden rounded-grupo bg-superficie shadow-tarjeta",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Botón de ícono redondo de 44 px con nombre accesible y burbuja. */
export function BotonIcono({
  icono,
  etiqueta,
  ayuda,
  alTocar,
  tono = "acento",
  deshabilitado,
}: {
  icono: Parameters<typeof Icono>[0]["nombre"];
  etiqueta: string;
  /** La burbuja (lo que dice al pasar el cursor); por omisión, la etiqueta. */
  ayuda?: string;
  alTocar: () => void;
  tono?: "acento" | "rojo" | "neutro";
  deshabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={alTocar}
      disabled={deshabilitado}
      aria-label={etiqueta}
      title={ayuda ?? etiqueta}
      className={clases(
        "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno disabled:opacity-40 [@media(hover:hover)]:hover:bg-relleno-suave",
        tono === "acento" && "text-acento",
        tono === "rojo" && "text-rojo-texto",
        tono === "neutro" && "text-texto-secundario",
      )}
    >
      <Icono nombre={icono} tamano={18} grosor={2.3} />
    </button>
  );
}

/** ¿Quién es? Nombre de la empresa y contacto (opcionales). */
export function FormProveedor({
  datos,
  alCambiar,
  error,
}: {
  datos: DatosProveedor;
  alCambiar: (d: DatosProveedor) => void;
  error?: string | null;
}) {
  const poner = (c: Partial<DatosProveedor>) => alCambiar({ ...datos, ...c });
  return (
    <div className="flex flex-col gap-3">
      <Campo
        etiqueta="Nombre de la empresa"
        value={datos.nombre}
        onChange={(e) => poner({ nombre: e.currentTarget.value })}
        maxLength={NOMBRE_EMPRESA_MAX}
        placeholder="p. ej. Osteosíntesis del Golfo"
        autoComplete="off"
        error={error ?? undefined}
        autoFocus
      />
      <Campo
        etiqueta="Persona de contacto"
        value={datos.contacto}
        onChange={(e) => poner({ contacto: e.currentTarget.value })}
        maxLength={120}
        placeholder="Opcional"
        autoComplete="off"
      />
      <FilaCampos minimo="11rem">
        <Campo
          etiqueta="Teléfono"
          type="tel"
          value={datos.telefono}
          onChange={(e) => poner({ telefono: e.currentTarget.value })}
          maxLength={40}
          placeholder="Opcional"
          autoComplete="off"
        />
        <Campo
          etiqueta="Correo"
          type="email"
          value={datos.correo}
          onChange={(e) => poner({ correo: e.currentTarget.value })}
          maxLength={120}
          placeholder="Opcional"
          autoComplete="off"
        />
      </FilaCampos>
    </div>
  );
}

/** El contrato: número, año, partida (opcional), vigencia y, plegados, los montos si se conocen. */
export function FormContrato({
  datos,
  alCambiar,
  error,
  conMontos = false,
}: {
  datos: DatosContrato;
  alCambiar: (d: DatosContrato) => void;
  error?: string | null;
  conMontos?: boolean;
}) {
  const poner = (c: Partial<DatosContrato>) => alCambiar({ ...datos, ...c });
  return (
    <div className="flex flex-col gap-3">
      <Campo
        etiqueta="Número de contrato"
        value={datos.numero}
        onChange={(e) => poner({ numero: e.currentTarget.value })}
        maxLength={NUMERO_CONTRATO_MAX}
        placeholder={`p. ej. LP-OST-${datos.anio || "2027"}-045`}
        autoComplete="off"
      />
      <FilaCampos minimo="9rem">
        <Campo
          etiqueta="Año"
          inputMode="numeric"
          value={datos.anio}
          onChange={(e) => {
            const anio = e.currentTarget.value.replace(/\D/g, "").slice(0, 4);
            // Al escribir el año completo, la vigencia propuesta es ese año entero.
            poner(
              /^\d{4}$/.test(anio) && anio !== datos.anio
                ? { anio, desde: `${anio}-01-01`, hasta: `${anio}-12-31` }
                : { anio },
            );
          }}
          autoComplete="off"
        />
        <Campo
          etiqueta="Partida (opcional)"
          value={datos.partida}
          onChange={(e) => poner({ partida: e.currentTarget.value })}
          maxLength={PARTIDA_MAX}
          placeholder="p. ej. Partida 3"
          autoComplete="off"
        />
      </FilaCampos>
      <FilaCampos minimo="9rem">
        <Campo
          etiqueta="Vigente desde"
          type="date"
          value={datos.desde}
          onChange={(e) => poner({ desde: e.currentTarget.value })}
        />
        <Campo
          etiqueta="Hasta"
          type="date"
          value={datos.hasta}
          onChange={(e) => poner({ hasta: e.currentTarget.value })}
        />
      </FilaCampos>
      {conMontos ? (
        <FilaCampos minimo="9rem">
          <Campo
            etiqueta="Monto mínimo (opcional)"
            inputMode="decimal"
            value={datos.montoMinimo}
            onChange={(e) => poner({ montoMinimo: e.currentTarget.value })}
            placeholder="Sin IVA"
            autoComplete="off"
          />
          <Campo
            etiqueta="Monto máximo (opcional)"
            inputMode="decimal"
            value={datos.montoMaximo}
            onChange={(e) => poner({ montoMaximo: e.currentTarget.value })}
            placeholder="Sin IVA"
            autoComplete="off"
          />
        </FilaCampos>
      ) : null}
      {error ? (
        <p className="text-pie font-semibold text-rojo-texto" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface Consecuencia {
  icono: NombreIcono;
  color: ColorSistema;
  titulo: ReactNode;
  detalle?: ReactNode;
}

/**
 * Confirmar desactivar o reactivar (proveedor, contrato, clave, juego): una hoja con la lista de lo
 * que pasa, como en Ajustes, y un solo botón. Si algo lo impide, `bloqueo` lo dice y no hay botón.
 */
export function ConfirmarAjuste({
  abierto,
  titulo,
  consecuencias,
  accion,
  destructiva,
  bloqueo,
  ocupado,
  alConfirmar,
  alCerrar,
}: {
  abierto: boolean;
  titulo: string;
  consecuencias: Consecuencia[];
  /** El texto del botón («Desactivar», «Reactivar»). */
  accion: string;
  destructiva: boolean;
  bloqueo?: ReactNode;
  ocupado?: boolean;
  alConfirmar: () => void;
  alCerrar: () => void;
}) {
  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo={titulo}
      tamano="chico"
      accionIzquierda={
        <Boton variante="plano" onClick={alCerrar}>
          Cancelar
        </Boton>
      }
      acciones={
        bloqueo ? undefined : (
          <Boton
            variante={destructiva ? "peligro" : "primario"}
            tamano="grande"
            ancho="completo"
            onClick={alConfirmar}
            cargando={ocupado}
          >
            {accion}
          </Boton>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <Lista aria-label="Qué pasa">
          {consecuencias.map((c, i) => (
            <FilaLista
              key={i}
              icono={c.icono}
              colorIcono={c.color}
              titulo={c.titulo}
              detalle={c.detalle}
            />
          ))}
        </Lista>
        {bloqueo ? (
          <p className="px-1 text-pie font-semibold text-rojo-texto" role="alert">
            {bloqueo}
          </p>
        ) : null}
      </div>
    </Hoja>
  );
}

/** La fila de «Desactivar…» o «Reactivar…» al pie de una tarjeta (texto rojo o azul). */
export function FilaAjuste({
  texto,
  destructiva,
  alTocar,
  deshabilitada,
}: {
  texto: string;
  destructiva: boolean;
  alTocar: () => void;
  deshabilitada?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={alTocar}
      disabled={deshabilitada}
      className={clases(
        "flex min-h-[3.25rem] w-full items-center border-t border-separador px-4 text-left text-cuerpo focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado disabled:opacity-40 [@media(hover:hover)]:hover:bg-superficie-presionada/60",
        destructiva ? "text-rojo-texto" : "text-acento",
      )}
    >
      {texto}
    </button>
  );
}
