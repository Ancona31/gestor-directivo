import { describe, expect, it } from "vitest";
import { AHORA, filaPrueba, horasAntes } from "../censo/fixtura.test-util";
import type { NodoHilo } from "../censo/hilo";
import { siguientePaso, type SiguientePaso } from "../censo/siguiente-paso";
import type { TipoPendiente } from "../censo/tipos";
import {
  AJUSTES_FABRICA,
  armarTandas,
  claseDePendiente,
  dondeDe,
  enVerbo,
  leerEstadoModo,
  pacienteParaModo,
  pantallaDelModo,
  pelotaDe,
  razonesDe,
  sugerenciaDelModo,
  tareasDelPiso,
  type AplazamientoModo,
  type EntradaModo,
  type EstadoModo,
  type PacienteDelPiso,
  type PendienteDelPiso,
  type PresenciaModo,
  type TomaModo,
} from "./index";

// Sin reloj: todo se mide contra la hora de la lectura.
const ISO = AHORA.toISOString();
const minAntes = (m: number) => new Date(AHORA.getTime() - m * 60_000).toISOString();

const ana = { id: "ana", nombre: "Dra. Ana Prueba", grado: "R2" };
const beto = { id: "beto", nombre: "Dr. Beto Prueba", grado: "R1" };
const caro = { id: "caro", nombre: "Dra. Caro Prueba", grado: "R3" };

const paso = (c: Partial<SiguientePaso> = {}): SiguientePaso => ({
  accion: "al_corriente",
  texto: "Al corriente",
  detalle: null,
  accionable: false,
  ...c,
});

let n = 0;
function pend(tipo: TipoPendiente, c: Partial<PendienteDelPiso> = {}): PendienteDelPiso {
  n++;
  return {
    id: `p${n}`,
    tipo,
    texto: tipo,
    descripcion: null,
    nacioEn: horasAntes(2),
    tiempo: null,
    formato: null,
    solicitud: null,
    hilo: null,
    delJefe: false,
    prioritario: false,
    ...c,
  };
}
const pedirLabs = (c: Partial<PendienteDelPiso> = {}) =>
  pend("labs_prequirurgicos", {
    texto: "Pedir laboratorios prequirúrgicos",
    tiempo: "pedir",
    formato: "estudios",
    ...c,
  });
const recabarLabs = (c: Partial<PendienteDelPiso> = {}) =>
  pend("labs_prequirurgicos", {
    texto: "Recabar laboratorios",
    tiempo: "recabar",
    formato: "estudios",
    solicitud: { desde: horasAntes(1), por: ana, impresa: true },
    ...c,
  });
const curacion = (c: Partial<PendienteDelPiso> = {}) =>
  pend("curacion", { texto: "Curación", ...c });

function pac(cama: string | null, c: Partial<PacienteDelPiso> = {}): PacienteDelPiso {
  return {
    estanciaId: `e${cama ?? Math.random().toString(36).slice(2, 6)}`,
    cama,
    nombre: `Paciente ${cama ?? "sin cama"}`,
    detalle: null,
    grave: false,
    enEspera: false,
    lugarEspera: null,
    esperaDesde: null,
    esperaPasaUmbral: false,
    fuera: false,
    camaAjena: false,
    noListo: false,
    faltan: 0,
    porEgresar: false,
    operado: false,
    siguientePaso: paso(),
    pendientes: [],
    ...c,
  };
}

function estado(c: Partial<EstadoModo> = {}): EstadoModo {
  return {
    generadoEn: ISO,
    yo: "ana",
    soyResidente: true,
    tomas: [],
    aplazamientos: [],
    presencias: [],
    hechosHoy: 0,
    ajustes: AJUSTES_FABRICA,
    ...c,
  };
}
const entrada = (pacientes: PacienteDelPiso[], c: Partial<EntradaModo> = {}): EntradaModo => ({
  pacientes,
  estado: estado(),
  dispositivo: "telefono",
  alertaHoras: 24,
  ...c,
});
function toma(p: PendienteDelPiso, pa: PacienteDelPiso, c: Partial<TomaModo> = {}): TomaModo {
  return {
    pendienteId: p.id,
    estanciaId: pa.estanciaId,
    tanda: "t1",
    persona: ana,
    tomadaEn: minAntes(10),
    ultimoAvanceEn: minAntes(5),
    soltadaEn: null,
    soltadaMotivo: null,
    vigente: true,
    ...c,
  };
}
const presencia = (
  persona: typeof ana,
  dispositivo: "telefono" | "computadora",
): PresenciaModo => ({
  persona,
  dispositivo,
  activaDesde: minAntes(20),
  vistoEn: minAntes(0.2),
});
const aplazo = (
  p: PendienteDelPiso,
  pa: PacienteDelPiso,
  c: Partial<AplazamientoModo> = {},
): AplazamientoModo => ({
  pendienteId: p.id,
  estanciaId: pa.estanciaId,
  clase: "mas_tarde",
  motivo: null,
  nota: null,
  en: minAntes(10),
  persona: ana,
  ...c,
});
const primera = (e: EntradaModo) => pantallaDelModo(e).propuesta;
const titulos = (e: EntradaModo) => pantallaDelModo(e).cola.map((t) => t.titulo);

