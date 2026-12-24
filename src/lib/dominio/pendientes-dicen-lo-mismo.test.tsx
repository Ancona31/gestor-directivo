/**
 * Guarda (Ángel, 24 dic: la lista y la tarjeta, «que digan lo mismo»). Recorre TODOS los tipos de
 * pendiente (los de la base, src/tipos/bd.ts) y todas las fases de una valoración, y compara lo que
 * dice la tarjeta del paciente con la lista de pendientes, su PDF y «Imprimir solicitudes», cada uno
 * por su camino real (el censo armado; el jsonb de la lista más los hilos; la plantilla).
 *
 * Un tipo o una fase nuevos sin su renglón en las tablas de abajo no compilan y rompen la prueba.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { armarCenso } from "@/lib/datos/censo/lectura";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { hilosDelCenso, leerPendientesDeHoy } from "@/lib/datos/pendientes-de-hoy";
import { PlantillaPendientesDeHoy } from "@/lib/pdf/plantillas/pendientes-de-hoy";
import { Constants } from "@/tipos/bd";
import {
  FASES_HILO,
  hilosDeValoracion,
  pasoDe,
  solicitudesPorPendiente,
  type CensoCrudo,
  type FaseHilo,
  type FilaCenso,
  type TipoPendiente,
} from "./censo";
import { AHORA, filaPrueba, horasAntes } from "./censo/fixtura.test-util";
import { accionDeRenglon } from "./pase/pase";
import { pendienteParaModo } from "./pendientera/desde-censo";
import { armarPendientesDeHoy, textoPedido, tiempoDelPedido } from "./pendientes-de-hoy";

// ── Las tablas que hay que ampliar con cada tipo o fase nuevos ────────────────────
/** «dos»: se pide y se recaba. «recabar»: ya nació pedido. «uno»: un solo paso. */
const PASOS: Record<TipoPendiente, "dos" | "recabar" | "uno"> = {
  labs_prequirurgicos: "dos",
  labs_tomados: "recabar",
  ecg: "dos",
  rx_lesion: "dos",
  rx_torax: "dos",
  rx_control: "dos",
  vpo: "dos",
  vpa: "dos",
  tomar_tsh: "dos",
  hb_posquirurgica: "dos",
  actualizar_labs: "dos",
  lab_especial: "dos",
  estudio_gabinete: "dos",
  interconsulta: "dos",
  otra_unidad: "dos",
  transfundir: "dos",
  donadores: "dos",
  hoja_quirurgica: "dos",
  consentimiento: "dos",
  material_osteosintesis: "dos",
  curacion: "uno",
  otro: "uno",
  envio_tercer_nivel: "uno",
  a_cargo_otro_servicio: "uno",
  preguntar_cronicas: "uno",
  preguntar_alergias: "uno",
  preguntar_anticoagulante: "uno",
  solicitar_ambulancia: "uno",
  codigo_cie10: "uno",
  complemento_diagnostico: "uno",
  preguntar_cirugia: "uno",
  anotar_cama: "uno",
  programar_cirugia: "uno",
  en_condiciones: "uno",
};

/** Lo que dice la VPO en cada fase y qué toca hacer (null: esperar, no se imprime). */
const FASES: Record<FaseHilo, { texto: string; paso: "pedir" | "recabar" | null; debajo: RegExp }> =
  {
    pedir: {
      texto: "Pedir valoración preoperatoria a Medicina interna",
      paso: "pedir",
      debajo: /^Falta la solicitud$/,
    },
    revisar: {
      texto: "Revisar si ya revaloró Medicina interna (VPO)",
      paso: "recabar",
      debajo: /^Solicitud impresa · folio 000007 · R2 Tun · .+ · falta recabar$/,
    },
    espera: {
      texto: "VPO en espera de: Electrolitos, Interconsulta a Neumología",
      paso: null,
      debajo: /^No apto: Potasio bajo · Medicina interna · En espera de: Electrolitos · desde /,
    },
    revalorar: {
      texto: "Solicitar revaloración a Medicina interna (VPO)",
      paso: "pedir",
      debajo: /^Con todo lo pedido · a la espera de revaloración · falta la solicitud$/,
    },
    jefatura: {
      texto: "VPO: no es candidato a cirugía · decisión de jefatura",
      paso: null,
      debajo: /^Potasio bajo · /,
    },
    no_se_pudo: {
      texto: "VPO: no se pudo ecocardiograma",
      paso: null,
      debajo: /^No hay en la unidad · /,
    },
  };

