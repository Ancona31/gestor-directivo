import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import {
  accionesDe,
  cuandoFue,
  cuantasNuevas,
  etiquetaAccion,
  insigniasDe,
  lineasDeNombres,
  nombreNormalizado,
  nombreTres,
  resumenPrevia,
  textoEstado,
  textoGrupo,
  textoUltimoIngreso,
} from "./accesos-jefatura";

const MERIDA = ZONA_HORARIA;
// 10 dic 2026, 10:42 en Mérida (UTC−6).
const AHORA = new Date("2026-12-10T16:42:00Z");

describe("estado y grupo", () => {
  it("textos de la maqueta", () => {
    expect(textoEstado({ estado: "activo", fin: null }).texto).toBe("Activo");
    expect(textoEstado({ estado: "falta_pin", fin: null }).texto).toBe("Falta crear PIN");
    expect(textoEstado({ estado: "codigo_vencido", fin: null }).texto).toBe("Código vencido");
    expect(textoEstado({ estado: "pin_apagado", fin: null })).toEqual({
      texto: "PIN apagado",
      tono: "rojo",
    });
    expect(textoEstado({ estado: "termina_rotacion", fin: "2027-01-31" }, 2027).texto).toBe(
      "Termina rotación el 31 ene",
    );
  });

  it("un activo sin foto solo dice «Falta su foto»; con otro estado, las dos", () => {
    expect(insigniasDe({ estado: "activo", fin: null, faltaFoto: true })).toEqual([
      { texto: "Falta su foto", tono: "amarillo" },
    ]);
    expect(
      insigniasDe({ estado: "falta_pin", fin: null, faltaFoto: true }).map((i) => i.texto),
    ).toEqual(["Falta crear PIN", "Falta su foto"]);
  });

  it("grupo", () => {
    expect(textoGrupo({ grupo: "medico_base", detalle: null })).toBe("Médico de base");
    expect(textoGrupo({ grupo: "residente", detalle: "R2" })).toBe("Residente R2");
    expect(textoGrupo({ grupo: "colegiada", detalle: "Ortopedia" })).toBe("Colegiada · Ortopedia");
  });
});

describe("último ingreso", () => {
  it("hoy, ayer, hace días y fecha", () => {
    expect(cuandoFue("2026-12-10T14:05:00Z", AHORA, MERIDA)).toBe("Hoy 08:05");
    expect(cuandoFue("2026-12-09T23:00:00Z", AHORA, MERIDA)).toBe("Ayer");
    expect(cuandoFue("2026-12-07T15:00:00Z", AHORA, MERIDA)).toBe("Hace 3 días");
    expect(cuandoFue("2026-11-20T15:00:00Z", AHORA, MERIDA)).toBe("20 nov");
  });

  it("sin ingreso: cómo va la entrega de su código, o una raya", () => {
    const sinIngreso = {
      ultimoIngreso: null,
      estado: "falta_pin" as const,
      codigo: { tipo: "alta" as const, venceEn: "2026-12-17T05:00:00Z" },
      vencioEn: null,
    };
    expect(textoUltimoIngreso({ ...sinIngreso, envio: null }, AHORA, MERIDA)).toBe(
      "Falta entregar su código",
    );
    expect(
      textoUltimoIngreso(
        {
          ...sinIngreso,
          envio: { canal: "telegram", estado: "entregado", en: "2026-12-10T16:42:00Z" },
        },
        AHORA,
        MERIDA,
      ),
    ).toBe("Entregado por Telegram ·\u00a010:42");
    expect(
      textoUltimoIngreso(
        {
          ...sinIngreso,
          envio: { canal: "telegram", estado: "pendiente", en: "2026-12-09T16:42:00Z" },
        },
        AHORA,
        MERIDA,
      ),
    ).toBe("Enviado por Telegram ·\u00a09 dic");
    expect(
      textoUltimoIngreso(
        {
          ...sinIngreso,
          envio: { canal: "telegram", estado: "sin_telegram", en: "2026-12-10T16:42:00Z" },
        },
        AHORA,
        MERIDA,
      ),
    ).toBe("Falta entregar su código");
    expect(
      textoUltimoIngreso(
        {
          ...sinIngreso,
          envio: { canal: "compartido", estado: "compartido", en: "2026-12-10T16:45:00Z" },
        },
        AHORA,
        MERIDA,
      ),
    ).toBe("Lo compartiste tú ·\u00a010:45");
    expect(
      textoUltimoIngreso(
        { ultimoIngreso: null, estado: "falta_pin", codigo: null, vencioEn: null, envio: null },
        AHORA,
        MERIDA,
      ),
    ).toBe("—");
    expect(
      textoUltimoIngreso(
        {
          ultimoIngreso: null,
          estado: "codigo_anulado",
          codigo: null,
          vencioEn: null,
          envio: null,
        },
        AHORA,
        MERIDA,
      ),
    ).toBe("Mándale otro código");
  });

  it("código vencido: «Venció el 5 dic» (maqueta J)", () => {
    expect(
      textoUltimoIngreso(
        {
          ultimoIngreso: null,
          estado: "codigo_vencido",
          codigo: null,
          vencioEn: "2026-12-06T03:00:00Z",
          envio: null,
        },
        AHORA,
        MERIDA,
      ),
    ).toBe("Venció el 5 dic");
  });
});

