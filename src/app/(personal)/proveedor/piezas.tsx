import { Icono, type NombreIcono } from "@/componentes/ui";
import {
  NOMBRE_ESTADO_PROVEEDOR,
  type EstadoProveedor,
  type RenglonDelProveedor,
} from "@/lib/material/proveedor";
import "@/componentes/material/material.css";

const ASPECTO: Record<EstadoProveedor, { tono: string; icono: NombreIcono }> = {
  por_confirmar: { tono: "naranja", icono: "reloj" },
  otra_vez: { tono: "naranja", icono: "atencion" },
  confirmado: { tono: "verde", icono: "cheque" },
  sin_existencia: { tono: "rojo", icono: "cruz" },
  no_se_confirma: { tono: "gris", icono: "menos" },
};

/** Misma insignia que ve la jefatura, con lo que le toca decir al proveedor. */
export function InsigniaProveedor({
  estado,
  grande,
}: {
  estado: EstadoProveedor;
  grande?: boolean;
}) {
  const a = ASPECTO[estado];
  return (
    <span className="mto-est" data-tono={a.tono} data-grande={grande || undefined}>
      <Icono nombre={a.icono} tamano={12} grosor={2.6} />
      {NOMBRE_ESTADO_PROVEEDOR[estado]}
    </span>
  );
}

/** Nombre, clave y medidas a traer; a la derecha, cuántas. */
export function Pieza({ r }: { r: RenglonDelProveedor }) {
  return (
    <>
      <span className="prv-cr">
        <b>{r.nombre}</b>
        <small>{r.claves.map((k) => k.clave).join(" · ")}</small>
        {r.complemento || r.tipo === "juego" ? (
          <span>{r.complemento ?? "Todas las medidas"}</span>
        ) : null}
      </span>
      <span className="prv-cuantas">
        <Cuantas r={r} />
      </span>
    </>
  );
}

function Cuantas({ r }: { r: RenglonDelProveedor }) {
  if (r.tipo === "juego") return <b>Juego</b>;
  if (r.cantidad === null) return <span className="prv-sin">Sin número</span>;
  return (
    <>
      <b>{r.cantidad}</b>
      <small>{r.cantidad === 1 ? "pieza" : "piezas"}</small>
    </>
  );
}
