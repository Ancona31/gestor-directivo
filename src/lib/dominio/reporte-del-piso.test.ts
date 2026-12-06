import { describe, expect, it } from "vitest";
import { valoracionesDetenidas } from "./censo/valoraciones-jefe";
import {
  armarReporteDelPiso,
  cifraDe,
  conSigno,
  esperaEnvio,
  esperaMaterial,
  ordenCamas,
  rangosEstancia,
  seriesDelReporte,
  textoHoras,
  unDecimal,
  type ReporteDelPiso,
} from "./reporte-del-piso";
import { pisoDePrueba } from "./reporte-del-piso.test-util";
import { armarTablero } from "./tablero";

/**
 * Reporte del piso (Ángel, 5 dic): las cifras que ya están en el tablero salen IGUALES (mismas
 * lecturas, mismas reglas); lo demás, de su fuente canónica; sin nombres. Datos ficticios.
 */
function armar(
  n: number,
  censables = 30,
): { r: ReporteDelPiso; p: ReturnType<typeof pisoDePrueba> } {
  const p = pisoDePrueba(n, censables);
  return {
    p,
    r: armarReporteDelPiso({
      hoy: p.hoy,
      censo: p.censo,
      hilos: p.hilos,
      movimiento: p.movimiento,
      servicio: "Traumatología y Ortopedia",
    }),
  };
}

const renglon = (r: ReporteDelPiso, clave: string) =>
  r.secciones.flatMap((s) => s.renglones).find((x) => x.clave === clave)!;

describe("las cifras del tablero, iguales en el papel", () => {
  it.each([3, 52, 120])("piso de %i pacientes", (n) => {
    const { r, p } = armar(n);
    const t = armarTablero(p.hoy, p.censo, [], new Map());
    expect(cifraDe(r, "a-cargo")).toBe(String(t.cargaReal.aCargo || t.ocupacion.total));
    expect(cifraDe(r, "carga-real")).toBe(String(t.cargaReal.porcentaje));
    expect(cifraDe(r, "sobreocupacion")).toBe(String(t.ocupacion.sobreocupacion));
    expect(cifraDe(r, "graves")).toBe(String(t.graves.length));
    expect(cifraDe(r, "camas-propias")).toBe(String(t.cargaReal.camasPropias.ocupadas));
    expect(cifraDe(r, "espera-urgencias")).toBe(String(t.cargaReal.enUrgencias));
    expect(cifraDe(r, "listos-programar")).toBe(String(t.porProgramar.listos));
    const conHilo = p.censo.pacientes.map((x) => ({
      estancia_id: x.estancia_id,
      cama: x.cama,
      paciente: { nombre: x.paciente.nombre },
      pendientes: x.pendientes.map((y) => ({ id: y.id, hilo: p.hilos.get(y.id) ?? null })),
    }));
    expect(cifraDe(r, "valoraciones-detenidas")).toBe(String(valoracionesDetenidas(conHilo).n));
    // Las camas de los listados cuadran con su cifra.
    for (const clave of ["vpo-pendiente", "vpa-pendiente", "material", "programados"]) {
      const x = renglon(r, clave);
      expect(x.camas.length).toBe(Number(x.cifra));
    }
  });

  it("piso de 52 en 30 camas: 173 % de carga, 73 % de sobreocupación, 22 sobre la capacidad", () => {
    const { r } = armar(52);
    expect(cifraDe(r, "a-cargo")).toBe("52");
    expect(cifraDe(r, "carga-real")).toBe("173");
    expect(cifraDe(r, "sobreocupacion")).toBe("73");
    expect(r.cifras.find((c) => c.clave === "sobreocupacion")!.detalle).toBe(
      "22 sobre la capacidad",
    );
    expect(r.barra).toMatchObject({ capacidad: 30, total: 52, sobre: 22 });
    expect(r.barra!.tramos.reduce((n, x) => n + x.n, 0)).toBe(52);
  });

  it("sin sobreocupación, la barra dice las camas libres y nada va en rojo de más", () => {
    const { r } = armar(10);
    expect(r.barra!.tramos.find((x) => x.clave === "libres")!.n).toBe(20);
    expect(r.cifras.find((c) => c.clave === "sobreocupacion")!.alerta).toBe(false);
    expect(r.cifras.find((c) => c.clave === "carga-real")!.alerta).toBe(false);
  });
});