// ── Clasificación ──────────────────────────────────────────────────────────────
describe("clasificación de cada tarea", () => {
  it("lo que se imprime es de escritorio y se junta por clase", () => {
    expect(claseDePendiente(pedirLabs())).toMatchObject({
      clase: "imprimir:laboratorio",
      lugar: "escritorio",
      agrupa: "clase",
    });
    expect(
      claseDePendiente(
        pend("rx_torax", { tiempo: "pedir", formato: "estudios", texto: "Tele de tórax" }),
      ),
    ).toMatchObject({ clase: "imprimir:rayos_x", titulo: "Pedir tele de tórax" });
    expect(
      claseDePendiente(pend("vpo", { tiempo: "pedir", formato: "servicios", texto: "x" })).clase,
    ).toBe("imprimir:servicios");
  });
  it("el material se elige, no se imprime: en cualquier lugar", () => {
    expect(
      claseDePendiente(
        pend("material_osteosintesis", {
          tiempo: "pedir",
          formato: "material",
          texto: "Elegir material de osteosíntesis",
        }),
      ),
    ).toEqual({
      clase: "elegir:material",
      titulo: "Elegir material de osteosíntesis",
      lugar: "ambos",
      agrupa: "clase",
    });
  });
  it("recabar va a cualquier lugar; transfundir es de pie de cama", () => {
    expect(claseDePendiente(recabarLabs())).toMatchObject({
      clase: "recabar:laboratorios",
      lugar: "ambos",
    });
    expect(
      claseDePendiente(pend("transfundir", { tiempo: "recabar", formato: "transfusion" })),
    ).toMatchObject({
      lugar: "recorrido",
      agrupa: "paciente",
    });
    // En su primer tiempo es imprimir la solicitud: el título no dice «Transfundir».
    expect(
      claseDePendiente(
        pend("transfundir", { texto: "Transfundir", tiempo: "pedir", formato: "transfusion" }),
      ),
    ).toMatchObject({
      clase: "imprimir:transfusion",
      titulo: "Imprimir solicitud de transfusión",
      lugar: "escritorio",
    });
  });
  it("lo de pie de cama se junta por paciente", () => {
    expect(claseDePendiente(curacion())).toMatchObject({ lugar: "recorrido", agrupa: "paciente" });
    expect(claseDePendiente(pend("codigo_cie10", { texto: "Anotar código CIE-10" }))).toMatchObject(
      {
        lugar: "escritorio",
        clase: "captura:diagnostico",
      },
    );
  });
  it("en verbo: no repite el verbo si ya lo trae", () => {
    expect(enVerbo("Valoración preoperatoria (VPO)")).toBe("Pedir valoración preoperatoria (VPO)");
    expect(enVerbo("Solicitar revaloración a Medicina interna (VPO)")).toBe(
      "Solicitar revaloración a Medicina interna (VPO)",
    );
    expect(enVerbo("Rx de control")).toBe("Pedir Rx de control");
  });
});