// ── La misma base para las dos lecturas ───────────────────────────────────────────
interface Caso {
  id: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  datos: Record<string, unknown>;
  /** null: sin pedir. «contestada»: se pidió y el valorador ya respondió. */
  solicitud: "vigente" | "contestada" | null;
  nodo?: Record<string, unknown>;
}

const SOLICITUD = {
  modo: "impresa",
  folio: 7,
  desde: horasAntes(3),
  por: { id: "r1", nombre: "Luis Felipe Tun Cauich", tipo: "residente", grado: "R2" },
};

async function leer(casos: Caso[]) {
  const crudo = {
    fecha_bitacora: "2026-11-29",
    desde: horasAntes(5),
    hasta: horasAntes(-19),
    generado_en: AHORA.toISOString(),
    servicio: { id: "s", nombre: "Ortopedia de prueba" },
    config: {},
    contadores_base: { ingresos: 0, egresos: 0, cirugias_realizadas: 0 },
    pacientes: [
      filaPrueba({
        pendientes: casos.map((c) => ({
          id: c.id,
          tipo: c.tipo,
          descripcion: c.descripcion,
          origen: "manual",
          datos: c.datos,
          creado_en: horasAntes(6),
          anterior_id: null,
        })) as FilaCenso["pendientes"],
      }),
    ],
    egresos_del_dia: [],
    cirugias_dia_previo: [],
  } as unknown as CensoCrudo;
  const hilos = { nodos: casos.flatMap((c) => (c.nodo ? [c.nodo] : [])) };
  const censo = armarCenso(
    crudo,
    AHORA,
    new Map(),
    new Map(),
    // Como app.solicitudes_de_pendientes (0464): solo la que espera respuesta.
    solicitudesPorPendiente(
      casos.flatMap((c) =>
        c.solicitud === "vigente" ? [{ ...SOLICITUD, pendiente_id: c.id }] : [],
      ),
    ),
    hilosDeValoracion(hilos),
  );
  // Como app.pendientes_del_servicio (1302).
  const lista = {
    fecha: "2026-11-29",
    generado_en: AHORA.toISOString(),
    zona: "America/Mexico_City",
    yo: null,
    servicio: { id: "s", nombre: "Ortopedia de prueba" },
    pacientes: [{ estancia_id: "e-1", nombre: "Paciente Prueba 01", cama: "101" }],
    pedidos: casos.map((c) => ({
      pedido_id: c.id,
      id: c.id,
      estancia_id: "e-1",
      tipo: c.tipo,
      descripcion: c.descripcion,
      datos: c.datos,
      pedido_en: horasAntes(6),
      estado: "abierto",
      origen: "manual",
      solicitud: c.solicitud ? SOLICITUD : null,
      solicitud_contestada: c.solicitud === "contestada",
    })),
  };
  const cliente = (falla = false) =>
    ({
      schema: () => ({
        rpc: async (nombre: string) =>
          nombre === "pendientes_del_servicio"
            ? { data: lista, error: null }
            : falla
              ? { data: null, error: { code: "57014", message: "tardó demasiado" } }
              : { data: hilos, error: null },
      }),
    }) as unknown as ClienteSupabase;
  // La pantalla usa los hilos del censo; el papel los lee. Las dos dan lo mismo.
  const pantalla = await leerPendientesDeHoy(
    cliente(true),
    Promise.resolve(hilosDelCenso(censo.pacientes)),
  );
  const papel = await leerPendientesDeHoy(cliente());
  expect(papel).toEqual(pantalla);
  const pdf = renderToStaticMarkup(
    <PlantillaPendientesDeHoy
      datos={{
        lista: armarPendientesDeHoy(papel),
        unidad: "Unidad de prueba",
        servicio: "Ortopedia de prueba",
        dia: "Domingo 29 nov",
        alcance: "Todo el servicio",
        generadoEn: AHORA,
        leyenda: null,
      }}
    />,
  );
  return { censo, papel, pdf, cliente };
}

