"use client";

/**
 * "Sale de la unidad" y "Regresó" (a otra hora) sobre EmbudoPasos, como los demás embudos de
 * salida. «Sale de la unidad» es embudo corto (entrevista del 2-dic, punto 7): la última
 * respuesta guarda, sin «Revisa y confirma» ni «Listo», y la barra «Sigue» ofrece «Deshacer» en su
 * plazo (10 min, 0191). Volver a otra cama es el cambio de cama de siempre: se ofrece en la barra
 * tras «Regresó». Al salir se contesta si su cama se guarda o se libera (0191); si se liberó,
 * "Regresó" pide cama.
 */
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef } from "react";
import { EstadoResumen } from "@/componentes/ui";
import { duracionCorta, horaCorta, queYDonde } from "@/lib/dominio/censo";
import {
  deshacerFueraAccion,
  regresoAUnidadAccion,
  saleDeLaUnidadAccion,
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
  destinoDeRegreso,
  horaElegida,
  pasosFuera,
  pasosRegreso,
  planFuera,
  textoCamaAlSalir,
  textoConfirmarFuera,
  type CamaDeRegreso,
} from "./flujo-fuera";
import { OTRA, type Respuestas } from "./flujo-salidas";
import { useReloj } from "@/componentes/RelojDelHospital";
import { noSabemos } from "@/lib/navegacion/acciones";

const nuevaClave = () => crypto.randomUUID();

// ── Sale de la unidad ──────────────────────────────────────────────────────────
export function EmbudoFuera({
  p,
  unidades,
}: {
  p: PacienteSalida;
  /** Unidades de destino que teclea el jefe (más "Otra"). */
  unidades: readonly string[];
}) {
  const reloj = useReloj();
  const clave = useRef(nuevaClave());
  const ahora = useMemo(() => reloj.ahora(), [reloj]);
  // Solo con cama propia se pregunta si se guarda (en espera o en cama ajena no hay qué guardar).
  const cama = p.camaAjena ? null : p.cama;
  const router = useRouter();
  // Si contestó por otra cama, el borrador no se retoma: se vuelve a preguntar por la que tiene.
  const borrador = useBorradorSalida(p, cama ? `fuera-${cama}` : "fuera", "Sale de la unidad");
  const pasos = useCallback(
    (a: Respuestas) => pasosFuera(a, unidades, ahora, cama, reloj.zona),
    [unidades, ahora, cama, reloj.zona],
  );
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
          sinRevision={() => true}
          textoConfirmar={textoConfirmarFuera}
          abajoDelResumen={(a) => {
            const guarda = planFuera(a, ahora, reloj.zona).guardaCama;
            return (
              <EstadoResumen
                color="gris"
                titulo={textoCamaAlSalir(cama, guarda) ?? "Sigue en el censo"}
                detalle={
                  cama && guarda === false
                    ? "Sigue en el censo con sus pendientes, sin cama. Al volver, «Regresó» te pide cama."
                    : cama
                      ? "Sigue ocupada y con sus pendientes. Al volver, toca «Regresó» en su ficha."
                      : "Sigue con sus pendientes. Al volver, toca «Regresó» en su ficha."
                }
              />
            );
          }}
          alGuardar={async (a) => {
            const plan = planFuera(a, reloj.ahora(), reloj.zona);
            if (a.fh === OTRA && !plan.salioEn)
              return { ok: false, codigo: "dato", error: "Revisa la hora de salida." };
            const r = await saleDeLaUnidadAccion(
              p.estanciaId,
              { ...plan, cama },
              clave.current,
            ).catch(noSabemos);
            // Ya no tiene esa cama: la hoja se pone al día con la que tiene.
            if (!r.ok && r.codigo === "regla") router.refresh();
            if (r.ok)
              listo({
                titulo: "Fuera de la unidad",
                detalle: [
                  p.nombre,
                  queYDonde(r.valor),
                  `desde ${horaCorta(r.valor.salio_en, reloj.ahora(), reloj.zona)}`,
                  textoCamaAlSalir(cama, plan.guardaCama)?.replace(/^Su/, "su") ?? null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                icono: "salir",
                color: "gris",
                deshacer: {
                  hacer: async () =>
                    errorDe(
                      await deshacerFueraAccion(p.estanciaId, r.valor.id, "salida").catch(
                        noSabemos,
                      ),
                    ),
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
  pideCama = null,
  horaAhora = false,
}: {
  p: PacienteSalida;
  salioEn: string;
  /** "Estudio en HGZ 1" (para la ayuda). */
  queDonde: string;
  /** Su cama se liberó: pide cama (la de antes si sigue libre, las libres o en espera). */
  pideCama?: CamaDeRegreso | null;
  /** Vino del botón "Regresó" (hora = ahora): solo se pregunta la cama. */
  horaAhora?: boolean;
}) {
  const reloj = useReloj();
  const borrador = useBorradorSalida(p, "regreso", "Regresó");
  const clave = useRef(nuevaClave());
  const ahora = useMemo(() => reloj.ahora(), [reloj]);
  const inicial = useMemo<Respuestas>(
    () => (pideCama && horaAhora ? { rh: AHORA } : {}),
    [pideCama, horaAhora],
  );
  const pasos = useCallback(
    (a: Respuestas) =>
      pasosRegreso(a, ahora, salioEn, pideCama, reloj.zona).map((x, i) =>
        i === 0 ? { ...x, ayuda: `${queDonde} · ${x.ayuda ?? ""}`.trim() } : x,
      ),
    [ahora, salioEn, queDonde, pideCama, reloj.zona],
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
          inicial={inicial}
          unaPregunta
          alGuardar={async (a, o) => {
            const v = a.rh ?? o?.valor;
            let regresoEn: string | null = null;
            if (v !== AHORA) {
              regresoEn = horaElegida(a, "rh", reloj.ahora(), reloj.zona);
              if (!regresoEn)
                return { ok: false, codigo: "dato", error: "Revisa la hora de regreso." };
            }
            const destino = pideCama ? destinoDeRegreso(a, o) : null;
            if (pideCama && !destino)
              return { ok: false, codigo: "dato", error: "Elige a qué cama regresa." };
            const r = await regresoAUnidadAccion(
              p.estanciaId,
              regresoEn,
              clave.current,
              destino,
            ).catch(noSabemos);
            if (r.ok) {
              const camaNueva = r.valor.cama ?? null;
              listo({
                titulo: "Regresó a la unidad",
                detalle: [
                  p.nombre,
                  r.valor.cerrada_en
                    ? `fuera ${duracionCorta(r.valor.salio_en, r.valor.cerrada_en)}`
                    : null,
                  camaNueva
                    ? pideCama
                      ? `cama ${camaNueva}`
                      : `en su cama ${camaNueva}`
                    : pideCama
                      ? "espera cama"
                      : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                icono: "entrar",
                color: "azul",
                // Volvió sin cama o eligió la suya: "Otra cama" solo si regresó con cama.
                otra: camaNueva
                  ? { etiqueta: "Volvió a otra cama", href: `/censo/${p.estanciaId}/cama` }
                  : null,
                deshacer: {
                  hacer: async () =>
                    errorDe(
                      await deshacerFueraAccion(p.estanciaId, r.valor.id, "regreso").catch(
                        noSabemos,
                      ),
                    ),
                },
                textoDeshecho: pideCama
                  ? "Sigue fuera de la unidad, sin cama"
                  : "Sigue fuera de la unidad",
              });
            }
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}
