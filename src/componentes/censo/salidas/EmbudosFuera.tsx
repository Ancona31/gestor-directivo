"use client";

/**
 * "Sale de la unidad" y "Regresó" (a otra hora) sobre EmbudoPasos, como los demás embudos de
 * salida: resumen, confirmar y la pantalla "Hecho" con Deshacer en su plazo. Volver a otra cama
 * es el cambio de cama de siempre: se ofrece como segundo paso opcional en "Hecho".
 */
import Link from "next/link";
import { useCallback, useMemo, useRef } from "react";
import { EstadoResumen, clasesBoton } from "@/componentes/ui";
import { duracionCorta, horaCorta, queYDonde } from "@/lib/dominio/censo";
import {
  deshacerFueraAccion,
  regresoAUnidadAccion,
  saleDeUnidadAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { EmbudoPasos } from "./EmbudoPasos";
import {
  ConHecho,
  Resuelto,
  aGuardado,
  errorDe,
  useBorradorSalida,
  type PacienteSalida,
} from "./EmbudosSalida";
import {
  AHORA,
  horaElegida,
  pasosFuera,
  pasosRegreso,
  planFuera,
  textoConfirmarFuera,
} from "./flujo-fuera";
import { OTRA, type Respuestas } from "./flujo-salidas";

const nuevaClave = () => crypto.randomUUID();

function OtraCama({ estanciaId }: { estanciaId: string }) {
  return (
    <Link
      href={`/censo/${estanciaId}/cama`}
      replace
      className={clasesBoton({ variante: "tintado", tamano: "grande", ancho: "completo" })}
    >
      Volvió a otra cama
    </Link>
  );
}

// ── Sale de la unidad ──────────────────────────────────────────────────────────
export function EmbudoFuera({
  p,
  unidades,
}: {
  p: PacienteSalida;
  /** Unidades de destino que teclea el jefe (más "Otra"). */
  unidades: readonly string[];
}) {
  const borrador = useBorradorSalida(p, "fuera", "Sale de la unidad");
  const clave = useRef(nuevaClave());
  const ahora = useMemo(() => new Date(), []);
  const pasos = useCallback((a: Respuestas) => pasosFuera(a, unidades, ahora), [unidades, ahora]);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Sale de la unidad"}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="salir"
          pasos={pasos}
          textoConfirmar={textoConfirmarFuera}
          abajoDelResumen={() => (
            <EstadoResumen
              color="gris"
              titulo={p.cama ? `Su cama ${p.cama} queda apartada` : "Sigue en el censo"}
              detalle="Sigue ocupada y con sus pendientes. Al volver, toca «Regresó» en su ficha."
            />
          )}
          alGuardar={async (a) => {
            const plan = planFuera(a, new Date());
            if (a.fh === OTRA && !plan.salioEn)
              return { ok: false, codigo: "dato", error: "Revisa la hora de salida." };
            const r = await saleDeUnidadAccion(p.estanciaId, plan, clave.current);
            if (r.ok)
              listo({
                titulo: "Fuera de la unidad",
                detalle: [
                  p.nombre,
                  queYDonde(r.valor),
                  `desde ${horaCorta(r.valor.salio_en)}`,
                  p.cama ? `su cama ${p.cama} queda apartada` : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                icono: "salir",
                color: "gris",
                deshacer: {
                  hacer: async () =>
                    errorDe(await deshacerFueraAccion(p.estanciaId, r.valor.id, "salida")),
                },
                textoDeshecho: "Sigue en la unidad",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Regresó (a otra hora) ──────────────────────────────────────────────────────
export function EmbudoRegreso({
  p,
  salioEn,
  queDonde,
}: {
  p: PacienteSalida;
  salioEn: string;
  /** "Estudio en HGZ 1" (para la ayuda). */
  queDonde: string;
}) {
  const borrador = useBorradorSalida(p, "regreso", "Regresó");
  const clave = useRef(nuevaClave());
  const ahora = useMemo(() => new Date(), []);
  const pasos = useCallback(
    (a: Respuestas) =>
      pasosRegreso(a, ahora, salioEn).map((x, i) =>
        i === 0 ? { ...x, ayuda: `${queDonde} · ${x.ayuda ?? ""}`.trim() } : x,
      ),
    [ahora, salioEn, queDonde],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Regresó"}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="entrar"
          pasos={pasos}
          unaPregunta
          alGuardar={async (a, o) => {
            const v = o?.valor ?? a.rh;
            let regresoEn: string | null = null;
            if (v !== AHORA) {
              regresoEn = horaElegida(a, "rh", new Date());
              if (!regresoEn)
                return { ok: false, codigo: "dato", error: "Revisa la hora de regreso." };
            }
            const r = await regresoAUnidadAccion(p.estanciaId, regresoEn, clave.current);
            if (r.ok)
              listo({
                titulo: "Regresó a la unidad",
                detalle: [
                  p.nombre,
                  r.valor.cerrada_en
                    ? `fuera ${duracionCorta(r.valor.salio_en, r.valor.cerrada_en)}`
                    : null,
                  p.cama ? `en su cama ${p.cama}` : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                icono: "entrar",
                color: "azul",
                acciones: <OtraCama estanciaId={p.estanciaId} />,
                deshacer: {
                  hacer: async () =>
                    errorDe(await deshacerFueraAccion(p.estanciaId, r.valor.id, "regreso")),
                },
                textoDeshecho: "Sigue fuera de la unidad",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}