const escapar = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Cada pendiente dice lo mismo en la tarjeta, en la lista y en el papel, y toca lo mismo. */
async function dicenLoMismo(casos: Caso[]) {
  const l = await leer(casos);
  const p = l.censo.pacientes[0];
  const abiertos = l.papel.pedidos.filter((x) => x.estado === "abierto");
  expect(abiertos.map((x) => x.id)).toEqual(p.pendientes.map((x) => x.id));
  for (const [i, x] of p.pendientes.entries()) {
    const q = abiertos[i];
    const tarjeta = p.pendientesTexto[i];
    const paso = pasoDe(x);
    const debajo = tiempoDelPedido(q, l.papel.zona, l.papel.generadoEn);
    expect(textoPedido(q), x.id).toBe(tarjeta);
    expect(pasoDe(q), x.id).toBe(paso);
    expect(debajo?.paso === "espera" ? null : (debajo?.paso ?? null), x.id).toBe(paso);
    expect(l.pdf, x.id).toContain(`>${escapar(tarjeta)}</TEXT>`);
    if (debajo) expect(l.pdf, x.id).toContain(`>${escapar(debajo.texto)}</TEXT>`);
    // «Uno por uno» recibe el mismo paso.
    expect(pendienteParaModo(x).tiempo, x.id).toBe(paso);
    // El botón del residente: «Imprimir» si y solo si toca pedir (el material se elige).
    const boton = accionDeRenglon(x, "residente", p.estancia_id).etiqueta;
    expect(boton === "Imprimir" || boton === "Elegir", x.id).toBe(paso === "pedir");
  }
  return l;
}

const TIPOS = Constants.public.Enums.tipo_pendiente;

/** Lo que cada tipo puede llevar en `datos`, además de «escrito». */
const DATOS: Partial<Record<TipoPendiente, Record<string, unknown>>> = {
  donadores: { paquetes: 3, tipo_sangre: "O+" },
  interconsulta: { servicio: "Hematología", ambito: "fuera", formato: "referencia" },
  estudio_gabinete: { servicio: "Electrodiagnóstico", formato: "servicios" },
  material_osteosintesis: { confirma_llegada: true },
  lab_especial: {
    estudios: ["hb", "glucosa"],
    raro: "Ferritina",
    capturados: { hb: { valor: 8 } },
  },
};