// ── El principio del servicio, en consecuencias ───────────────────────────────
describe("el orden sigue el principio del servicio quirúrgico", () => {
  it("lo único que le falta a un quirúrgico gana a lo más viejo", () => {
    const listo = pac("312", {
      noListo: true,
      faltan: 1,
      pendientes: [
        pend("ecg", { texto: "Pedir electrocardiograma", tiempo: "pedir", formato: "estudios" }),
      ],
    });
    const viejo = pac("301", { pendientes: [curacion({ nacioEn: horasAntes(40) })] });
    expect(primera(entrada([viejo, listo]))?.tareas[0].paciente.cama).toBe("312");
  });
  it("con una sola pieza faltante pesa más que con tres", () => {
    const uno = pac("320", {
      noListo: true,
      faltan: 1,
      pendientes: [pend("ecg", { tiempo: "pedir", formato: "estudios" })],
    });
    const tres = pac("310", {
      noListo: true,
      faltan: 3,
      pendientes: [pend("ecg", { tiempo: "pedir", formato: "estudios" })],
    });
    const [t] = tareasDelPiso([uno, tres], {
      ahora: AHORA.getTime(),
      alertaHoras: null,
      activos: new Set(),
    }).sort((a, b) => b.puntos - a.puntos);
    expect(t.paciente.cama).toBe("320");
  });
  it("lo que se pide va antes que lo que solo espera resultado", () => {
    const a = pac("301", { pendientes: [recabarLabs({ nacioEn: horasAntes(30) })] });
    const b = pac("302", { pendientes: [pedirLabs()] });
    expect(titulos(entrada([a, b]))).toEqual([
      "Pedir laboratorios prequirúrgicos",
      "Recabar laboratorios",
    ]);
  });
  it("lo urgente del servicio (transfundir, Hb posquirúrgica, ambulancia) va primero", () => {
    const a = pac("301", {
      noListo: true,
      faltan: 1,
      pendientes: [pend("ecg", { tiempo: "pedir", formato: "estudios" })],
    });
    const b = pac("330", {
      pendientes: [
        pend("transfundir", { texto: "Transfundir", tiempo: "recabar", formato: "transfusion" }),
      ],
    });
    expect(primera(entrada([a, b]))?.tareas[0].paciente.cama).toBe("330");
  });
  it("el grave va antes en el empate", () => {
    const a = pac("301", { pendientes: [curacion()] });
    const b = pac("309", { grave: true, pendientes: [curacion()] });
    expect(primera(entrada([a, b]))?.tareas[0].paciente.cama).toBe("309");
  });
  it("lo que acerca un egreso (prealta, Hb de un operado) sube", () => {
    const a = pac("301", { pendientes: [curacion()] });
    const b = pac("308", {
      operado: true,
      pendientes: [pend("hb_posquirurgica", { texto: "Hb posquirúrgica" })],
    });
    const c = pac("311", { porEgresar: true, pendientes: [pend("otro", { texto: "Receta" })] });
    const orden = pantallaDelModo(entrada([a, b, c])).cola.map((t) => t.tareas[0].paciente.cama);
    expect(orden.indexOf("308")).toBeLessThan(orden.indexOf("301"));
    expect(orden.indexOf("311")).toBeLessThan(orden.indexOf("301"));
  });
  it("«Egresar» es una tarea aunque no sea pendiente, y libera cama", () => {
    const a = pac("301", { pendientes: [curacion()] });
    const b = pac("308", {
      siguientePaso: paso({ accion: "egresar", texto: "Egresar", accionable: true }),
    });
    const p = primera(entrada([a, b]));
    expect(p?.titulo).toBe("Egresar · la 308");
    expect(p?.tareas[0].pendiente).toBeNull();
    expect(p?.razones[0]).toBe("La 308 ya puede irse: libera cama.");
  });
  it("quien espera cama en urgencias sube; más aún si pasó el umbral", () => {
    const a = pac("301", { pendientes: [curacion()] });
    const u = pac(null, { enEspera: true, lugarEspera: "urgencias", pendientes: [curacion()] });
    const u2 = pac(null, {
      enEspera: true,
      lugarEspera: "urgencias",
      esperaPasaUmbral: true,
      pendientes: [curacion()],
    });
    const orden = pantallaDelModo(entrada([a, u, u2])).cola.map(
      (t) => t.tareas[0].paciente.estanciaId,
    );
    expect(orden).toEqual([u2.estanciaId, u.estanciaId, a.estanciaId]);
  });
  it("la revaloración (el otro servicio ya contestó) destraba la cirugía", () => {
    const hilo = { fase: "revalorar", madre: true } as NodoHilo;
    const a = pac("301", { pendientes: [curacion({ nacioEn: horasAntes(20) })] });
    const b = pac("305", {
      pendientes: [
        pend("vpo", {
          texto: "Solicitar revaloración a Medicina interna (VPO)",
          tiempo: "pedir",
          formato: "servicios",
          hilo,
        }),
      ],
    });
    const p = primera(entrada([a, b]));
    expect(p?.titulo).toBe("Solicitar revaloración a Medicina interna (VPO)");
    expect(p?.razones).toContain("Ya contestaron: toca pedir la revaloración.");
  });
  it("la antigüedad desempata, con tope", () => {
    const a = pac("301", { pendientes: [curacion({ nacioEn: horasAntes(2) })] });
    const b = pac("302", { pendientes: [curacion({ nacioEn: horasAntes(30) })] });
    expect(primera(entrada([a, b]))?.tareas[0].paciente.cama).toBe("302");
    const t = tareasDelPiso([pac("1", { pendientes: [curacion({ nacioEn: horasAntes(500) })] })], {
      ahora: AHORA.getTime(),
      alertaHoras: null,
      activos: new Set(),
    })[0];
    expect(t.aportes.find((x) => x.factor === "horas")?.puntos).toBe(18);
  });
  it("lo que pidió el jefe suma poco (no es prioritario)", () => {
    const a = pac("301", { pendientes: [curacion()] });
    const b = pac("302", { pendientes: [curacion({ delJefe: true })] });
    expect(primera(entrada([a, b]))?.tareas[0].paciente.cama).toBe("302");
  });
});

