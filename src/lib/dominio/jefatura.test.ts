import { describe, expect, it } from "vitest";
import {
  errorCamas,
  errorQuirofano,
  errorUmbral,
  leerQuirofano,
  quirofanoParaGuardar,
  UMBRALES_EDITABLES,
  valorUmbral,
} from "./configuracion";
import {
  agregarAlRol,
  diferenciaDias,
  iniciales,
  limpiarNombre,
  listaDias,
  matriculaValida,
  moverEnRol,
  nombreValido,
  normalizarMatricula,
  periodo,
  quitarDelRol,
  siguienteLugarRol,
} from "./plantilla";
import {
  configParaGuardar,
  describirDias,
  describirTurnos,
  errorConfigTurnos,
  leerConfigTurnos,
  TURNOS_INICIALES,
} from "./turnos";

describe("plantilla", () => {
  it("nombre y matrícula con los límites de la base", () => {
    expect(limpiarNombre("  Dr.   Prueba  Uno ")).toBe("Dr. Prueba Uno");
    expect(nombreValido("Al")).toBe(false);
    expect(nombreValido("Ana Prueba")).toBe(true);
    expect(normalizarMatricula("99 001-23")).toBe("9900123");
    expect(matriculaValida("1234")).toBe(false);
    expect(matriculaValida("12345")).toBe(true);
    expect(matriculaValida("1234567890123")).toBe(false);
    expect(matriculaValida("12A45")).toBe(false);
  });

  it("iniciales sin el título", () => {
    expect(iniciales("Dr. Ernesto Prueba Ficticio")).toBe("EF");
    expect(iniciales("Dra. Ana")).toBe("A");
    expect(iniciales("Lic. Pablo Representante Demo")).toBe("PD");
    expect(iniciales("Ing. Rita Ventas")).toBe("RV");
    expect(iniciales("residente prueba")).toBe("RP");
    expect(iniciales("")).toBe("?");
  });

  it("mueve, agrega y quita en el rol sin repetir", () => {
    const rol = ["a", "b", "c"];
    expect(moverEnRol(rol, "b", -1)).toEqual(["b", "a", "c"]);
    expect(moverEnRol(rol, "b", 1)).toEqual(["a", "c", "b"]);
    expect(moverEnRol(rol, "a", -1)).toEqual(rol);
    expect(moverEnRol(rol, "c", 1)).toEqual(rol);
    expect(moverEnRol(rol, "z", 1)).toEqual(rol);
    expect(agregarAlRol(rol, "d")).toEqual(["a", "b", "c", "d"]);
    expect(agregarAlRol(rol, "a")).toEqual(rol);
    expect(quitarDelRol(rol, "b")).toEqual(["a", "c"]);
    expect(siguienteLugarRol([1, 3, null])).toBe(4);
    expect(siguienteLugarRol([])).toBe(1);
  });

  it("periodos y días legibles", () => {
    expect(periodo("2026-12-01", "2026-12-15", 2026)).toBe("del 1 al 15 dic");
    expect(periodo("2026-12-28", "2027-01-03", 2026)).toBe("del 28 dic al 3 ene 2027");
    expect(periodo("2026-12-05", "2026-12-05", 2026)).toBe("solo el 5 dic");
    expect(listaDias([4, 2])).toBe("Mar y Jue");
    expect(listaDias([1, 3, 5])).toBe("Lun, Mié y Vie");
    expect(listaDias([])).toBe("Sin días");
    expect(diferenciaDias([2, 4], [4, 5])).toEqual({ agregar: [5], quitar: [2] });
  });
});

