"use client";

/**
 * "Sale de la unidad" y "Regresó" (a otra hora) sobre EmbudoPasos, como los demás embudos de
 * salida. «Sale de la unidad» es embudo corto (entrevista del 2-dic, punto 7): la última
 * respuesta guarda, sin «Revisa y confirma» ni «Listo», y la barra «Sigue» ofrece «Deshacer» en su
 * plazo (10 min, 0191). Volver a otra cama es el cambio de cama de siempre: se ofrece en la barra
 * tras «Regresó». Al salir se contesta si su cama se guarda o se libera (0191); si se liberó,
 * "Regresó" pide cama.
 */
import { enOrden, los, TIPOS } from "@/app/(personal)/_piso/cierres-en-orden";
import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { EstadoResumen } from "@/componentes/ui";
import {
  camaDelChoque,
  duracionCorta,
  horaCorta,
  queYDonde,
  textoCamaVista,
  type LoVistoDeCama,
} from "@/lib/dominio/censo";
import {
  deshacerFueraAccion,
  registrarRegresoAccion,
  registrarSalidaDeUnidadAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { EmbudoPasos, type ResultadoGuardado } from "./EmbudoPasos";
import {
  ConHecho,
  Resuelto,
  choqueDe,
  conChoque,
  errorDe,
  useBorradorSalida,
  useCamaVista,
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
import { vistoTrasChoque } from "@/lib/dominio/guardado";
import { useReloj } from "@/componentes/RelojDelHospital";
import { noSabemos } from "@/lib/navegacion/acciones";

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
  const v = useCamaVista(p);
  const ahora = useMemo(() => reloj.ahora(), [reloj]);
  // Solo con cama propia se pregunta si se guarda (en espera o en cama ajena no hay qué guardar).
  const cama = p.camaAjena ? null : p.cama;
  // Si contestó por otra cama, el borrador no se retoma: se vuelve a preguntar por la que tiene.
  const borrador = useBorradorSalida(
    p,
    p.cama && !p.camaAjena ? `fuera-${p.cama}` : "fuera",
    "Sale de la unidad",
  );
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
          visto={v.enBorrador}
          alGuardar={async (a) => {
            const plan = planFuera(a, reloj.ahora(), reloj.zona);
            if (a.fh === OTRA && !plan.salioEn)
              return { ok: false, codigo: "dato", error: "Revisa la hora de salida." };
            const registrar = async (
              guardaCama: boolean | null,
              visto: LoVistoDeCama,
            ): Promise<ResultadoGuardado> => {
              const envio = { ...plan, guardaCama, visto };
              const r = await registrarSalidaDeUnidadAccion(
                p.estanciaId,
                envio,
                v.clave(envio),
              ).catch(noSabemos);
              if (!r.ok) {
                // Ya no tiene esa cama, ya salió, o ya tiene una: la hoja se pone al día con lo que hay.
                if (!choqueDe(r) && (r.codigo === "regla" || r.codigo === "dato")) v.alDia();
                return conChoque(r, (choque) => {
                  const hay = camaDelChoque(choque);
                  const comun = {
                    choque,
                    paciente: p.nombre,
                    tuyo: `${queYDonde({ ...plan, motivo_texto: plan.motivoTexto ?? null })} · liberar la ${visto.cama.cama}`,
                  };
                  if (!hay?.cama) return { ...comun, elegir: null };
                  const nuevo = vistoTrasChoque(visto, choque);
                  const luego = (...x: Parameters<typeof registrar>) => {
                    v.soltarClave(choque);
                    return registrar(...x);
                  };
                  return {
                    ...comun,
                    elegir: {
                      titulo: "Ya lo cambiaron de cama",
                      alAbrir: `Al abrir decía ${textoCamaVista(visto.cama)}`,
                      textoDejar: `Sale y se guarda la ${hay.cama}`,
                      dejar: () => luego(true, nuevo),
                      textoPoner: `Sale y se libera la ${hay.cama}`,
                      poner: () => luego(false, nuevo),
                    },
                  };
                });
              }
              const suya = r.valor.cama_liberada ?? r.valor.cama ?? null;
              listo({
                titulo: "Fuera de la unidad",
                detalle: [
                  p.nombre,
                  queYDonde(r.valor),
                  `desde ${horaCorta(r.valor.salio_en, reloj.ahora(), reloj.zona)}`,
                  textoCamaAlSalir(suya, !r.valor.cama_liberada)?.replace(/^Su/, "su") ?? null,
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
              return { ok: true };
            };
            return registrar(plan.guardaCama, v.visto);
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
  const v = useCamaVista(p);
  const router = useRouter();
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
          visto={v.enBorrador}
          alGuardar={async (a, o) => {
            const cuando = a.rh ?? o?.valor;
            let regresoEn: string | null = null;
            if (cuando !== AHORA) {
              regresoEn = horaElegida(a, "rh", reloj.ahora(), reloj.zona);
              if (!regresoEn)
                return { ok: false, codigo: "dato", error: "Revisa la hora de regreso." };
            }
            const destino = pideCama ? destinoDeRegreso(a, o) : null;
            if (pideCama && !destino)
              return { ok: false, codigo: "dato", error: "Elige a qué cama regresa." };
            const registrar = async (
              a: typeof destino,
              visto: LoVistoDeCama,
              /** Regresa a la que ya le dieron y se abre el cambio de cama. */
              luegoOtra = false,
            ): Promise<ResultadoGuardado> => {
              const destinoVisto = a && "cama" in a ? { cama: a.cama, visto } : a;
              const r = await enOrden(registrarRegresoAccion, { de: los(TIPOS.cama) })(
                p.estanciaId,
                regresoEn,
                v.clave({ regresoEn, destinoVisto }),
                destinoVisto,
              ).catch(noSabemos);
              if (!r.ok) {
                if (!choqueDe(r) && (r.codigo === "regla" || r.codigo === "dato")) v.alDia();
                return conChoque(r, (choque) => {
                  const hay = camaDelChoque(choque);
                  const comun = {
                    choque,
                    paciente: p.nombre,
                    tuyo: `Regresó${a && "cama" in a ? ` a la ${a.cama}` : ""}`,
                  };
                  if (!hay?.cama) return { ...comun, elegir: null };
                  const nuevo = vistoTrasChoque(visto, choque);
                  const luego = (...x: Parameters<typeof registrar>) => {
                    v.soltarClave(choque);
                    return registrar(...x);
                  };
                  return {
                    ...comun,
                    elegir: {
                      titulo: "Ya le dieron cama",
                      alAbrir: "Al abrir no tenía",
                      textoDejar: `Regresa a la ${hay.cama}`,
                      dejar: () => luego(null, nuevo),
                      textoPoner: "Regresa y cambiar de cama",
                      poner: () => luego(null, nuevo, true),
                    },
                  };
                });
              }
              if (luegoOtra) {
                router.replace(`/censo/${p.estanciaId}/cama`);
                return { ok: true };
              }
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
              return { ok: true };
            };
            return registrar(destino, v.visto);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}
