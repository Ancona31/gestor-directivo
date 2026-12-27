import { describe, expect, it } from "vitest";
import {
  datosDelHorario,
  errorDatosDelServicio,
  escribirDatoDelServicio,
  NOMBRES_DEL_SERVICIO,
  UMBRALES_EDITABLES,
  type DatosDelServicio,
} from "./configuracion";
import { TURNOS_INICIALES } from "./turnos";

describe("los datos de la configuración del servicio", () => {
  it("cada uno se revisa solo", () => {
    const bienes: DatosDelServicio[] = [
      { camas: 25 },
      { camas: null },
      { cupo: 30 },
      { cierra: "24:00" },
      { abre: "13:00" },
      { hb_minima_cirugia: 7.5 },
      datosDelHorario(TURNOS_INICIALES),
      datosDelHorario(null),
    ];
    for (const bien of bienes) expect(errorDatosDelServicio(bien), JSON.stringify(bien)).toBeNull();
    const males: DatosDelServicio[] = [
      { camas: 0 },
      { cupo: 0 },
      { cupo: null, abre: "08:00" },
      { dias: [] },
      { abre: "14:00", cierra: "12:00" },
      { hb_minima_cirugia: 99 },
      { hb_minima_cirugia: null },
      { otra_cosa: 1 },
    ];
    for (const mal of males) expect(errorDatosDelServicio(mal), JSON.stringify(mal)).not.toBeNull();
  });

  it("todos tienen nombre y texto para la tarjeta de choque", () => {
    const datos = [
      "camas",
      ...Object.keys(TURNOS_INICIALES),
      ...UMBRALES_EDITABLES.map((u) => u.clave),
    ];
    for (const dato of datos) expect(NOMBRES_DEL_SERVICIO[dato], dato).toBeDefined();
    expect(escribirDatoDelServicio("camas", 25)).toBe("25");
    expect(escribirDatoDelServicio("camas", null)).toBe("Sin configurar");
    expect(escribirDatoDelServicio("dias", [1, 2, 3])).toBe("Lun a mié");
    expect(escribirDatoDelServicio("cupo", null)).toBe("Turnos apagados");
    expect(escribirDatoDelServicio("hb_minima_cirugia", 7)).toBe("7.0 g/dL");
  });
});