describe("turnos de atención", () => {
  it("valida igual que app.turnos_atencion_validos", () => {
    expect(errorConfigTurnos(TURNOS_INICIALES)).toBeNull();
    expect(errorConfigTurnos({ ...TURNOS_INICIALES, dias: [] })).not.toBeNull();
    expect(errorConfigTurnos({ ...TURNOS_INICIALES, dias: [1, 1] })).not.toBeNull();
    expect(errorConfigTurnos({ ...TURNOS_INICIALES, dias: [0] })).not.toBeNull();
    expect(errorConfigTurnos({ ...TURNOS_INICIALES, abre: "8:00" })).not.toBeNull();
    expect(errorConfigTurnos({ ...TURNOS_INICIALES, abre: "13:00" })).not.toBeNull();
    expect(errorConfigTurnos({ ...TURNOS_INICIALES, cupo: 0 })).not.toBeNull();
    expect(errorConfigTurnos({ ...TURNOS_INICIALES, cupo: 2.5 })).not.toBeNull();
  });

  it("lee lo guardado y tolera {} o basura", () => {
    expect(leerConfigTurnos({})).toBeNull();
    expect(leerConfigTurnos(null)).toBeNull();
    expect(leerConfigTurnos({ dias: [1], abre: "09:00", cierra: "08:00", cupo: 3 })).toBeNull();
    // "24:00" cierra al fin del día (entrevista 4); cruzar la medianoche sigue sin poderse.
    expect(errorConfigTurnos({ dias: [1], abre: "20:00", cierra: "24:00", cupo: 3 })).toBeNull();
    expect(leerConfigTurnos({ dias: [1], abre: "20:00", cierra: "24:00", cupo: 3 })?.cierra).toBe(
      "24:00",
    );
    expect(errorConfigTurnos({ dias: [1], abre: "22:00", cierra: "02:00", cupo: 3 })).toBe(
      "La hora de cierre debe ser después de la de apertura.",
    );
    expect(errorConfigTurnos({ dias: [1], abre: "24:00", cierra: "24:00", cupo: 3 })).toBe(
      "Escribe la hora como 08:00.",
    );
    expect(errorConfigTurnos({ dias: [1], abre: "08:00", cierra: "24:30", cupo: 3 })).toBe(
      "Escribe la hora como 08:00.",
    );
    expect(leerConfigTurnos({ dias: [5, 1], abre: "08:00", cierra: "12:00", cupo: 3 })).toEqual({
      dias: [5, 1],
      abre: "08:00",
      cierra: "12:00",
      cupo: 3,
    });
    expect(
      configParaGuardar({ dias: [5, 1], abre: "08:00", cierra: "12:00", cupo: 3 }).dias,
    ).toEqual([1, 5]);
  });

  it("describe días y horario", () => {
    expect(describirDias([1, 2, 3, 4, 5])).toBe("Lun a vie");
    expect(describirDias([1, 3, 5])).toBe("Lun, mié y vie");
    expect(describirDias([1, 2, 3, 4, 5, 6, 7])).toBe("Todos los días");
    expect(describirDias([2])).toBe("Mar");
    expect(describirTurnos(null)).toBe("Sin turnos");
    expect(describirTurnos(TURNOS_INICIALES)).toBe("Lun a vie · 08:00–12:00 · 20 turnos");
  });
});

describe("configuración del servicio", () => {
  const hb = UMBRALES_EDITABLES.find((u) => u.clave === "hb_minima_cirugia")!;

  it("solo ofrece umbrales que existen en la base de fábrica", () => {
    const claves = UMBRALES_EDITABLES.map((u) => u.clave);
    expect(new Set(claves).size).toBe(claves.length);
    for (const sustituido of [
      "tp_maximo_seg",
      "inr_maximo",
      "ttpa_maximo_seg",
      "plaquetas_minimas",
    ]) {
      expect(claves).not.toContain(sustituido);
    }
  });

  it("valida rango y paso de un umbral", () => {
    expect(errorUmbral(hb, 10)).toBeNull();
    expect(errorUmbral(hb, 10.5)).toBeNull();
    expect(errorUmbral(hb, 10.3)).not.toBeNull();
    expect(errorUmbral(hb, 20)).not.toBeNull();
    expect(errorUmbral(hb, Number.NaN)).not.toBeNull();
    expect(valorUmbral({ hb_minima_cirugia: 10 }, "hb_minima_cirugia")).toBe(10);
    expect(valorUmbral({ hb_minima_cirugia: "10" }, "hb_minima_cirugia")).toBeNull();
  });

  it("camas censables", () => {
    expect(errorCamas(null)).toBeNull();
    expect(errorCamas(24)).toBeNull();
    expect(errorCamas(0)).not.toBeNull();
    expect(errorCamas(2.5)).not.toBeNull();
  });

  it("quirófano: lee la forma de fábrica y conserva claves ajenas al guardar", () => {
    const fabrica = {
      turnos: { matutino: "08:00", vespertino: "14:00" },
      tiempo_muerto_min: 45,
      cirugias_por_turno_sin_aviso: 2,
      otra: true,
    };
    const leida = leerQuirofano(fabrica);
    expect(leida).toEqual({
      matutino: "08:00",
      vespertino: "14:00",
      tiempoMuertoMin: 45,
      cirugiasPorTurno: 2,
    });
    expect(quirofanoParaGuardar(fabrica, { ...leida, tiempoMuertoMin: 30 })).toEqual({
      ...fabrica,
      tiempo_muerto_min: 30,
    });
    expect(errorQuirofano(leida)).toBeNull();
    expect(errorQuirofano({ ...leida, vespertino: "07:00" })).not.toBeNull();
  });
});