describe("acciones del «⋯»", () => {
  it("por estado, como la maqueta", () => {
    const base = { codigo: null, equipos: 0, grupo: "residente" as const };
    expect(accionesDe({ ...base, estado: "falta_pin" })).toEqual(["codigo_alta", "telefono"]);
    expect(accionesDe({ ...base, estado: "codigo_vencido" })).toEqual(["codigo_alta", "telefono"]);
    expect(accionesDe({ ...base, estado: "codigo_anulado" })).toEqual(["codigo_alta", "telefono"]);
    expect(accionesDe({ ...base, estado: "pin_apagado" })).toEqual(["codigo_pin", "telefono"]);
    expect(accionesDe({ ...base, estado: "activo", equipos: 2 })).toEqual([
      "codigo_pin",
      "telefono",
      "cerrar_equipos",
      "ver_equipos",
    ]);
    expect(
      accionesDe({
        ...base,
        estado: "termina_rotacion",
        codigo: { tipo: "pin", venceEn: "2026-12-10T17:00:00Z" },
      }),
    ).toEqual(["codigo_pin", "telefono", "fecha_fin", "cerrar_equipos", "anular_codigo"]);
  });

  it("el teléfono, tapado en el menú", () => {
    expect(etiquetaAccion("telefono", { telefonoTapado: "···· 0134" })).toBe("Teléfono: ···· 0134");
    expect(etiquetaAccion("telefono", { telefonoTapado: null })).toBe("Agregar teléfono");
    expect(etiquetaAccion("codigo_alta", { telefonoTapado: null })).toBe(
      "Mandar otro código de alta",
    );
    expect(textoEstado({ estado: "codigo_anulado", fin: null }).texto).toBe(
      "Código anulado: mándale otro",
    );
  });

  it("el proveedor: el mismo menú, más «Cambiar datos» después del teléfono (maqueta 9A)", () => {
    const base = { codigo: null, grupo: "proveedor" as const };
    expect(accionesDe({ ...base, estado: "activo", equipos: 1 })).toEqual([
      "codigo_pin",
      "telefono",
      "cambiar_datos",
      "cerrar_equipos",
      "ver_equipos",
    ]);
    expect(accionesDe({ ...base, estado: "falta_pin", equipos: 0 })).toEqual([
      "codigo_alta",
      "telefono",
      "cambiar_datos",
    ]);
    expect(accionesDe({ ...base, estado: "baja", equipos: 0 })).toEqual([]);
    expect(etiquetaAccion("cambiar_datos", { telefonoTapado: null })).toBe("Cambiar datos");
    expect(textoGrupo({ grupo: "proveedor", detalle: "Osteosíntesis Demo, S.A." })).toBe(
      "Proveedor · Osteosíntesis Demo, S.A.",
    );
  });

  it("la colegiada solo se lista", () => {
    expect(accionesDe({ estado: "activo", codigo: null, equipos: 1, grupo: "colegiada" })).toEqual(
      [],
    );
  });
});

describe("Agregar personas", () => {
  it("renglones limpios, sin vacíos ni repetidos (sin acentos ni mayúsculas)", () => {
    expect(
      lineasDeNombres(
        "Dra. Wendy  Recién Llegada\n\n  dra. wendy recien llegada\r\nDr.\tAlan Nuevo\n",
      ),
    ).toEqual(["Dra. Wendy Recién Llegada", "Dr. Alan Nuevo"]);
  });

  it("cuenta las nuevas frente a la lista que ya está", () => {
    expect(
      cuantasNuevas(["Dra. Laura Boceto Paz", "Dr. Alan", "Al"], ["DRA. LAURA BOCETO PAZ"]),
    ).toBe(1);
    expect(nombreNormalizado("  Óscar   ENSAYO ")).toBe("oscar ensayo");
  });

  it("resumen de la vista previa", () => {
    expect(resumenPrevia(5, "16 dic")).toBe(
      "Se agregarán 5 personas. Cada una recibe un código de un solo uso, válido hasta el 16 dic.",
    );
    expect(resumenPrevia(1, "16 dic")).toMatch(/^Se agregarán 1 persona\./);
    expect(resumenPrevia(0, "16 dic")).toBe("No hay nadie nuevo que agregar.");
  });

  it("nombre corto de tres palabras", () => {
    expect(nombreTres("Dr. Kevin Borrador Lima")).toBe("Dr. Kevin Borrador");
    expect(nombreTres("Dra. María de los Ángeles Fernández de Córdoba Villaseñor")).toBe(
      "Dra. María de los Ángeles",
    );
  });
});
