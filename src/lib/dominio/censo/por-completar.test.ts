import { describe, expect, it } from "vitest";
import { AHORA, filaPrueba } from "./fixtura.test-util";
import {
  avisosDelIngreso,
  enlaceActualizarHoy,
  faltanDelIngreso,
  FALTAS_INGRESO,
  ladoContradice,
  leerRespuestaIngreso,
  listaDeFaltas,
  pasoDeLaTarjeta,
  porCompletarDesdeBase,
  textoPorCompletar,
} from "./por-completar";
import { parrafosEntrega } from "./salidas";
import { siguientePaso } from "./siguiente-paso";

const renglon = (faltan: unknown, id = "e-1") => ({
  estancia_id: id,
  version: 3,
  faltan,
  diagnostico: { cie10: "S52.3", texto: "Fractura en tres partes" },
});

describe("qué falta: lo que dice la base", () => {
  it("en el orden en que se pregunta, sin repetir ni inventar claves", () => {
    const m = porCompletarDesdeBase({
      por_completar: [renglon(["tratante", "lado", "lado", "algo_nuevo"])],
      sin_ingresar: [],
    });
    expect(m.get("e-1")).toEqual({
      estanciaId: "e-1",
      version: 3,
      faltan: ["lado", "tratante"],
      diagnostico: { cie10: "S52.3", texto: "Fractura en tres partes" },
    });
  });

  it("sin Quirófano, vacío o mal formado: nadie tiene la marca", () => {
    for (const x of [
      null,
      undefined,
      "x",
      {},
      { por_completar: null },
      { por_completar: [null, {}, renglon([]), renglon("lado"), renglon(["otra"])] },
    ])
      expect(porCompletarDesdeBase(x).size).toBe(0);
    expect(faltanDelIngreso({})).toEqual([]);
    expect(faltanDelIngreso({ faltan_ingreso: null })).toEqual([]);
  });
});

describe("textos", () => {
  it("singular y plural; nada si no falta nada", () => {
    expect(textoPorCompletar([])).toBeNull();
    expect(textoPorCompletar(["lado"])).toBe("Por completar · falta 1");
    expect(textoPorCompletar(FALTAS_INGRESO)).toBe("Por completar · faltan 6");
    expect(listaDeFaltas(["lado", "cronicas", "tratante"])).toBe(
      "Lado, enfermedades crónicas, médico tratante",
    );
  });

  it("la entrega y el impreso dicen lado y tratante; lo demás ya va entre los pendientes", () => {
    expect(avisosDelIngreso(FALTAS_INGRESO)).toEqual(["Lado por confirmar", "Tratante por elegir"]);
    expect(avisosDelIngreso(["cronicas", "imagen"])).toEqual([]);
    const f = filaPrueba({ faltan_ingreso: ["lado", "alergias", "tratante"] });
    for (const s of ["ingresos", "posoperados", "prealtas"] as const)
      expect(parrafosEntrega(f, s)).toContain("Lado por confirmar. Tratante por elegir.");
    // Grave: sale una vez, caiga o no en otra sección.
    for (const tambien of [undefined, ["ingresos" as const]])
      expect(
        parrafosEntrega({ ...f, grave: true, tambien }, "graves").filter((t) =>
          t.includes("Lado por confirmar"),
        ),
      ).toHaveLength(1);
    expect(parrafosEntrega(filaPrueba(), "ingresos").join(" ")).not.toContain("por elegir");
  });
});