// ── Lo que no entra ───────────────────────────────────────────────────────────
describe("lo que el modo no propone", () => {
  it("los prioritarios del jefe van aparte, nunca en el puntaje", () => {
    const a = pac("301", {
      pendientes: [pend("transfundir", { prioritario: true, tiempo: "recabar" })],
    });
    expect(primera(entrada([a]))).toBeNull();
  });
  it("«Programar cirugía» y «A cargo de otro servicio» no son tareas del modo", () => {
    const a = pac("301", {
      pendientes: [pend("programar_cirugia"), pend("a_cargo_otro_servicio")],
    });
    expect(pantallaDelModo(entrada([a])).cola).toEqual([]);
  });
  it("lo que espera a otro servicio no es nuestro: se cuenta aparte", () => {
    const hilo = {
      fase: "espera",
      madre: true,
      madreId: "m1",
      madreTipo: "vpo",
      espera: [],
      pelota: { pelota: "interconsultante", quien: "Cardiología", desde: horasAntes(3) },
    } as unknown as NodoHilo;
    const p = pend("vpo", { hilo });
    expect(pelotaDe(p)).toEqual({
      de: "otro_servicio",
      quien: "Cardiología",
      desde: horasAntes(3),
    });
    const s = pantallaDelModo(entrada([pac("301", { pendientes: [p] })]));
    expect(s.propuesta).toBeNull();
    expect(s.alCorriente.esperanRespuesta).toBe(1);
  });
  it("la VPO/VPA en espera no se propone, aunque nos toque pedir sus estudios; ellos sí (24 dic)", () => {
    const madre = (tipo: "vpo" | "vpa", fase: NodoHilo["fase"]) =>
      pend(tipo, {
        hilo: {
          fase,
          tipo,
          madre: true,
          madreId: `m-${tipo}`,
          madreTipo: tipo,
          espera: [],
          vueltas: [],
          pelota: { pelota: "residente", quien: null, desde: horasAntes(3) },
        } as unknown as NodoHilo,
      });
    const ids = (s: ReturnType<typeof pantallaDelModo>) =>
      s.cola.flatMap((t) => t.tareas.map((x) => x.id));
    for (const tipo of ["vpo", "vpa"] as const) {
      const enEspera = madre(tipo, "espera");
      const estudio = pend("lab_especial", { tiempo: "pedir", texto: "Electrolitos" });
      const s = pantallaDelModo(entrada([pac("301", { pendientes: [enEspera, estudio] })]));
      expect(ids(s)).toEqual([estudio.id]);
      expect(s.alCorriente.esperanRespuesta).toBe(1);
      // En cuanto toca hacer algo con ella, vuelve.
      for (const fase of ["pedir", "revalorar", "no_se_pudo"] as const) {
        const v = madre(tipo, fase);
        expect(ids(pantallaDelModo(entrada([pac("301", { pendientes: [v] })]))), fase).toEqual([
          v.id,
        ]);
      }
    }
  });
  it("la pelota es la de v3: la VPO de vuelta con nosotros sí se propone; el protocolo pedido, también", () => {
    const hilo = {
      fase: "revisar",
      madre: true,
      madreId: "m2",
      madreTipo: "vpo",
      quien: "Medicina interna",
      espera: [],
      pelota: { pelota: "residente", quien: null, desde: horasAntes(2) },
    } as unknown as NodoHilo;
    expect(pelotaDe(pend("vpo", { hilo })).de).toBe("nosotros");
    // Sin hilo (laboratorios ya pedidos): v3 diría «Esperando estudio», pero recabarlo es del piso.
    expect(pelotaDe(recabarLabs()).de).toBe("nosotros");
    const jefatura = {
      ...hilo,
      fase: "jefatura",
      pelota: { pelota: "jefatura", quien: null, desde: null },
    };
    expect(pelotaDe(pend("vpo", { hilo: jefatura as NodoHilo })).de).toBe("jefatura");
  });
  it("lo que tiene otro no se le propone a nadie más", () => {
    const p = curacion();
    const a = pac("301", { pendientes: [p] });
    const s = pantallaDelModo(
      entrada([a], { estado: estado({ tomas: [toma(p, a, { persona: beto })] }) }),
    );
    expect(s.propuesta).toBeNull();
    expect(s.alCorriente.lleva).toEqual([{ persona: beto, n: 1, porLugar: false }]);
  });
  it("una toma vencida (sin avance) se libera: vuelve a ofrecerse", () => {
    const p = curacion();
    const a = pac("301", { pendientes: [p] });
    const s = pantallaDelModo(
      entrada([a], { estado: estado({ tomas: [toma(p, a, { persona: beto, vigente: false })] }) }),
    );
    expect(s.propuesta?.tareas[0].id).toBe(p.id);
  });
  it("«Más tarde» la saca de MI ruta una hora; a los demás no", () => {
    const p = curacion();
    const a = pac("301", { pendientes: [p] });
    const con = (min: number, yo: string) =>
      pantallaDelModo(
        entrada([a], {
          estado: estado({ yo, aplazamientos: [aplazo(p, a, { en: minAntes(min) })] }),
        }),
      ).propuesta;
    expect(con(10, "ana")).toBeNull();
    expect(con(59, "ana")).toBeNull();
    expect(con(61, "ana")?.tareas[0].id).toBe(p.id);
    expect(con(10, "beto")?.tareas[0].id).toBe(p.id);
  });
  it("«No se pudo» la saca de mi ruta y a los demás les baja, con el motivo a la vista", () => {
    const p = curacion({ nacioEn: horasAntes(40) });
    const q = curacion();
    const a = pac("301", { pendientes: [p] });
    const b = pac("302", { pendientes: [q] });
    const ap = aplazo(p, a, { clase: "no_se_pudo", motivo: "sin_acceso_venoso", persona: beto });
    const yoAna = pantallaDelModo(entrada([a, b], { estado: estado({ aplazamientos: [ap] }) }));
    expect(yoAna.propuesta?.tareas[0].id).toBe(q.id);
    expect(yoAna.cola.map((t) => t.tareas[0].id)).toContain(p.id);
    expect(yoAna.alCorriente.noSePudo).toEqual([
      { cama: "301", nombre: "Paciente 301", texto: "Curación", motivo: "Sin acceso venoso" },
    ]);
    const yoBeto = pantallaDelModo(
      entrada([a, b], { estado: estado({ yo: "beto", aplazamientos: [ap] }) }),
    );
    expect(yoBeto.cola.map((t) => t.tareas[0].id)).not.toContain(p.id);
  });
  it("lo de pie de cama de un paciente fuera de la unidad no se puede", () => {
    const a = pac("301", { fuera: true, pendientes: [curacion(), pedirLabs()] });
    expect(titulos(entrada([a]))).toEqual(["Pedir laboratorios prequirúrgicos"]);
  });
});

