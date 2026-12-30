"use client";

import { useRef, type ReactNode } from "react";
import {
  clavesDeGuardado,
  congelar,
  vistoTrasChoque,
  type Choque,
  type Visto,
} from "@/lib/dominio/guardado";
import {
  aceptaVacio,
  escribirCampo,
  escribirPeriodo,
  escribirRotacion,
  mismosDias,
  textoRotacion,
  type CampoPersona,
  type CampoVisto,
  type DiasVistos,
  type GuardiaVista,
  type PeriodoVisto,
  type RotacionVista,
  type SuplenciasVistas,
} from "@/lib/dominio/guardado-personas";
import type { DatosAusenciaAgenda } from "@/lib/dominio/agenda";
import {
  aLasSiete,
  fechaCorta,
  listaDias,
  periodo,
  TIPOS_AUSENCIA,
  type ActividadSemanal,
  type TipoAusencia,
} from "@/lib/dominio/plantilla";
import {
  anularSuplencia,
  cambiarGuardia,
  cambiarPeriodo,
  cambiarRotacion,
  darDeBajaOReactivar,
  deshacerReactivacion,
  guardarDatoDePersona,
  guardarDias,
  nombrarSuplente,
  reactivarRotacion,
  type Resultado,
} from "../acciones";
import { quitarAusencia, regresarAusencia } from "../../administrativo/acciones";
import type { AusenciaFicha, GuardiaCatalogo, PersonaFicha } from "../datos";
import type { useCambios } from "./useCambios";
import { loPusisteALas, useTarjetaDeChoque, type TarjetaDeChoque } from "./useTarjetaDeChoque";

const YA_CAMBIO: Record<CampoPersona, string> = {
  nombre_completo: "El nombre ya cambió",
  matricula: "La matrícula ya cambió",
  grado: "El grado ya cambió",
  turno: "El turno ya cambió",
  telegram_usuario: "El usuario de Telegram ya cambió",
};

/** Lo que hace falta de alguien para cambiarle un dato. */
export type PersonaConDatos = Pick<
  PersonaFicha,
  "id" | "tipo" | "nombre" | "matricula" | "grado" | "turno" | "telegram"
>;

const valorDe = (p: PersonaConDatos, campo: CampoPersona): string | null =>
  ({
    nombre_completo: p.nombre,
    matricula: p.matricula,
    grado: p.grado,
    turno: p.turno,
    telegram_usuario: p.telegram,
  })[campo];

/**
 * Datos de la ficha, baja, rotación, guardia, días y suplencias de una persona con la regla común de
 * los guardados («esto es lo que vi»). Cada función se llama AL ABRIR la pregunta: congela lo que se
 * veía y devuelve cómo guardar. Si otra persona cambió antes el mismo dato, sale la tarjeta con lo que
 * hay ahora y lo que se quería poner; la pregunta sigue detrás con lo escrito y solo se cierra al
 * guardar o con «Dejar…». «Deshacer» usa la misma regla: lo visto es lo que la persona dejó.
 */
