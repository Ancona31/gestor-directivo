import { describe, expect, it } from "vitest";
import { leerAtencion } from "./atencion";
import {
  avisoSinExpediente,
  casillasDelDia,
  comoVaElDia,
  cuentaDelDia,
  listosSinFecha,
  siguienteDia,
} from "./atencion-dia";
import type { FilaColaExterna } from "./quirofano/solicitud-externa";
import type { PacientePisoBd } from "./quirofano/tablero/adaptador";

const turno = (numero: number, mas = {}) => ({
  ...{ id: `t${numero}`, numero, nombre: "Prueba", corto: "P.", motivo: "otro" },
  ...{ tomado_en: "2026-12-30T14:00:00Z", llamado_en: null, entro_en: null, ...mas },
});
const ya = "2026-12-30T15:00:00Z";
// Miércoles 30 de diciembre de 2026.
const dia = (mas = {}) =>
  leerAtencion({
    hoy: "2026-12-30",
    config: { dias: [1, 2, 3, 4, 5], abre: "08:00", cierra: "11:00", cupo: 20 },
    ...{ cerrados: [], dias: {}, cupo: 20, dados: 7, quedan: 13, abre: false },
    turnos: [turno(4, { llamado_en: ya, entro_en: ya }), turno(5), turno(6), turno(7)],
    pasaron: [turno(1, { entro_en: ya }), turno(2, { entro_en: ya }), turno(3, { llamado_en: ya })],
    ...mas,
  });

describe("turnos de personas sin expediente (1568)", () => {
  it("el aviso cuenta solo los marcados; sin ninguno no sale", () => {
    expect(avisoSinExpediente(dia())).toBeNull();
    expect(avisoSinExpediente(dia({ sin_expediente: ["t6"] }))).toBe(
      "Hay 1 turno de una persona sin expediente aquí",
    );
    expect(avisoSinExpediente(dia({ sin_expediente: ["t6", "t7"] }))).toBe(
      "Hay 2 turnos de personas sin expediente aquí",
    );
  });

  it("el número quitado no se vuelve a dar, aunque sea el último", () => {
    const casillas = casillasDelDia(
      dia({ turnos: [turno(4), turno(5)], dados: 5, quedan: 2, siguiente: 8 }),
    );
    expect(casillas.map((c) => c.numero)).toEqual([1, 2, 3, 4, 5, 8, 9]);
  });
});

describe("los turnos de hoy, para el jefe", () => {
  it("una casilla por turno, en su orden, y después los lugares que quedan", () => {
    const casillas = casillasDelDia(dia());
    expect(casillas.map((c) => c.numero)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(casillas.slice(0, 8).map((c) => c.estado)).toEqual(
      "paso paso no_llego contigo espera espera espera libre".split(" "),
    );
    expect(cuentaDelDia(dia()).map((c) => c.texto)).toEqual([
      "2 ya pasaron",
      "1 no llegó",
      "1 contigo",
      "3 esperan",
      "13 libres",
    ]);
    const muchos = dia({ quedan: 400, cupo: 407 });
    expect(casillasDelDia(muchos)).toHaveLength(60);
    expect(cuentaDelDia(muchos).at(-1)?.texto).toBe("400 libres");
  });

  it("dice cuántos lugares quedan y, si no quedan, por qué y cuántos faltan", () => {
    expect(comoVaElDia(dia())).toEqual({
      ...{ lugares: 13, titulo: "lugares libres de 20", detalle: "Se dan de 8:00 a 11:00." },
    });
    expect(comoVaElDia(dia({ turnos: [], quedan: 1 }))).toEqual({
      lugares: 1,
      titulo: "lugar libre de 20",
      detalle: "Nadie espera. Se dan de 8:00 a 11:00.",
    });
    expect(comoVaElDia(dia({ dados: 20, quedan: 0 }))).toEqual({
      ...{ lugares: null, titulo: "Ya no hay lugares hoy", detalle: "Faltan 3 por pasar." },
    });
    expect(comoVaElDia(dia({ quedan: 0, turnos: [turno(8)] }))).toMatchObject({
      titulo: "La hora de turnos ya pasó",
      detalle: "Falta 1 por pasar.",
    });
    expect(comoVaElDia(dia({ quedan: 0, cupo: 0, dados: 0, turnos: [] }))).toMatchObject({
      titulo: "Hoy no hay turnos",
      detalle: "",
    });
    expect(comoVaElDia(dia({ config: {} })).titulo).toBe("Sin horario de turnos");
  });

  it("el que agregó el jefe va aparte, también después de los que caben", () => {
    const lleno = dia({ quedan: 0, turnos: [turno(20), turno(21, { fuera_de_cupo: true })] });
    expect(casillasDelDia(lleno).at(-1)).toMatchObject({ numero: 21, estado: "extra" });
  });

  it("cuándo son los que siguen, con el límite de ese día", () => {
    expect(siguienteDia(dia())).toBe("Mañana, jueves 31: de 8:00 a 11:00, 20 lugares.");
    expect(siguienteDia(dia({ cerrados: ["2026-12-31"], dias: { "2027-01-01": 1 } }))).toBe(
      "Viernes 1: de 8:00 a 11:00, 1 lugar.",
    );
    expect(siguienteDia(dia({ config: {} }))).toBeNull();
  });

  it("listos y sin fecha: solo a quien no le falta nada y no sale ya arriba", () => {
    const piso = (id: string, mas = {}) =>
      ({
        ...{ estancia_id: id, cirugia_id: null, paciente: id, cama: "7", dias_estancia: 17 },
        ...{ detenido: null, sin_protocolo: null, ...mas },
      }) as unknown as PacientePisoBd;
    const externa = (id: string, mas = {}) =>
      ({
        ...{ id, paciente: id, enviada_el: "2026-12-07", vence_en_dias: 5 },
        ...{ requiere_material: false, material_estado: null, ...mas },
      }) as unknown as FilaColaExterna;
    const pidio = { id: "c", nss: "0", escrito_en: ya, cirugia: { id: "ya sale", faltan: [] } };
    const listos = listosSinFecha(
      [
        piso("p"),
        piso("detenido", { detenido: {} }),
        piso("incompleto", { sin_protocolo: {} }),
        piso("alterados", { labs_alterados: ["Hemoglobina 6"] }),
        piso("ya sale"),
        piso("x", { cirugia_id: "ya sale" }),
      ],
      [
        externa("e"),
        externa("vencido", { vence_en_dias: 0 }),
        externa("sin material", { requiere_material: true }),
        externa("con material", { requiere_material: true, material_estado: "solicitado" }),
        externa("ya sale"),
      ],
      dia({ casa: [pidio] }),
    );
    expect(listos.map((l) => [l.nombre, l.dias, l.de])).toEqual([
      ["con material", 23, "Consulta externa"],
      ["e", 23, "Consulta externa"],
      ["p", 17, "Piso, cama 7"],
    ]);
  });
});