// ── Lugar y aparato ─────────────────────────────────────────────────────────────
describe("lo que se imprime se ofrece primero a quien está en computadora", () => {
  const piso = () => [
    pac("301", { pendientes: [pedirLabs()] }),
    pac("302", { pendientes: [curacion({ nacioEn: horasAntes(30) })] }),
  ];
  it("en computadora, lo de escritorio va primero", () => {
    expect(primera(entrada(piso(), { dispositivo: "computadora" }))?.lugar).toBe("escritorio");
  });
  it("en el teléfono, con un compañero en computadora: lo impreso lo lleva él", () => {
    const s = pantallaDelModo(
      entrada(piso(), { estado: estado({ presencias: [presencia(beto, "computadora")] }) }),
    );
    expect(s.cola.map((t) => t.lugar)).toEqual(["recorrido"]);
    expect(s.alCorriente.lleva).toEqual([{ persona: beto, n: 1, porLugar: true }]);
    expect(s.deOtroLugar.map((x) => x.quien?.id)).toEqual(["beto"]);
  });
  it("en computadora, con un compañero caminando: lo de recorrido lo lleva él", () => {
    const s = pantallaDelModo(
      entrada(piso(), {
        dispositivo: "computadora",
        estado: estado({ presencias: [presencia(beto, "telefono")] }),
      }),
    );
    expect(s.cola.map((t) => t.lugar)).toEqual(["escritorio"]);
  });
  it("solo, en el teléfono, se ofrece todo", () => {
    expect(pantallaDelModo(entrada(piso())).cola).toHaveLength(2);
  });
});

// ── Tandas ──────────────────────────────────────────────────────────────────────
describe("tandas", () => {
  it("cuatro solicitudes de laboratorio: una tanda, en orden de cama", () => {
    const ps = ["307", "301", "305", "302"].map((c) => pac(c, { pendientes: [pedirLabs()] }));
    const t = primera(entrada(ps))!;
    expect(t.titulo).toBe("Imprimir 4 solicitudes de laboratorio");
    expect(t.donde).toBe("Camas 301 a 307");
    expect(t.tareas.map((x) => x.paciente.cama)).toEqual(["301", "302", "305", "307"]);
  });
  it("los graves van primero dentro de la tanda", () => {
    const ps = [
      pac("301", { pendientes: [pedirLabs()] }),
      pac("309", { grave: true, pendientes: [pedirLabs()] }),
    ];
    expect(primera(entrada(ps))!.tareas.map((x) => x.paciente.cama)).toEqual(["309", "301"]);
  });
  it("no junta piso con urgencias", () => {
    const ps = [
      pac("301", { pendientes: [pedirLabs()] }),
      pac(null, { enEspera: true, lugarEspera: "urgencias", pendientes: [pedirLabs()] }),
    ];
    expect(pantallaDelModo(entrada(ps)).cola).toHaveLength(2);
  });
  it("lo de pie de cama de un mismo paciente va junto", () => {
    const a = pac("307", {
      pendientes: [curacion(), pend("preguntar_alergias", { texto: "Preguntar alergias" })],
    });
    const t = primera(entrada([a]))!;
    expect(t.titulo).toBe("2 cosas en la 307");
    expect(t.lugar).toBe("recorrido");
  });
  it("de seis en seis como mucho; lo que más vale, en la primera", () => {
    const ps = Array.from({ length: 8 }, (_, i) =>
      pac(String(301 + i), { grave: i === 7, pendientes: [pedirLabs()] }),
    );
    const s = pantallaDelModo(entrada(ps));
    expect(s.cola.map((t) => t.tareas.length)).toEqual([6, 2]);
    expect(s.cola[0].tareas[0].paciente.cama).toBe("308");
  });
  it("dónde: una, dos o tres, o de la primera a la última", () => {
    const t = (cama: string | null, enEspera = false) =>
      tareasDelPiso(
        [
          pac(cama, {
            enEspera,
            lugarEspera: enEspera ? "urgencias" : null,
            pendientes: [curacion()],
          }),
        ],
        {
          ahora: AHORA.getTime(),
          alertaHoras: null,
          activos: new Set(),
        },
      )[0];
    expect(dondeDe([t("301")])).toBe("Cama 301");
    expect(dondeDe([t("301"), t("305"), t("302")])).toBe("Camas 301, 302 y 305");
    expect(dondeDe([t("301"), t(null, true)])).toBe("Cama 301 · 1 en urgencias");
  });
  it("el porqué: tres líneas como mucho, nunca puntos", () => {
    const ps = [
      pac("301", {
        grave: true,
        noListo: true,
        faltan: 1,
        enEspera: false,
        pendientes: [
          pend("ecg", {
            tiempo: "pedir",
            formato: "estudios",
            delJefe: true,
            nacioEn: horasAntes(30),
          }),
        ],
      }),
      pac("302", {
        porEgresar: true,
        pendientes: [pend("ecg", { tiempo: "pedir", formato: "estudios" })],
      }),
    ];
    const r = primera(entrada(ps))!.razones;
    expect(r.length).toBeLessThanOrEqual(3);
    expect(r.join(" ")).not.toMatch(/\d+ ?pts|puntos/);
    expect(r[0]).toBe("A la 301 solo le falta esto para estar lista para programar.");
  });
  it("lo urgente del servicio va antes que una tanda grande de graves en urgencias", () => {
    const urg = (id: string) =>
      pac(null, {
        estanciaId: id,
        grave: true,
        enEspera: true,
        lugarEspera: "urgencias",
        esperaPasaUmbral: true,
        noListo: true,
        faltan: 3,
        pendientes: [pedirLabs({ id: `${id}-l` })],
      });
    const ps = [
      urg("u1"),
      urg("u2"),
      urg("u3"),
      urg("u4"),
      pac("322", { pendientes: [pend("transfundir", { texto: "Transfundir" })] }),
    ];
    const p = primera(entrada(ps))!;
    expect(p.tareas.map((t) => t.paciente.cama)).toEqual(["322"]);
  });
  it("cuenta pacientes, no tareas, y la frase concuerda con quién", () => {
    const ctx = { ahora: AHORA.getTime(), alertaHoras: null, activos: new Set<string>() };
    const urg = (id: string) =>
      pac(null, {
        estanciaId: id,
        grave: true,
        enEspera: true,
        lugarEspera: "urgencias",
        pendientes: [curacion(), curacion({ id: `${id}-2`, texto: "Otra curación" })],
      });
    const una = tareasDelPiso([urg("u1")], ctx);
    expect(dondeDe(una)).toBe("1 en urgencias");
    expect(razonesDe(una)).toContain("Quien espera en urgencias está grave.");
    const tres = tareasDelPiso([urg("u1"), urg("u2"), urg("u3")], ctx);
    expect(dondeDe(tres)).toBe("3 en urgencias");
    expect(razonesDe(tres)).toContain("3 pacientes de urgencias están graves.");
  });
  it("sin nada especial, dice que se puede hacer ya", () => {
    const t = tareasDelPiso([pac("301", { pendientes: [curacion({ nacioEn: ISO })] })], {
      ahora: AHORA.getTime(),
      alertaHoras: null,
      activos: new Set(),
    });
    expect(razonesDe(t)).toEqual(["Nada lo detiene: se puede hacer ya."]);
  });
});