export function useGuardadosDePersona({
  cambios: { guardar: guardarCambio, limpiar },
  guardias,
  hoy,
  cerrarPregunta,
}: {
  cambios: Pick<ReturnType<typeof useCambios>, "guardar" | "limpiar">;
  guardias: readonly GuardiaCatalogo[];
  hoy: string;
  cerrarPregunta: () => void;
}): {
  /** `titulo`: cómo se llama el dato en esa pantalla. */
  dato: (p: PersonaConDatos, campo: CampoPersona, titulo: string) => (valor: string | null) => void;
  /** Dar de baja o reactivar. No choca: o sigue como se vio, o ya está como se quiere. */
  cambiarA: (p: PersonaFicha, activo: boolean, alTerminar?: () => void) => void;
  rotacion: (p: PersonaFicha) => (rotante: boolean, fin: string | null) => void;
  /** El periodo completo: primer y último día, o de planta (sin fechas). */
  periodoDeRotacion: (p: PersonaFicha) => (nuevo: PeriodoVisto["rotacion"]) => void;
  /** «Reactivar»: otro periodo para quien ya terminó. `mensaje`: qué se dice al quedar. */
  reactivar: (
    p: PersonaFicha,
  ) => (alta: { inicio: string; fin: string; guardia: string | null }, mensaje: string) => void;
  guardia: (p: PersonaFicha) => (guardiaId: string) => void;
  dias: (p: PersonaFicha, actividad: ActividadSemanal) => (dias: number[]) => void;
  suplencia: (p: PersonaFicha) => (desde: string, hasta: string) => void;
  quitarAusencia: (p: PersonaFicha, a: AusenciaFicha) => void;
  tarjeta: ReactNode;
} {
  const { abrir, tarjeta } = useTarjetaDeChoque(limpiar);
  const anio = Number(hoy.slice(0, 4));
  // La guardia que esta pantalla acaba de guardar, mientras la ficha recargada no llega: quien toca otra
  // letra enseguida compara con la suya, no con la de antes (chocaría consigo mismo).
  const puesta = useRef(new Map<string, { antes: Set<string | null>; id: string }>());

  /** La acción, y la tarjeta si la base contesta que otra persona lo cambió antes. */
  const vigilar =
    <T,>(accion: () => Promise<Resultado<T>>, alChocar: (choque: Choque) => TarjetaDeChoque) =>
    async (): Promise<Resultado<T>> => {
      const r = await accion();
      if (!r.ok && r.choque) {
        const t = alChocar(r.choque);
        abrir(r.choque, t.modo === "elegir" ? { ...t, alDejar: cerrarPregunta } : t);
      }
      return r;
    };
  /** Si la base contesta que otra persona ya lo cambió, sin un dato que enseñar, volver a guardar es otro guardado. */
  const soltando =
    <T,>(soltar: () => void, accion: () => Promise<Resultado<T>>) =>
    async (): Promise<Resultado<T>> => {
      const r = await accion();
      if (!r.ok && r.viejo) soltar();
      return r;
    };
  const alTerminar = (ok: boolean) => {
    if (ok) cerrarPregunta();
  };

  function dato(p: PersonaConDatos, campo: CampoPersona, titulo: string) {
    const { clave, soltar } = clavesDeGuardado();
    const alAbrir = `Al abrir decía «${escribirCampo(campo, valorDe(p, campo))}»`;
    const escribir = (_: string, valor: unknown) => escribirCampo(campo, valor);
    const intentar = (valor: string | null, visto: Visto<CampoVisto>) => {
      const tuyo = escribirCampo(campo, valor);
      guardarCambio(
        vigilar(
          () => guardarDatoDePersona(p.id, campo, valor, { visto, clave: clave([valor, visto]) }),
          (choque) => ({
            modo: "elegir",
            titulo: YA_CAMBIO[campo],
            descripcion: p.nombre,
            escribir,
            tuyo,
            alAbrir,
            textoDejar: "Dejar lo de ahora",
            textoPoner: "Poner lo mío",
            alPoner: () => {
              soltar(choque);
              intentar(valor, vistoTrasChoque(visto, choque));
            },
          }),
        ),
        (r) => {
          const claveDeshacer = crypto.randomUUID();
          const puesto = loPusisteALas();
          const antes = visto[campo] ?? null;
          return {
            mensaje: r.aBase
              ? `${p.nombre} quedó como médico de base.`
              : `${titulo} de ${p.nombre} guardado.`,
            // Si ya decía eso, no hay nada suyo que deshacer; y a vacío solo regresa lo que puede quedar vacío.
            deshacer:
              r.igual || (antes === null && !aceptaVacio(campo, p.tipo))
                ? undefined
                : vigilar(
                    () =>
                      guardarDatoDePersona(p.id, campo, antes, {
                        visto: congelar<CampoVisto>({ [campo]: r.valor }),
                        clave: claveDeshacer,
                      }),
                    () => ({
                      modo: "deshacer",
                      descripcion: `${titulo} · ${p.nombre}`,
                      escribir,
                      tuyo,
                      cuandoTuyo: puesto,
                    }),
                  ),
          };
        },
        alTerminar,
      );
    };
    const visto = congelar<CampoVisto>({ [campo]: valorDe(p, campo) });
    return (valor: string | null) => intentar(valor, visto);
  }

  function cambiarA(p: PersonaFicha, activo: boolean, terminar?: () => void) {
    const clave = crypto.randomUUID();
    guardarCambio(
      () => darDeBajaOReactivar(p.id, activo, clave),
      (r) => {
        const claveDeshacer = crypto.randomUUID();
        return {
          mensaje: activo ? `${p.nombre} vuelve a la plantilla.` : `${p.nombre} quedó inactivo.`,
          // Si ya estaba así, no hay nada suyo que deshacer.
          deshacer: r.igual
            ? undefined
            : () => darDeBajaOReactivar(p.id, !activo, claveDeshacer, r.lugarPrevio, r.cambio),
        };
      },
      terminar,
    );
  }

  function rotacion(p: PersonaFicha) {
    const { clave, soltar } = clavesDeGuardado();
    const alAbrir = `Al abrir decía «${textoRotacion({ rotante: p.rotante, fin: p.finRotacion }, anio)}»`;
    const escribir = (_: string, valor: unknown) => escribirRotacion(valor, anio);
    const intentar = (rotante: boolean, fin: string | null, visto: Visto<RotacionVista>) => {
      const mia = { rotante: rotante || fin !== null, fin };
      const tuyo = textoRotacion(mia, anio);
      guardarCambio(
        vigilar(
          () => cambiarRotacion(p.id, rotante, fin, { visto, clave: clave([mia, visto]) }),
          (choque) => ({
            modo: "elegir",
            titulo: "La rotación ya cambió",
            descripcion: p.nombre,
            escribir,
            tuyo,
            alAbrir,
            textoDejar: "Dejar lo de ahora",
            textoPoner: "Poner lo mío",
            alPoner: () => {
              soltar(choque);
              intentar(rotante, fin, vistoTrasChoque(visto, choque));
            },
          }),
        ),
        (antes) => {
          const claveDeshacer = crypto.randomUUID();
          const puesto = loPusisteALas();
          return {
            mensaje: !mia.rotante
              ? `${p.nombre} es de planta.`
              : fin
                ? `${p.nombre} rota hasta el ${fechaCorta(fin, anio)}: ese día termina su acceso.`
                : `${p.nombre} es rotante, sin fecha de fin.`,
            // Si ya estaba así, no hay nada suyo que deshacer.
            deshacer: antes.igual
              ? undefined
              : vigilar(
                  () =>
                    cambiarRotacion(p.id, antes.rotante, antes.fin, {
                      visto: congelar({ rotacion: mia }),
                      clave: claveDeshacer,
                    }),
                  () => ({
                    modo: "deshacer",
                    descripcion: `Rotación · ${p.nombre}`,
                    escribir,
                    tuyo,
                    cuandoTuyo: puesto,
                  }),
                ),
          };
        },
        alTerminar,
      );
    };
    const visto = congelar<RotacionVista>({
      rotacion: { rotante: p.rotante, fin: p.finRotacion },
    });
    return (rotante: boolean, fin: string | null) => intentar(rotante, fin, visto);
  }

  function periodoDeRotacion(p: PersonaFicha) {
    const { clave, soltar } = clavesDeGuardado();
    const alAbrirla = { rotante: p.rotante, inicio: p.inicioRotacion, fin: p.finRotacion };
    const escribir = (_: string, valor: unknown) => escribirPeriodo(valor, anio);
    const intentar = (
      nuevo: PeriodoVisto["rotacion"],
      visto: Visto<Pick<PeriodoVisto, "rotacion">>,
    ) => {
      const tuyo = escribirPeriodo(nuevo, anio);
      guardarCambio(
        vigilar(
          () => cambiarPeriodo(p.id, nuevo, { visto, clave: clave([nuevo, visto]) }),
          (choque) => ({
            modo: "elegir",
            titulo: "La rotación ya cambió",
            descripcion: p.nombre,
            escribir,
            tuyo,
            alAbrir: `Al abrir decía «${escribirPeriodo(alAbrirla, anio)}»`,
            textoDejar: "Dejar lo de ahora",
            textoPoner: "Poner lo mío",
            alPoner: () => {
              soltar(choque);
              intentar(nuevo, vistoTrasChoque(visto, choque));
            },
          }),
        ),
        ({ igual, ...antes }) => {
          const claveDeshacer = crypto.randomUUID();
          const puesto = loPusisteALas();
          return {
            mensaje: !nuevo.rotante
              ? `${p.nombre} es de planta.`
              : !nuevo.fin
                ? `${p.nombre} es rotante, sin fecha de fin.`
                : `${p.nombre} rota ${
                    nuevo.inicio
                      ? periodo(nuevo.inicio, nuevo.fin, anio)
                      : `hasta el ${fechaCorta(nuevo.fin, anio)}`
                  }. Al terminar se da de baja solo.`,
            // Si ya estaba así, no hay nada suyo que deshacer.
            deshacer: igual
              ? undefined
              : vigilar(
                  () =>
                    cambiarPeriodo(p.id, antes, {
                      visto: congelar({ rotacion: nuevo }),
                      clave: claveDeshacer,
                    }),
                  () => ({
                    modo: "deshacer",
                    descripcion: `Rotación · ${p.nombre}`,
                    escribir,
                    tuyo,
                    cuandoTuyo: puesto,
                  }),
                ),
          };
        },
        alTerminar,
      );
    };
    const visto = congelar<Pick<PeriodoVisto, "rotacion">>({ rotacion: alAbrirla });
    return (nuevo: PeriodoVisto["rotacion"]) => intentar(nuevo, visto);
  }

  const nombreDe = (id: unknown) => guardias.find((g) => g.id === id)?.nombre;
  const escribirGuardia = (id: unknown) => {
    if (!id) return "Sin guardia";
    const nombre = nombreDe(id);
    return nombre ? `Guardia ${nombre}` : "Otra guardia";
  };

  /**
   * Si otra persona ya lo reactivó, se cierra la hoja y se avisa con el texto común: la ficha ya enseña
   * su periodo. «Deshacer» sí enseña la tarjeta si después le cambiaron el periodo o la guardia.
   */
  function reactivar(p: PersonaFicha) {
    const { clave, soltar } = clavesDeGuardado();
    const visto = congelar<PeriodoVisto>({
      rotacion: { rotante: p.rotante, inicio: p.inicioRotacion, fin: p.finRotacion },
      guardia: null,
    });
    return (alta: { inicio: string; fin: string; guardia: string | null }, mensaje: string) =>
      guardarCambio(
        soltando(soltar, async () => {
          const r = await reactivarRotacion(p.id, alta, { visto, clave: clave(alta) });
          if (!r.ok && r.choque) cerrarPregunta();
          return r;
        }),
        (r) => {
          const claveDeshacer = crypto.randomUUID();
          const puesto = loPusisteALas();
          const { anterior } = r;
          const dejo: PeriodoVisto = {
            rotacion: { rotante: true, inicio: alta.inicio, fin: alta.fin },
            guardia: alta.guardia,
          };
          const escribir = (dato: string, valor: unknown) =>
            dato === "guardia" ? escribirGuardia(valor) : escribirPeriodo(valor, anio);
          return {
            mensaje,
            // Si ya estaba así, no hay nada suyo que deshacer.
            deshacer: anterior
              ? vigilar(
                  () =>
                    deshacerReactivacion(anterior, { visto: congelar(dejo), clave: claveDeshacer }),
                  () => ({
                    modo: "deshacer",
                    descripcion: `Rotación · ${p.nombre}`,
                    escribir,
                    tuyo: `${escribirPeriodo(dejo.rotacion, anio)} · ${escribirGuardia(alta.guardia)}`,
                    cuandoTuyo: puesto,
                  }),
                )
              : undefined,
          };
        },
        alTerminar,
      );
  }

  /** Vale desde las 07:00 siguientes: se compara con la que ya tendría entonces. */
  function guardia(p: PersonaFicha) {
    const { clave, soltar } = clavesDeGuardado();
    const enPantalla = (p.proximaGuardia ?? p.guardia)?.id ?? null;
    const mia = puesta.current.get(p.id);
    // Ya llegó: lo que cambie después es de otra persona.
    if (mia?.id === enPantalla) puesta.current.delete(p.id);
    const anterior = mia?.antes.has(enPantalla) ? mia.id : enPantalla;
    const escribir = (_: string, id: unknown) => escribirGuardia(id);
    const intentar = (id: string, visto: Visto<GuardiaVista>) => {
      const tuyo = escribir("", id);
      guardarCambio(
        vigilar(
          () => cambiarGuardia(p.id, id, { visto, clave: clave([id, visto]) }),
          (choque) => {
            puesta.current.delete(p.id);
            const ahora = choque.tipo === "egresado" ? null : nombreDe(choque.datos[0]?.ahora);
            return {
              modo: "elegir",
              titulo: "La guardia ya cambió",
              descripcion: p.nombre,
              escribir,
              tuyo,
              alAbrir: `Al abrir decía «${escribir("", anterior)}»`,
              textoDejar: ahora ? `Dejar guardia ${ahora}` : "Dejar lo de ahora",
              textoPoner: `Poner guardia ${nombreDe(id) ?? ""}`.trim(),
              alPoner: () => {
                soltar(choque);
                intentar(id, vistoTrasChoque(visto, choque));
              },
            };
          },
        ),
        (r) => {
          const antesDeEsta = new Set([
            ...(puesta.current.get(p.id)?.antes ?? []),
            enPantalla,
            visto.guardia ?? null,
          ]);
          antesDeEsta.delete(id);
          puesta.current.set(p.id, { antes: antesDeEsta, id });
          const claveDeshacer = crypto.randomUUID();
          const puesto = loPusisteALas();
          // La que había al guardar este intento: tras un choque es la que puso la otra persona.
          const antes = visto.guardia ?? null;
          // Sin guardia solo regresa quien hoy no tiene ninguna.
          const regresa = antes
            ? antes === p.guardia?.id || guardias.some((g) => g.id === antes && g.activa)
            : !p.guardia;
          const nombre = nombreDe(id) ?? "";
          return {
            mensaje: r.vuelve
              ? `${p.nombre} se queda en la ${nombre}.`
              : `${p.nombre} ${p.guardia ? "pasa" : "entra"} a la ${nombre} ${aLasSiete(r.desde, hoy)}.`,
            // Si ya estaba así, no hay nada suyo que deshacer.
            deshacer:
              regresa && !r.igual
                ? vigilar(
                    () => {
                      puesta.current.delete(p.id);
                      const lo = { visto: congelar({ guardia: id }), clave: claveDeshacer };
                      return cambiarGuardia(p.id, antes, lo, r.desde);
                    },
                    () => ({
                      modo: "deshacer",
                      descripcion: `Guardia · ${p.nombre}`,
                      escribir,
                      tuyo,
                      cuandoTuyo: puesto,
                    }),
                  )
                : undefined,
          };
        },
        alTerminar,
      );
    };
    const visto = congelar<GuardiaVista>({ guardia: anterior });
    return (id: string) => intentar(id, visto);
  }

  /** Una lista: se suma lo de los dos, así que no choca; el mensaje dice los que quedaron. */
  function dias(p: PersonaFicha, actividad: ActividadSemanal) {
    const { clave, soltar } = clavesDeGuardado();
    const visto = congelar<DiasVistos>({ dias: p.dias[actividad] });
    return (nuevos: number[]) =>
      guardarCambio(
        soltando(soltar, () =>
          guardarDias(p.id, actividad, nuevos, { visto, clave: clave(nuevos) }),
        ),
        (r) => {
          const claveDeshacer = crypto.randomUUID();
          return {
            mensaje: `Días de ${actividad === "quirofano" ? "quirófano" : "consulta"}: ${listaDias(r.quedaron)}.`,
            // Si ya estaban así, no hay nada suyo que deshacer.
            deshacer: mismosDias(r.anteriores, r.quedaron)
              ? undefined
              : () =>
                  guardarDias(p.id, actividad, r.anteriores, {
                    visto: congelar({ dias: r.quedaron }),
                    clave: claveDeshacer,
                  }),
          };
        },
        alTerminar,
      );
  }

  /**
   * Si otra persona la nombró antes para parte de esos días, se cierra la pregunta y se avisa con el
   * texto común: la ficha ya enseña la suplencia que hay.
   */
  function suplencia(p: PersonaFicha) {
    const { clave, soltar } = clavesDeGuardado();
    const visto = congelar<SuplenciasVistas>({ suplencias: p.suplencias.map((x) => x.id) });
    return (desde: string, hasta: string) =>
      guardarCambio(
        soltando(soltar, async () => {
          const r = await nombrarSuplente(p.id, desde, hasta, {
            visto,
            clave: clave([desde, hasta]),
          });
          if (!r.ok && r.choque) cerrarPregunta();
          return r;
        }),
        (r) => ({
          mensaje: `${p.nombre} es jefe suplente: ${periodo(desde, hasta, anio)}.`,
          // Si ya lo era, no hay nada suyo que deshacer.
          deshacer: r.igual ? undefined : () => anularSuplencia(r.id),
        }),
        alTerminar,
      );
  }

  /** Se quita en un toque: lo visto es lo que enseña la ficha. «Deshacer» la regresa con sus suplentes. */
  function quitar(p: PersonaFicha, a: AusenciaFicha) {
    const { clave, soltar } = clavesDeGuardado();
    const escribir = (campo: string, valor: unknown) => {
      if (campo === "tipo") return TIPOS_AUSENCIA[valor as TipoAusencia] ?? "Otro tipo";
      if (campo === "suplente") return valor ? "Con otro suplente" : "Sin suplente";
      if (campo === "cubre") return `Cubre ${(valor as string[]).length} de sus guardias`;
      return `${campo === "desde" ? "Desde el" : "Hasta el"} ${fechaCorta(String(valor), anio)}`;
    };
    const intentar = (visto: Visto<DatosAusenciaAgenda>) =>
      guardarCambio(
        vigilar(
          () => quitarAusencia(a.id, { visto, clave: clave(visto) }),
          (choque) => ({
            modo: "elegir",
            titulo: "La ausencia ya cambió",
            descripcion: p.nombre,
            escribir,
            tuyo: "Quitarla",
            alAbrir: `Al abrir decía «${TIPOS_AUSENCIA[a.tipo]}, ${periodo(a.desde, a.hasta, anio)}»`,
            textoDejar: "Dejarla como está",
            textoPoner: "Quitarla",
            alPoner: () => {
              soltar(choque);
              intentar(vistoTrasChoque(visto, choque));
            },
          }),
        ),
        (r) => {
          const claveDeshacer = crypto.randomUUID();
          return {
            mensaje: `Se quitó la ausencia de ${p.nombre} (${periodo(a.desde, a.hasta, anio)}).`,
            // Si ya la había quitado otra persona, no hay nada suyo que deshacer.
            deshacer: r.datos ? () => regresarAusencia(r, claveDeshacer) : undefined,
          };
        },
      );
    const { tipo, desde, hasta, suplente, cubre } = a;
    intentar(congelar<DatosAusenciaAgenda>({ tipo, desde, hasta, suplente, cubre }));
  }

  return {
    dato,
    cambiarA,
    rotacion,
    periodoDeRotacion,
    reactivar,
    guardia,
    dias,
    suplencia,
    quitarAusencia: quitar,
    tarjeta,
  };
}