describe("la tarjeta, la lista y su PDF dicen lo mismo", () => {
  it("las tablas de esta guarda cubren todos los tipos y todas las fases", () => {
    expect(Object.keys(PASOS).sort()).toEqual([...TIPOS].sort());
    expect(Object.keys(FASES).sort()).toEqual([...FASES_HILO].sort());
  });

  it.each(TIPOS)(
    "%s: con y sin texto, escrito a mano, con sus datos, sin pedir y pedido",
    async (tipo) => {
      const casos: Caso[] = [];
      for (const solicitud of [null, "vigente"] as const)
        for (const [n, descripcion, datos] of [
          ["solo", null, {}],
          ["texto", "Texto de prueba <1> & más", {}],
          ["escrito", "Curación de herida cada 24 h", { escrito: true }],
          ["datos", "Con sus datos", DATOS[tipo] ?? {}],
          ["ambos", "Escrito con sus datos", { escrito: true, ...DATOS[tipo] }],
        ] as const)
          casos.push({ id: `${tipo}-${n}-${solicitud}`, tipo, descripcion, datos, solicitud });
      const { censo } = await dicenLoMismo(casos);
      const pasos = censo.pacientes[0].pendientes.map(pasoDe);
      const mitad = casos.length / 2;
      const [sin, con] = {
        dos: ["pedir", "recabar"],
        recabar: ["recabar", "recabar"],
        uno: [null, null],
      }[PASOS[tipo]];
      expect(pasos).toEqual([...Array(mitad).fill(sin), ...Array(mitad).fill(con)]);
    },
  );

  // La valoración viva: la madre (VPO y VPA) y la interconsulta que cuelga de ella, en cada fase.
  const vuelta = {
    vuelta_id: "v1",
    quien: "Medicina interna",
    respuesta: "no_apto",
    motivo: "Potasio bajo",
    siguiente: "revalora",
    en: horasAntes(2),
    por_id: "r1",
  };
  const nodo = (tipo: "vpo" | "vpa" | "interconsulta", fase: FaseHilo) => {
    const madre = tipo !== "interconsulta";
    const contesto = fase !== "pedir";
    return {
      pendiente_id: `${tipo}-${fase}`,
      estancia_id: "e-1",
      tipo,
      madre,
      madre_id: madre ? `${tipo}-${fase}` : "m",
      madre_tipo: madre ? tipo : "vpo",
      nivel: madre ? 0 : 1,
      fase,
      quien: madre ? "Medicina interna" : "Neumología",
      pedido_por: madre ? null : "Medicina interna",
      pelota: { pelota: "estudio", quien: "Electrolitos", desde: horasAntes(2) },
      ultima: contesto ? vuelta : null,
      vueltas: madre && contesto ? [vuelta] : [],
      espera:
        fase === "espera"
          ? [
              { pendiente_id: "h1", tipo: "lab_especial", descripcion: "Electrolitos", nivel: 1 },
              { pendiente_id: "h2", tipo: "interconsulta", descripcion: "Neumología", nivel: 1 },
            ]
          : [],
      decision:
        fase === "no_se_pudo"
          ? {
              decision_id: "d1",
              sobre: "no_se_pudo",
              en: horasAntes(1),
              hijo: {
                pendiente_id: "h3",
                tipo: "estudio_gabinete",
                descripcion: "Ecocardiograma",
                nota: "No hay en la unidad",
              },
            }
          : null,
    };
  };

  it.each(FASES_HILO)(
    "valoración en «%s»: el mismo texto, el mismo paso y lo de abajo",
    async (fase) => {
      const casos = (["vpo", "vpa", "interconsulta"] as const).map((tipo): Caso => ({
        id: `${tipo}-${fase}`,
        tipo,
        descripcion: tipo === "interconsulta" ? "Neumología" : null,
        datos: {},
        solicitud: fase === "pedir" ? null : fase === "revisar" ? "vigente" : "contestada",
        nodo: nodo(tipo, fase),
      }));
      const { papel, pdf } = await dicenLoMismo(casos);
      const vpo = papel.pedidos[0];
      const espera = FASES[fase];
      expect(textoPedido(vpo)).toBe(espera.texto);
      expect(pasoDe(vpo)).toBe(espera.paso);
      expect(tiempoDelPedido(vpo, papel.zona, papel.generadoEn)?.texto).toMatch(espera.debajo);
      // Contestada y en espera, nunca «falta recabar».
      if (espera.paso === null) expect(pdf).not.toMatch(/falta recabar|falta la solicitud/i);
    },
  );

  it("lo que cuelga de la valoración dice para cuál es", async () => {
    const { papel } = await dicenLoMismo([
      {
        id: "h",
        tipo: "lab_especial",
        descripcion: "Electrolitos",
        datos: {},
        solicitud: null,
        nodo: {
          pendiente_id: "h",
          estancia_id: "e-1",
          tipo: "lab_especial",
          madre: false,
          madre_id: "m",
          madre_tipo: "vpo",
          nivel: 1,
          quien: "",
        },
      },
    ]);
    expect(textoPedido(papel.pedidos[0])).toBe("Laboratorio especial: Electrolitos · Para la VPO");
  });

  it("lo cerrado conserva su nombre: ni tiempo ni fase", () => {
    const p = {
      tipo: "curacion" as const,
      descripcion: "Curación de herida cada 24 h",
      datos: { escrito: true },
      estado: "resuelto" as const,
      solicitud: null,
    };
    expect(textoPedido(p)).toBe("Curación de herida cada 24 h");
    expect(tiempoDelPedido(p, null)).toBeNull();
  });

  it("si no se pueden leer los hilos, el papel no sale (diría algo que no es)", async () => {
    const { cliente } = await leer([]);
    await expect(leerPendientesDeHoy(cliente(true))).rejects.toThrow();
    await expect(leerPendientesDeHoy(cliente(true), Promise.resolve(null))).rejects.toThrow();
  });
});