// ── Mi tanda, el equipo ─────────────────────────────────────────────────────────
describe("la tanda en curso", () => {
  it("retoma donde iba: lo hecho, lo actual (en ruta) y lo que sigue", () => {
    const ps = ["301", "302", "305", "307"].map((c) => pac(c, { pendientes: [pedirLabs()] }));
    const [a, b, c, d] = ps;
    const tomas = [
      toma(a.pendientes[0], a, { vigente: false, soltadaEn: minAntes(8), soltadaMotivo: "paso" }),
      toma(b.pendientes[0], b, {
        vigente: false,
        soltadaEn: minAntes(6),
        soltadaMotivo: "mas_tarde",
      }),
      toma(d.pendientes[0], d),
      toma(c.pendientes[0], c),
    ];
    const s = pantallaDelModo(entrada(ps, { estado: estado({ tomas }) }));
    expect(s.enCurso?.titulo).toBe("Imprimir 4 solicitudes de laboratorio");
    expect(s.enCurso?.pasos.map((p) => p.estado)).toEqual([
      "hecha",
      "saltada",
      "actual",
      "pendiente",
    ]);
    expect(s.enCurso?.actual?.paciente.cama).toBe("305");
    expect(s.enCurso?.siguiente?.paciente.cama).toBe("307");
    expect(s.enCurso?.hechas).toBe(2);
    // Lo que es mío no se vuelve a proponer.
    expect(s.cola.flatMap((t) => t.tareas.map((x) => x.id))).not.toContain(c.pendientes[0].id);
  });
  it("lo resuelto en pantalla (optimista) pasa al siguiente sin esperar a la base", () => {
    const ps = ["301", "302"].map((c) => pac(c, { pendientes: [pedirLabs()] }));
    const tomas = ps.map((p) => toma(p.pendientes[0], p));
    const s = pantallaDelModo(
      entrada(ps, { estado: estado({ tomas }), ocultos: new Set([ps[0].pendientes[0].id]) }),
    );
    expect(s.enCurso?.actual?.paciente.cama).toBe("302");
  });
  it("el equipo: quién lleva qué y desde qué aparato", () => {
    const ps = ["301", "302"].map((c) => pac(c, { pendientes: [curacion()] }));
    const tomas = [toma(ps[0].pendientes[0], ps[0], { persona: beto, tanda: "tb" })];
    const s = pantallaDelModo(
      entrada(ps, {
        estado: estado({
          tomas,
          presencias: [presencia(beto, "telefono"), presencia(caro, "computadora")],
        }),
      }),
    );
    expect(s.equipo.map((x) => [x.persona.id, x.dispositivo, x.titulo])).toEqual([
      ["beto", "telefono", "Curación · la 301"],
      ["caro", "computadora", null],
    ]);
    expect(s.piso).toEqual({ abiertos: 2, tomados: 1 });
  });
  it("relevos: lo que otro dejó impreso y lo que no se pudo", () => {
    const a = pac("301", { pendientes: [recabarLabs()] });
    const b = pac("304", { pendientes: [pend("ecg", { texto: "Electrocardiograma" })] });
    const s = pantallaDelModo(
      entrada([a, b], {
        estado: estado({
          tomas: [
            toma(a.pendientes[0], a, {
              persona: beto,
              vigente: false,
              soltadaEn: minAntes(3),
              soltadaMotivo: "paso",
            }),
          ],
          aplazamientos: [
            aplazo(b.pendientes[0], b, {
              clase: "no_se_pudo",
              motivo: "paciente_en_estudio",
              persona: beto,
              en: minAntes(20),
            }),
          ],
        }),
      }),
    );
    expect(s.relevos.map((r) => [r.clase, r.cama, r.motivo])).toEqual([
      ["paso", "301", null],
      ["no_se_pudo", "304", "Paciente en estudio"],
    ]);
  });
});

