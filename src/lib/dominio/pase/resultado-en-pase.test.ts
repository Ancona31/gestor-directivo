import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import { leerLecturaPase, ultimosDe } from "./pase";

const AHORA = "2026-12-03T15:00:00Z"; // 09:00 en la zona de prueba

describe("«Lo último» con el resultado (t1)", () => {
  const hb = {
    estancia_id: "e",
    en: "2026-12-03T14:00:00Z",
    clase: "pendiente" as const,
    tipo: "hb_posquirurgica" as const,
    descripcion: null,
    decision: null,
    por: "Dra. Pech",
  };

  it("dice el valor capturado; sin resultado, lo dice; las lecturas de antes no cambian", () => {
    const valores = [{ clave: "hb", valor: 9.1, fuera: true, anulado: false }];
    const resultado = {
      labs: [{ bateria_id: "b", tomado_en: "2026-12-03T13:00:00Z", valores, otros: [] }],
    };
    expect(ultimosDe([{ ...hb, resultado }], "e", AHORA, ZONA_HORARIA)).toEqual([
      "Hoy 08:00 · Hb posquirúrgica · hecho · Hb 9.1 g/dL · Dra. Pech",
    ]);
    expect(ultimosDe([{ ...hb, resultado: {} }], "e", AHORA, ZONA_HORARIA)[0]).toContain(
      "Completado sin resultado capturado",
    );
    expect(ultimosDe([hb], "e", AHORA, ZONA_HORARIA)[0]).toBe(
      "Hoy 08:00 · Hb posquirúrgica · hecho · Dra. Pech",
    );
  });

  it("la lectura lo conserva solo en los pendientes", () => {
    const l = leerLecturaPase({
      ultimos: [
        { ...hb, resultado: { nota: "Folio 1025" } },
        { ...hb, en: "2026-12-03T13:00:00Z", clase: "visto", resultado: null },
      ],
    });
    expect(l.ultimos[0].resultado).toEqual({ nota: "Folio 1025" });
    expect("resultado" in l.ultimos[1]).toBe(false);
    expect(ultimosDe(l.ultimos, "e", AHORA, ZONA_HORARIA)[0]).toContain("Folio 1025");
  });
});