describe("movimiento", () => {
  it("ingresos de ayer y hoy (Hoy en el piso), altas y defunciones de ayer (0596)", () => {
    const { r, p } = armar(52);
    expect(cifraDe(r, "ingresos-ayer")).toBe(String(p.hoy.guardia_anterior!.ingresos.total));
    expect(cifraDe(r, "ingresos-hoy")).toBe(String(p.hoy.ingresos.total));
    expect(cifraDe(r, "altas-ayer")).toBe("5");
    expect(cifraDe(r, "defunciones-ayer")).toBe("0");
  });

  it("altas proyectadas = Por egresar; de alta en cama = altas detenidas con su causa", () => {
    const { r, p } = armar(52);
    expect(renglon(r, "altas-proyectadas").camas.map((c) => c.cama)).toEqual(
      ordenCamas(p.hoy.salidas.por_egresar.map((x) => ({ cama: x.cama! }))).map((c) => c.cama),
    );
    const enCama = renglon(r, "de-alta-en-cama");
    expect(enCama.cifra).toBe(String(p.hoy.salidas.altas_detenidas.length));
    expect(enCama.camas.some((c) => c.detalle === "espera familiar")).toBe(true);
  });

  it("balance de camas = por liberar − los que esperan cama, con signo", () => {
    const { r, p } = armar(52);
    const t = armarTablero(p.hoy, p.censo, [], new Map());
    const liberar = p.hoy.salidas.por_egresar.length + p.hoy.salidas.altas_detenidas.length;
    const b = renglon(r, "balance");
    expect(b.cifra).toBe(conSigno(liberar - t.espera.total));
    expect(b.total).toBe(true);
    expect(b.alerta).toBe(liberar - t.espera.total < 0);
  });

  it("los otros egresos de ayer solo salen si los hay", () => {
    const p = pisoDePrueba(5);
    const sin = armarReporteDelPiso({ ...p, servicio: "Ortopedia" });
    expect(cifraDe(sin, "otros-egresos-ayer")).toBeNull();
    const con = armarReporteDelPiso({
      ...p,
      movimiento: {
        ...p.movimiento,
        ayer: { ...p.movimiento.ayer, traslados: 1, cambio_servicio: 2 },
      },
      servicio: "Ortopedia",
    });
    expect(cifraDe(con, "otros-egresos-ayer")).toBe("3");
    expect(renglon(con, "otros-egresos-ayer").texto).toBe("1 traslado · 2 pasaron a otro servicio");
  });
});

describe("decisiones del 6 dic", () => {
  it("«Esperan envío a otra unidad»: los que tienen el pendiente abierto, con sus camas", () => {
    const { r, p } = armar(52);
    const x = renglon(r, "espera-envio");
    expect(x.concepto).toBe("Esperan envío a otra unidad");
    expect(Number(x.cifra)).toBe(
      p.censo.pacientes.filter((f) =>
        f.pendientes.some((y) => y.tipo === "otra_unidad" || y.tipo === "envio_tercer_nivel"),
      ).length,
    );
    expect(x.camas.length).toBe(Number(x.cifra));
    expect(cifraDe(r, "espera-traslado")).toBeNull();
  });

  it("altas voluntarias de ayer, aparte de las altas", () => {
    const p = pisoDePrueba(5);
    const r = armarReporteDelPiso({
      ...p,
      movimiento: {
        ...p.movimiento,
        ayer: { ...p.movimiento.ayer, altas: 2, altas_voluntarias: 1 },
      },
      servicio: "Ortopedia",
    });
    expect(cifraDe(r, "altas-ayer")).toBe("2");
    expect(cifraDe(r, "altas-voluntarias-ayer")).toBe("1");
    const columnas = r.secciones.find((x) => x.clave === "movimiento")!.columnas!;
    expect(columnas.map((c) => c.concepto)).toEqual([
      "Ingresos de ayer",
      "Ingresos de hoy",
      "Altas de ayer",
      "Voluntarias de ayer",
      "Defunciones de ayer",
    ]);
    expect(cifraDe(armar(5).r, "altas-voluntarias-ayer")).toBe("0");
  });

  it("estancia promedio de los internados hoy", () => {
    const { r, p } = armar(52);
    const prom =
      p.censo.pacientes.reduce((n, f) => n + f.dias_estancia, 0) / p.censo.pacientes.length;
    const s = r.secciones.find((x) => x.clave === "estancia")!;
    expect(s.nota).toBe(
      `corte del servicio: más de 7 días · promedio: ${unDecimal(prom)} días (52 internados)`,
    );
  });

  it("pendientes que se repiten: las que no se hicieron en su último periodo, con camas", () => {
    const { r, p } = armar(52);
    const s = r.secciones.find((x) => x.clave === "series")!;
    expect(s.titulo).toBe("Pendientes que se repiten");
    const vivas = p.movimiento.series!;
    const sin = vivas.filter((x) => x.seguidas > 0);
    expect(s.nota).toBe(
      `${vivas.length} series activas · ${vivas.reduce((n, x) => n + x.omisiones, 0)} omisiones en total`,
    );
    const x = renglon(r, "series-sin-hacer");
    expect(x.cifra).toBe(String(sin.length));
    expect(x.camas.length).toBe(sin.length);
    expect(x.camas.every((c) => c.detalle === "2 seguidas")).toBe(true);
    // Sin series: lo dice, sin camas.
    const nada = armarReporteDelPiso({
      ...p,
      movimiento: { ...p.movimiento, series: [] },
      servicio: "Ortopedia",
    });
    expect(nada.secciones.find((y) => y.clave === "series")!.nota).toBe("ninguna serie activa");
    expect(renglon(nada, "series-sin-hacer").texto).toBe("ninguna");
  });

  it("las series se juntan por cama y no cuentan pacientes fuera del censo", () => {
    const camas = new Map([
      ["e1", "305"],
      ["e2", "espera cama"],
    ]);
    const r = seriesDelReporte(
      [
        { estancia_id: "e1", omisiones: 3, seguidas: 3 },
        { estancia_id: "e1", omisiones: 1, seguidas: 1 },
        { estancia_id: "e2", omisiones: 1, seguidas: 0 },
        { estancia_id: "fuera", omisiones: 9, seguidas: 9 },
      ],
      camas,
    );
    expect(r).toEqual({
      vivas: 3,
      omisiones: 5,
      sinHacer: 2,
      camas: [{ cama: "305", detalle: "2 series, 3 seguidas" }],
    });
  });
});