// ── Propiedades ─────────────────────────────────────────────────────────────────
describe("propiedades", () => {
  function pisoGrande(): { ps: PacienteDelPiso[]; est: EstadoModo } {
    const tipos: TipoPendiente[] = [
      "curacion",
      "ecg",
      "labs_prequirurgicos",
      "transfundir",
      "codigo_cie10",
      "vpo",
      "donadores",
    ];
    const ps: PacienteDelPiso[] = [];
    for (let i = 0; i < 18; i++) {
      const cama = i % 5 === 4 ? null : String(300 + i);
      ps.push(
        pac(cama, {
          estanciaId: `g${i}`,
          grave: i % 7 === 0,
          enEspera: cama === null,
          lugarEspera: cama === null ? "urgencias" : null,
          noListo: i % 3 === 0,
          faltan: (i % 3) + 1,
          fuera: i === 6,
          pendientes: [0, 1, 2].slice(0, (i % 3) + 1).map((k) => {
            const tipo = tipos[(i + k) % tipos.length];
            return pend(tipo, {
              texto: tipo,
              tiempo: tipo === "labs_prequirurgicos" ? (k ? "recabar" : "pedir") : null,
              formato: tipo === "labs_prequirurgicos" ? "estudios" : null,
              nacioEn: horasAntes(i + k),
              prioritario: i === 11 && k === 0,
            });
          }),
        }),
      );
    }
    const t = (i: number, persona = beto, c: Partial<TomaModo> = {}) =>
      toma(ps[i].pendientes[0], ps[i], { persona, ...c });
    const est = estado({
      tomas: [t(1), t(2, ana, { tanda: "mia" }), t(3, ana, { tanda: "mia" })],
      aplazamientos: [
        aplazo(ps[4].pendientes[0], ps[4]),
        aplazo(ps[5].pendientes[0], ps[5], {
          clase: "no_se_pudo",
          motivo: "sin_material",
          persona: caro,
        }),
      ],
      presencias: [presencia(beto, "computadora")],
    });
    return { ps, est };
  }
  it("cobertura: cada tarea del piso cae en exactamente un lugar", () => {
    const { ps, est } = pisoGrande();
    const s = pantallaDelModo(entrada(ps, { estado: est }));
    const total = tareasDelPiso(ps, {
      ahora: AHORA.getTime(),
      alertaHoras: 24,
      activos: new Set(),
    }).length;
    const enCola = s.cola.reduce((x, t) => x + t.tareas.length, 0);
    const mias =
      s.enCurso?.pasos.filter((p) => p.estado === "actual" || p.estado === "pendiente").length ?? 0;
    const lleva = s.alCorriente.lleva.reduce((x, l) => x + l.n, 0);
    const fueraDeUnidad = ps[6].pendientes.filter(
      (p) => claseDePendiente(p).lugar === "recorrido",
    ).length;
    expect(
      enCola +
        mias +
        lleva +
        s.alCorriente.esperanRespuesta +
        s.alCorriente.masTarde +
        fueraDeUnidad,
    ).toBe(total);
    // Y ninguna se repite.
    const ids = s.cola.flatMap((t) => t.tareas.map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("determinista: el orden de llegada no cambia nada", () => {
    const { ps, est } = pisoGrande();
    const a = pantallaDelModo(entrada(ps, { estado: est }));
    const b = pantallaDelModo(
      entrada([...ps].reverse(), { estado: { ...est, tomas: [...est.tomas].reverse() } }),
    );
    expect(b.cola.map((t) => [t.clave, t.tareas.map((x) => x.id)])).toEqual(
      a.cola.map((t) => [t.clave, t.tareas.map((x) => x.id)]),
    );
    expect(b.enCurso?.actual?.id).toBe(a.enCurso?.actual?.id);
  });
  it("las tandas salen en orden de valor y ninguna pasa de seis", () => {
    const { ps, est } = pisoGrande();
    const s = pantallaDelModo(entrada(ps, { estado: est }));
    for (let i = 1; i < s.cola.length; i++)
      expect(s.cola[i - 1].puntos).toBeGreaterThanOrEqual(s.cola[i].puntos);
    for (const t of s.cola) {
      expect(t.tareas.length).toBeLessThanOrEqual(6);
      expect(t.razones.length).toBeGreaterThan(0);
      expect(t.razones.length).toBeLessThanOrEqual(3);
    }
  });
  it("armar tandas no pierde ni duplica tareas", () => {
    const { ps } = pisoGrande();
    const ts = tareasDelPiso(ps, { ahora: AHORA.getTime(), alertaHoras: null, activos: new Set() });
    const tandas = armarTandas(ts, 3);
    expect(tandas.flatMap((t) => t.tareas.map((x) => x.id)).sort()).toEqual(
      ts.map((t) => t.id).sort(),
    );
  });
});

// ── Lectura y tarjeta «Ahora» ─────────────────────────────────────────────────
describe("lectura de app.modo_estado", () => {
  it("convierte y descarta lo que no cuadra", () => {
    const e = leerEstadoModo({
      generado_en: ISO,
      yo: "ana",
      soy_residente: true,
      ajustes: { liberar_min: 45, sigues_min: 35, mas_tarde_min: 60, tanda_max: 4 },
      tomas: [
        {
          pendiente_id: "p",
          estancia_id: "e",
          tanda: "t",
          persona: { id: "ana", nombre: "Ana" },
          tomada_en: ISO,
          vigente: true,
        },
        { pendiente_id: "roto" },
      ],
      aplazamientos: [
        {
          pendiente_id: "p",
          estancia_id: "e",
          clase: "no_se_pudo",
          motivo: "sin_material",
          en: ISO,
          persona: { id: "b", nombre: "B" },
        },
        {
          pendiente_id: "p",
          estancia_id: "e",
          clase: "rara",
          en: ISO,
          persona: { id: "b", nombre: "B" },
        },
      ],
      presencias: [
        {
          persona: { id: "b", nombre: "B" },
          dispositivo: "computadora",
          activa_desde: ISO,
          visto_en: ISO,
        },
      ],
      hechos_hoy: 12,
    });
    expect(e.tomas).toHaveLength(1);
    expect(e.tomas[0].ultimoAvanceEn).toBe(ISO);
    expect(e.aplazamientos).toHaveLength(1);
    expect(e.ajustes.tandaMax).toBe(4);
    expect(e.ajustes.atoradoVeces).toBe(3);
    expect(e.hechosHoy).toBe(12);
    expect(leerEstadoModo(null).tomas).toEqual([]);
  });
});

describe("del censo al modo", () => {
  it("cuenta las piezas del protocolo sin repetir y sabe si espera cama", () => {
    const f = {
      ...filaPrueba({
        cama: null,
        espera_cama: { id: "x", lugar: "urgencias", desde: horasAntes(30) },
        pendientes: [
          {
            ...filaPrueba().pendientes[0],
            id: "a",
            tipo: "labs_prequirurgicos",
            descripcion: null,
            origen: "regla",
            datos: {},
            creado_en: horasAntes(5),
            anterior_id: null,
          },
          {
            ...filaPrueba().pendientes[0],
            id: "b",
            tipo: "labs_tomados",
            descripcion: null,
            origen: "regla",
            datos: {},
            creado_en: horasAntes(5),
            anterior_id: null,
          },
          {
            ...filaPrueba().pendientes[0],
            id: "c",
            tipo: "ecg",
            descripcion: null,
            origen: "regla",
            datos: {},
            creado_en: horasAntes(5),
            anterior_id: null,
          },
        ],
      }),
      siguientePaso: paso(),
    };
    const p = pacienteParaModo(f, 12, ISO);
    expect(p.faltan).toBe(2);
    expect(p.noListo).toBe(true);
    expect(p.enEspera).toBe(true);
    expect(p.esperaPasaUmbral).toBe(true);
    expect(p.lugarEspera).toBe("urgencias");
    expect(p.pendientes.map((x) => x.tiempo)).toEqual(["pedir", "recabar", "pedir"]);
  });
});

describe("alta demorada guardada: en espera, no «Egresar» (p20)", () => {
  const demorada = (estado: "alta_demorada" | "listo_para_alta") => {
    const f = filaPrueba({
      cama: "302",
      estado,
      estado_motivo: estado === "alta_demorada" ? "Sin ambulancia" : null,
      pendientes: [],
    });
    return pacienteParaModo({ ...f, siguientePaso: siguientePaso(f, AHORA) }, 12, ISO);
  };
  it("guardada: ni tarea ni razón «ya puede irse»; la tarjeta «Ahora» no la propone", () => {
    const p = demorada("alta_demorada");
    expect(p.siguientePaso).toMatchObject({ accion: "esperar_salida", accionable: false });
    expect(
      tareasDelPiso([p], { ahora: AHORA.getTime(), activos: new Set(), alertaHoras: null }),
    ).toEqual([]);
    const s = pantallaDelModo(entrada([p]));
    expect(s.propuesta).toBeNull();
    expect(sugerenciaDelModo(s).propuesta).toBeNull();
  });
  it("la automática (listo para alta > 24 h, sin causa) sigue proponiendo «Egresar»", () => {
    const p = primera(entrada([demorada("listo_para_alta")]));
    expect(p?.titulo).toBe("Egresar · la 302");
    expect(p?.razones[0]).toBe("La 302 ya puede irse: libera cama.");
  });
});

describe("la tarjeta «Ahora» usa el mismo cálculo", () => {
  it("propone la primera tanda del modo, o la tanda en curso", () => {
    const ps = ["301", "302"].map((c) => pac(c, { pendientes: [pedirLabs()] }));
    const s = pantallaDelModo(entrada(ps));
    expect(sugerenciaDelModo(s)).toEqual({
      enCurso: null,
      propuesta: {
        titulo: "Imprimir 2 solicitudes de laboratorio",
        donde: "Camas 301 y 302",
        razon: s.propuesta!.razones[0],
        estanciaId: ps[0].estanciaId,
      },
    });
    const tomas = ps.map((p) => toma(p.pendientes[0], p));
    const c = sugerenciaDelModo(pantallaDelModo(entrada(ps, { estado: estado({ tomas }) })));
    expect(c.enCurso).toEqual({
      titulo: "Imprimir 2 solicitudes de laboratorio",
      hechas: 0,
      total: 2,
    });
  });
});
