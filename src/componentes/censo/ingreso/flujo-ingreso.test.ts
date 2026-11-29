import { describe, expect, it } from "vitest";
import {
  datosEnBlanco,
  estadoPrevisto,
  faltaDelProtocolo,
  pasosIngreso,
  pasosProtocolo,
  pendientesPrevistos,
  planDeIngreso,
  protocoloEnBlanco,
  type DatosEmbudoIngreso,
} from "./flujo-ingreso";

const ctx = {
  siguienteRol: { id: "m1", nombre: "Dr. Prueba Uno" },
  yo: { id: "r1", nombre: "Residente", esMedico: false },
};
const base = (
  via: Parameters<typeof datosEnBlanco>[0],
  extra: Partial<DatosEmbudoIngreso> = {},
) => ({
  ...datosEnBlanco(via, ctx, new Date("2026-11-29T15:00:00Z")),
  nombre: "Paciente Prueba 20",
  nss: "9900000012",
  agregado: "2F1990OR",
  dx: { cie10: "S72.0", texto: "Fractura del cuello del fémur", admiteLado: true, mayor: true },
  lado: "derecho" as const,
  ...extra,
});

describe("pasos del ingreso", () => {
  it("el protocolo se pregunta en todas las vías menos en el posquirúrgico", () => {
    for (const via of ["urgencias", "otro_servicio", "consulta_externa"] as const)
      expect(pasosIngreso(base(via))).toContain("preq");
    expect(pasosIngreso(base("posquirurgico"))).not.toContain("preq");
  });
  it("«¿En qué servicio?» solo en de otro servicio, y ahí no hay cama del piso", () => {
    expect(pasosIngreso(base("otro_servicio"))).toEqual(
      expect.arrayContaining(["servicio", "camaOtro", "motivoOtro"]),
    );
    expect(pasosIngreso(base("otro_servicio"))).not.toContain("cama");
    expect(pasosIngreso(base("urgencias"))).not.toContain("servicio");
  });
  it("sin protocolo no hay laboratorios ni valoraciones; con suplencia se pregunta el titular", () => {
    expect(pasosIngreso(base("urgencias", { preq: "no" }))).not.toContain("labs");
    expect(pasosIngreso(base("posquirurgico", { suplido: true }))).toContain("titular");
  });
  it("TSH solo con tiroides; Hb posquirúrgica por cirugía mayor o sangrado > 100 ml", () => {
    expect(pasosIngreso(base("urgencias", { labsModo: "capt", cronicas: ["tiroides"] }))).toContain(
      "tsh",
    );
    expect(pasosIngreso(base("urgencias", { labsModo: "capt", cronicas: [] }))).not.toContain(
      "tsh",
    );
    const posqx = base("posquirurgico", {
      cirugia: "c1",
      cirugiaInfo: { procedimiento: null, fin: null, sangradoMl: 90, mayor: false },
      dx: { cie10: "S52.5", texto: "Radio", admiteLado: true, mayor: false },
    });
    expect(pasosIngreso(posqx)).not.toContain("hbpq");
    expect(
      pasosIngreso({ ...posqx, cirugiaInfo: { ...posqx.cirugiaInfo!, sangradoMl: 150 } }),
    ).toContain("hbpq");
  });
});

describe("previsión y plan", () => {
  it("sin protocolo: En evolución · manejo médico y ningún pendiente de protocolo", () => {
    const d = base("consulta_externa", { preq: "no", cronicas: [], alergias: [], anticoag: "no" });
    expect(estadoPrevisto(d).titulo).toBe("Entrará como: En evolución · manejo médico");
    expect(pendientesPrevistos(d)).toEqual([]);
  });
  it("glucosa > 200 pone el semáforo en rojo; TSH entre 4.5 y 10 solo amarillo", () => {
    const d = base("urgencias", {
      preq: "si",
      cronicas: ["diabetes"],
      labsModo: "capt",
      labs: { hb: 13, tp: 12, plaquetas: 250, glucosa: 245 },
    });
    expect(estadoPrevisto(d).color).toBe("rojo");
    const t = base("urgencias", {
      preq: "si",
      cronicas: ["tiroides"],
      labsModo: "capt",
      labs: { hb: 13, tp: 12, plaquetas: 250, tsh: 6 },
      estudios: ["ecg", "tele"],
      vpo: "apto",
      vpa: "apto",
    });
    expect(estadoPrevisto(t).color).toBe("amarillo");
    expect(estadoPrevisto({ ...t, labs: { ...t.labs, tsh: 2 } }).color).toBe("verde");
  });
  it("lo saltado queda sin mandar (la base lo vuelve «preguntar …») y las plaquetas van en unidades", () => {
    const d = base("urgencias", {
      preq: "si",
      labsModo: "capt",
      labs: { hb: 9.4, tp: 12, plaquetas: 182 },
    });
    const { ingreso } = planDeIngreso(d);
    expect(ingreso.comorbilidades).toBeUndefined();
    expect(ingreso.alergias).toBeUndefined();
    expect(ingreso.anticoagulante).toBeUndefined();
    expect(ingreso.labs?.plaquetas).toBe(182000);
    expect(ingreso.protocolo).toEqual(["labs"]);
    expect(ingreso.lado).toBe("derecho");
  });
  it("posquirúrgico con suplencia manda al titular y la salida va después", () => {
    const d = base("posquirurgico", {
      cirugia: "c1",
      suplido: true,
      titular: { id: "m2", nombre: "Dr. Dos" },
      cirujano: { id: "m3", nombre: "Dr. Tres" },
      salida: "en_evolucion",
      motivoEvol: "Se agravó",
      labEsp: [],
    });
    const p = planDeIngreso(d);
    expect(p.ingreso.medicoTratanteId).toBe("m2");
    expect(p.ingreso.suplencia).toBe(true);
    expect(p.ingreso.requiereProtocolo).toBeUndefined();
    expect(p.despues).toContainEqual({
      tipo: "salida",
      salida: "en_evolucion",
      motivo: "Se agravó",
      cirugiaId: "c1",
    });
  });
  it("de otro servicio con motivo: a cargo; sin motivo: pendiente para anotarlo", () => {
    expect(
      planDeIngreso(base("otro_servicio", { motivoOtro: "Sepsis", servicio: "Medicina Interna" }))
        .despues,
    ).toContainEqual({ tipo: "a_cargo", motivo: "Sepsis", servicio: "Medicina Interna" });
    expect(planDeIngreso(base("otro_servicio")).ingreso.viaDetalle).toBe(
      "Otro servicio · cama sin anotar",
    );
  });
});

describe("completar protocolo", () => {
  it("recorre solo lo que falta", () => {
    const f = faltaDelProtocolo({
      labs: { hb: { valor: 12 }, glucosa: { valor: 214 } },
      comorbilidades: ["diabetes", "tiroides"],
      pendientes: [{ tipo: "ecg" }, { tipo: "vpo" }],
    });
    expect(f).toEqual({
      labs: ["tp", "plaquetas", "tsh"],
      ecg: true,
      tele: false,
      vpo: true,
      vpa: false,
    });
    expect(pasosProtocolo(f, protocoloEnBlanco())).toEqual(["pl", "ecg", "vpo", "presumen"]);
    expect(pasosProtocolo(f, { ...protocoloEnBlanco(), labsModo: "capt" })).toEqual([
      "pl",
      "tp",
      "plaquetas",
      "tsh",
      "ecg",
      "vpo",
      "presumen",
    ]);
  });
});