describe("el botón azul de la tarjeta", () => {
  const evolucion = { estado: "en_evolucion" as const, estado_motivo: "Vigilancia posquirúrgica" };
  const boton = (c: Parameters<typeof filaPrueba>[0]) => {
    const f = filaPrueba(c);
    return pasoDeLaTarjeta(f, siguientePaso(f, AHORA));
  };

  it("mientras falten datos, antes que «Actualizar hoy»", () => {
    expect(boton({ ...evolucion, faltan_ingreso: ["lado", "tratante"] })).toEqual({
      accion: "completar_ingreso",
      texto: "Completar ingreso · faltan 2",
      detalle: "Lado, médico tratante",
      accionable: true,
    });
    expect(boton({ ...evolucion, faltan_ingreso: ["imagen"] }).texto).toBe(
      "Completar ingreso · falta 1",
    );
    expect(boton(evolucion).accion).toBe("actualizar_hoy");
    expect(boton({ ...evolucion, faltan_ingreso: [] }).accion).toBe("actualizar_hoy");
  });

  it("el paciente grave conserva su paso de siempre", () => {
    expect(boton({ ...evolucion, grave: true, faltan_ingreso: ["lado"] }).accion).toBe(
      "actualizar_hoy",
    );
  });

  it("enlace «Actualizar hoy»: solo si completar el ingreso le quitó el botón y hoy falta", () => {
    const enlace = (c: Parameters<typeof filaPrueba>[0]) => {
      const f = filaPrueba(c);
      return enlaceActualizarHoy(f, siguientePaso(f, AHORA));
    };
    const falta = { ...evolucion, faltan_ingreso: ["lado" as const] };
    expect(enlace(falta)).toBe(true);
    // Sin faltantes o grave, ya es el botón azul.
    expect(enlace(evolucion)).toBe(false);
    expect(enlace({ ...falta, grave: true })).toBe(false);
    // Ya actualizado hoy, o con otro paso del día.
    const hoy = {
      valor: "sigue_igual" as const,
      texto: null,
      creado_en: AHORA.toISOString(),
      fecha_bitacora: "2026-11-29",
      hoy: true,
    };
    expect(enlace({ ...falta, actualizacion: hoy })).toBe(false);
    expect(enlace({ ...falta, estado: "listo_para_alta" })).toBe(false);
  });

  it("`siguientePaso` no cambia: «Sin actualizar hoy» y el modo siguen contando", () => {
    expect(
      siguientePaso(filaPrueba({ ...evolucion, faltan_ingreso: ["lado"] }), AHORA).accion,
    ).toBe("actualizar_hoy");
  });
});

describe("respuestas de la hoja", () => {
  it("acepta lo que la pantalla ofrece y descarta lo demás", () => {
    const visto = { cie10: "S52.3", texto: "Fractura" };
    expect(leerRespuestaIngreso({ dato: "lado", lado: "no_aplica", visto })).toEqual({
      dato: "lado",
      lado: "no_aplica",
      visto,
    });
    expect(leerRespuestaIngreso({ dato: "cronicas", respuesta: [] })).toEqual({
      dato: "cronicas",
      respuesta: [],
    });
    expect(
      leerRespuestaIngreso({
        dato: "imagen",
        decision: "sin_estudio",
        motivo: "otro",
        texto: "  Se quedó   en su clínica ",
      }),
    ).toEqual({
      dato: "imagen",
      decision: "sin_estudio",
      motivo: "otro",
      texto: "Se quedó en su clínica",
    });
    for (const x of [
      null,
      "lado",
      { dato: "lado" },
      { dato: "lado", lado: "arriba", visto },
      { dato: "alergias", respuesta: "Penicilina" },
      { dato: "imagen", decision: "fotos" },
      { dato: "imagen", decision: "sin_estudio" },
      { dato: "imagen", decision: "sin_estudio", motivo: "otro", texto: "x" },
      { dato: "tratante", medicoId: "1" },
      { dato: "cama", cama: "101" },
    ])
      expect(leerRespuestaIngreso(x)).toBeNull();
  });

  it("no deja dos lados distintos: el del texto se corrige en el diagnóstico", () => {
    expect(ladoContradice("Coxartrosis primaria derecha", "izquierdo")).toMatch(
      /El diagnóstico dice «derecho»\. Si es izquierdo, corrige/,
    );
    expect(ladoContradice("Coxartrosis primaria derecha", "derecho")).toBeNull();
    expect(ladoContradice("Coxartrosis primaria derecha", "no_aplica")).toBeNull();
    expect(ladoContradice("Coxartrosis primaria", "izquierdo")).toBeNull();
  });
});
