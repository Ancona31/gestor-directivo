import { describe, expect, it } from "vitest";
import {
  deQuien,
  dondeEsta,
  haceCuanto,
  huella,
  marcaParaTi,
  misAsignadosDesdeBase,
  nuevos,
  porEstancia,
  porMarcarVistos,
  renglon,
  textoAviso,
  tituloFranja,
  type AsignadoAMi,
} from "./asignados";

const AHORA = "2026-12-05T15:00:00.000Z";
const JEFE = { id: "j", nombre: "Jefe Ficticio Pérez", jefe: true };
const CAMARA = { id: "m1", nombre: "Dra. Ana Cámara Ruiz", jefe: false };
const BAEZA = { id: "m2", nombre: "Dr. Luis Baeza Tun", jefe: false };

function a(n: number, por = JEFE, extra: Partial<AsignadoAMi> = {}): AsignadoAMi {
  return {
    pendienteId: `p${n}`,
    estanciaId: `e${n}`,
    tipo: "otro",
    descripcion: `Pendiente ${n}`,
    datos: {},
    paciente: `Paciente Prueba ${n}`,
    cama: `30${n}`,
    espera: null,
    asignadaEn: "2026-12-05T14:55:00.000Z",
    por,
    prioritario: false,
    vistaEn: null,
    ...extra,
  };
}

describe("misAsignadosDesdeBase", () => {
  it("lee la forma de la base y descarta lo que no la tiene", () => {
    const l = misAsignadosDesdeBase([
      {
        pendiente_id: "p1",
        estancia_id: "e1",
        tipo: "otro",
        descripcion: "Llamar a la familia",
        datos: {},
        paciente: "Paciente Uno",
        cama: null,
        espera: { lugar: "urgencias", detalle: null },
        asignada_en: AHORA,
        por: { id: "j", nombre: "Jefe", jefe: true },
        prioritario: true,
        vista_en: "2026-12-05T20:32:00+00:00",
      },
      { pendiente_id: "p2" },
      null,
      "x",
    ]);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({
      pendienteId: "p1",
      prioritario: true,
      por: { jefe: true },
      vistaEn: "2026-12-05T20:32:00+00:00",
    });
    expect(dondeEsta(l[0])).toBe("URG");
    expect(misAsignadosDesdeBase(null)).toEqual([]);
  });
});

describe("textos", () => {
  it("dónde: cama, lugar de espera o sin cama", () => {
    expect(dondeEsta(a(1))).toBe("301");
    expect(dondeEsta({ cama: null, espera: null })).toBe("Sin cama");
  });

  it("de quién, con su artículo", () => {
    expect(deQuien(a(1))).toBe("del jefe");
    expect(deQuien(a(1, CAMARA))).toBe("de la Dra. Cámara");
    expect(deQuien(a(1, BAEZA))).toBe("del Dr. Baeza");
    expect(deQuien(a(1, { id: "r", nombre: "Luis Tun Cauich", jefe: false }))).toBe("de Tun");
  });

  it("título de la franja: de uno solo o de varios", () => {
    expect(tituloFranja([])).toBeNull();
    expect(tituloFranja([a(1)])).toBe("El jefe te asignó un pendiente");
    expect(tituloFranja([a(1), a(2)])).toBe("El jefe te asignó 2 pendientes");
    expect(tituloFranja([a(1, CAMARA)])).toBe("Dra. Cámara te asignó un pendiente");
    expect(tituloFranja([a(1, CAMARA), a(2), a(3), a(4, BAEZA), a(5, BAEZA)])).toBe(
      "Tienes 5 pendientes asignados a ti: 2 del jefe, 2 del Dr. Baeza, 1 de la Dra. Cámara",
    );
  });

  it("el suplente del jefe cuenta como el jefe", () => {
    const suplente = { id: "s", nombre: "Dr. Suplente Ficticio", jefe: true };
    expect(tituloFranja([a(1), a(2, suplente)])).toBe("El jefe te asignó 2 pendientes");
  });

  it("renglón: qué, dónde, quién y hace cuánto", () => {
    expect(renglon(a(1), AHORA)).toEqual({
      titulo: "Pendiente 1 · 301 · Paciente Prueba 1",
      detalle: "Del jefe · hace 5 min",
    });
    expect(renglon(a(1, CAMARA), AHORA).detalle).toBe("De la Dra. Cámara · hace 5 min");
  });

  it("hace cuánto", () => {
    expect(haceCuanto(AHORA, AHORA)).toBe("hace un momento");
    expect(haceCuanto("2026-12-05T12:00:00.000Z", AHORA)).toBe("hace 3 h");
    expect(haceCuanto("2026-12-04T14:00:00.000Z", AHORA)).toBe("hace 1 día");
    expect(haceCuanto("2026-12-02T14:00:00.000Z", AHORA)).toBe("hace 3 días");
  });

  it("aviso de lo nuevo", () => {
    expect(textoAviso([a(1)])).toEqual({
      titulo: "El jefe te asignó un pendiente",
      mensaje: "Pendiente 1 · 301 · Paciente Prueba 1",
    });
    expect(textoAviso([a(1), a(2)]).titulo).toBe("El jefe te asignó 2 pendientes");
    expect(textoAviso([a(1), a(2, CAMARA)])).toEqual({
      titulo: "Te asignaron 2 pendientes",
      mensaje: "Pendiente 1 · 301; Pendiente 2 · 302",
    });
  });

  it("marca del renglón", () => {
    expect(marcaParaTi([])).toBeNull();
    expect(marcaParaTi([a(1)])).toBe("Para ti · del jefe");
    expect(marcaParaTi([a(1, CAMARA)])).toBe("Para ti · Dra. Cámara");
    expect(marcaParaTi([a(1), a(2)])).toBe("2 para ti · del jefe");
    expect(marcaParaTi([a(1), a(2, CAMARA)])).toBe("2 para ti");
  });
});

describe("lo nuevo", () => {
  it("avisa solo lo que no se conocía y nunca un prioritario (ya tiene su hoja)", () => {
    const l = [a(1), a(2), a(3, JEFE, { prioritario: true })];
    expect(nuevos(new Set(["p1"]), l).map((x) => x.pendienteId)).toEqual(["p2"]);
  });

  it("por paciente y huella", () => {
    const l = [a(1), a(2, CAMARA, { estanciaId: "e1" })];
    expect(porEstancia(l).get("e1")).toHaveLength(2);
    expect(huella(l)).toBe(huella([...l].reverse()));
    expect(huella(l)).not.toBe(huella([a(1)]));
  });
});

describe("visto (0602)", () => {
  const U1 = "00000000-0000-4000-8000-000000000001";
  const U2 = "00000000-0000-4000-8000-000000000002";
  it("solo lo que no está visto ni enviado, sin repetir y con ids válidos", () => {
    const l = [
      a(1, JEFE, { pendienteId: U1 }),
      a(2, JEFE, { pendienteId: U1 }),
      a(3, JEFE, { pendienteId: U2, vistaEn: AHORA }),
      a(4),
    ];
    expect(porMarcarVistos(l, new Set())).toEqual([U1]);
    expect(porMarcarVistos(l, new Set([U1]))).toEqual([]);
  });
  it("a lo más 200 por llamada", () => {
    const l = Array.from({ length: 250 }, (_, i) =>
      a(i, JEFE, { pendienteId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}` }),
    );
    expect(porMarcarVistos(l, new Set())).toHaveLength(200);
  });
});