describe("sin nombres: puras camas", () => {
  it("ningún nombre de paciente ni de médico en el reporte", () => {
    const { r } = armar(120);
    const texto = JSON.stringify(r);
    expect(texto).not.toMatch(/Paciente Prueba/);
    expect(texto).not.toMatch(/Dr\. Prueba Uno/);
    expect(texto).not.toMatch(/Medicina interna/); // el servicio del manejo conjunto tampoco
    // La firma sí: es quien entrega el reporte.
    expect(r.firma).toEqual({
      nombre: "Dr. Jefe de Prueba",
      cargo: "Jefe del servicio de Traumatología y Ortopedia",
    });
  });

  it("el suplente firma como encargado de la jefatura", () => {
    const p = pisoDePrueba(3);
    const r = armarReporteDelPiso({
      ...p,
      movimiento: { ...p.movimiento, firma: { nombre: "Dra. Suplente", suplente: true } },
      servicio: "Ortopedia",
    });
    expect(r.firma.cargo).toBe("Encargado de la jefatura del servicio de Ortopedia");
  });
});

describe("reglas pequeñas", () => {
  it("orden natural de camas, sin cama al final", () => {
    expect(
      ordenCamas([{ cama: "1010" }, { cama: "espera cama" }, { cama: "104" }, { cama: "B-2" }]).map(
        (c) => c.cama,
      ),
    ).toEqual(["104", "1010", "B-2", "espera cama"]);
  });
  it("estancia prolongada con el umbral del servicio", () => {
    expect(rangosEstancia(7)).toEqual({ desde: 8, hasta: 14 });
    expect(rangosEstancia(10)).toEqual({ desde: 11, hasta: 20 });
    expect(rangosEstancia(0)).toEqual({ desde: 8, hasta: 14 });
  });
  it("estancia: los de más de 14 días van en rojo, con sus días", () => {
    const { r, p } = armar(52);
    const larga = renglon(r, "estancia-larga");
    expect(Number(larga.cifra)).toBe(p.censo.pacientes.filter((x) => x.dias_estancia > 14).length);
    expect(larga.alerta).toBe(true);
    expect(larga.camas.every((c) => Number(c.detalle) > 14)).toBe(true);
  });
  it("textos", () => {
    expect(textoHoras(31)).toBe("31 h");
    expect(textoHoras(50)).toBe("2 días");
    expect(unDecimal(6.44)).toBe("6.4");
    expect(unDecimal(6)).toBe("6");
    expect(conSigno(2)).toBe("+2");
    expect(conSigno(-3)).toBe("−3");
  });
  it("envío a otra unidad y material salen de su fuente", () => {
    const base = { pendientes: [], envio_tercer_nivel: null, programar: null } as never;
    expect(esperaEnvio(base)).toBe(false);
    expect(esperaEnvio({ pendientes: [{ tipo: "envio_tercer_nivel" }] } as never)).toBe(true);
    expect(esperaEnvio({ pendientes: [{ tipo: "otra_unidad" }] } as never)).toBe(true);
    // Ángel, 6 dic: no es «espera ambulancia para irse de alta»; solo el envío a otra unidad.
    expect(esperaEnvio({ pendientes: [{ tipo: "solicitar_ambulancia" }] } as never)).toBe(false);
    expect(esperaMaterial(base)).toBe(false);
    expect(
      esperaMaterial({
        pendientes: [],
        programar: { detenciones: [{ motivo: "material" }] },
      } as never),
    ).toBe(true);
  });
});
