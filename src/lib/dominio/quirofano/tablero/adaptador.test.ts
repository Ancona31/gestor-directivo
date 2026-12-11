import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "../../fechas";
import { TURNOS_DE_FABRICA } from "../tiempo";
import { adaptarTablero, type CirugiaBd, type PacientePisoBd, type TableroBd } from "./adaptador";
import { claveTramo, evaluarSoltar, tramosDelDia, ventanaEnSala } from "./ocupacion";

const S1 = "11111111-1111-1111-1111-111111111111";
const S2 = "22222222-2222-2222-2222-222222222222";

const cirugia = (o: Partial<CirugiaBd> = {}): CirugiaBd => ({
  id: "p1",
  cirugia_id: "c1",
  version: 3,
  sala_id: S1,
  sala: "Sala 1",
  sala_propia: true,
  fecha: "2026-12-15",
  turno: "matutino",
  inicio: "2026-12-15T14:00:00Z",
  fin: "2026-12-15T16:00:00Z",
  inicio_min: 480,
  duracion_min: 120,
  estado: "programada",
  origen: "piso",
  estancia_id: "e1",
  paciente: "Paciente Prueba Uno",
  nss: "9000000045",
  agregado: "1M1980OR",
  edad: 46,
  diagnostico: "Fractura de cadera",
  diagnostico_cie10: "S72.0",
  procedimiento: "Hemiartroplastia",
  procedimiento_cie9: "81.52",
  cirujano_id: "m1",
  cirujano: "Dr. Prueba Uno",
  cama: "201",
  dias_estancia: 3,
  mandada_por: null,
  material: { nombre: "DHS", estado: "confirmado", detalle: "Confirmado el 12/12 10:00" },
  sangre: { paquetes: 2, tipo: "O-" },
  notas: null,
  nombre: "15 de diciembre, turno matutino, primera hora",
  ultimo_lote: null,
  ...o,
});

const tablero = (o: Partial<TableroBd> = {}): TableroBd => ({
  hoy: "2026-12-11",
  zona: ZONA_HORARIA,
  desde: "2026-12-07",
  hasta: "2027-02-07",
  servicio: "Ortopedia",
  servicio_hospital: { id: "h1", abreviatura: "ORT", color: 0 },
  estrenado: true,
  puede_programar: true,
  preparacion_min: 45,
  turnos: [...TURNOS_DE_FABRICA],
  salas: [
    {
      id: S1,
      nombre: "Sala 1",
      orden: 1,
      turnos: ["matutino", "vespertino", "nocturno"],
      fin_de_semana: true,
    },
  ],
  tramos: [
    { sala_id: S1, fecha: "2026-12-15", turno: "matutino" },
    { sala_id: S1, fecha: "2026-12-15", turno: "vespertino" },
  ],
  cerrados: { "2026-12-20": "Fumigación" },
  festivos: { "2026-12-25": "Navidad" },
  cirugias: [
    cirugia(),
    cirugia({ id: "p2", sala_id: S2, sala: "Sala 5", sala_propia: false, estado: "propuesta" }),
  ],
  cirujanos: [
    { id: "m0", nombre: "Jefe Prueba" },
    { id: "m1", nombre: "Dr. Prueba Uno" },
  ],
  ausencias: [{ personal_id: "m1", desde: "2026-12-14", hasta: "2026-12-18", tipo: "vacaciones" }],
  ...o,
});

const piso = (o: Partial<PacientePisoBd> = {}): PacientePisoBd => ({
  estancia_id: "e2",
  cirugia_id: null,
  version: 4,
  paciente: "Paciente Prueba Dos",
  nss: "9000000052",
  agregado: "1F1950OR",
  edad: 76,
  cama: "204",
  dias_estancia: 5,
  ingreso_en: "2026-12-06T10:00:00Z",
  reloj: { nombre: "Cadera", horas: 30.5, horas_amarillo: 24, horas_rojo: 48 },
  diagnostico: "Fractura de cadera",
  diagnostico_cie10: "S72.0",
  procedimiento: "",
  procedimiento_cie9: "",
  tratante_id: "m1",
  tratante: "Dr. Prueba Uno",
  material: {
    requiere: true,
    solicitado: true,
    nombre: "DHS",
    estado: "solicitado",
    en: "2026-12-10T15:00:00Z",
    por: "Residente Seis",
  },
  sangre: null,
  tipo_sangre: "A+",
  avisos: ["Plaquetas 132 mil, menor de 150 mil"],
  sin_protocolo: null,
  detenido: null,
  posicion: null,
  ...o,
});

describe("adaptarTablero", () => {
  it("convierte el contexto: tramos del servicio, cerrados, festivos y ausencias", () => {
    const a = adaptarTablero(tablero(), [], []);
    expect(a.contexto.hoy).toBe("2026-12-11");
    expect(a.contexto.tramos?.has(claveTramo(S1, "2026-12-15", "matutino"))).toBe(true);
    expect(a.contexto.tramos?.has(claveTramo(S1, "2026-12-15", "nocturno"))).toBe(false);
    expect(a.contexto.sinQuirofano).toEqual({ "2026-12-20": "Fumigación" });
    expect(a.contexto.festivos["2026-12-25"]).toBe("Navidad");
    expect(a.contexto.cirujanos).toEqual(["Jefe Prueba", "Dr. Prueba Uno"]);
    expect(a.contexto.ausenciaDe?.("Dr. Prueba Uno", "2026-12-15")).toBe(
      "Está de vacaciones ese día",
    );
    expect(a.contexto.ausenciaDe?.("Dr. Prueba Uno", "2026-12-19")).toBeNull();
    expect(a.contexto.ausenciaDe?.("Jefe Prueba", "2026-12-15")).toBeNull();
    expect(a.cirujanoId("Dr. Prueba Uno")).toBe("m1");
    expect(a.cirujanoId("Nadie")).toBeNull();
  });

  it("las cirugías de sala colegiada van aparte (sin sala del servicio)", () => {
    const a = adaptarTablero(tablero(), [], []);
    const [propia, colegiada] = a.cirugias;
    expect(propia.salaId).toBe(S1);
    expect(propia.material).toEqual({
      nombre: "DHS",
      estado: "confirmado",
      detalle: "Confirmado el 12/12 10:00",
    });
    expect(propia.sangre).toEqual({ paquetes: 2, tipo: "O-" });
    expect(propia.version).toBe(3);
    expect(colegiada.salaId).toBeNull();
    expect(colegiada.salaColegiada).toBe("Sala 5");
    expect(colegiada.estado).toBe("propuesta");
  });

  it("la cola de Piso: material, reloj, avisos, tipo de sangre del expediente, sin protocolo y detenidos", () => {
    const a = adaptarTablero(
      tablero(),
      [
        piso(),
        piso({
          estancia_id: "e3",
          material: {
            requiere: true,
            solicitado: false,
            nombre: "Material a medida",
            estado: "solicitado",
          },
          detenido: { titulo: "Falta pedir el material", detalle: "Pídelo", por_material: true },
          tipo_sangre: null,
          reloj: null,
          sin_protocolo: {
            motivo: "Urgencia",
            quien: "Jefe Prueba",
            cuando: "2026-12-10T12:00:00Z",
            falta: ["Falta VPA"],
          },
          posicion: 1,
        }),
      ],
      [],
    );
    const [p2, p3] = a.colas.piso;
    expect(p2.id).toBe("e2");
    expect(p2.cirujano).toBe("Dr. Prueba Uno");
    expect(p2.relojCaderaHoras).toBe(30.5);
    expect(p2.material?.estado).toBe("solicitado");
    expect(p2.material?.detalle).toContain("Lo pidió Residente Seis");
    expect(p2.requiereMaterial).toBe(false);
    expect(p2.tipoSangreExpediente).toBe("A+");
    expect(p2.avisos).toEqual(["Plaquetas 132 mil, menor de 150 mil"]);
    expect(p3.requiereMaterial).toBe(true);
    expect(p3.material).toBeNull();
    expect(p3.detenido).toEqual({
      titulo: "Falta pedir el material",
      detalle: "Pídelo",
      porMaterial: true,
    });
    expect(p3.sinProtocolo?.falta).toEqual(["Falta VPA"]);
    expect(a.referencias.get("e3")).toEqual({
      origen: "piso",
      estanciaId: "e3",
      sinProtocolo: true,
    });
    expect(a.acomodo.piso).toEqual(["e3"]);
    expect(a.acomodo.externa).toBeNull();
    expect(a.colas.suspendidas).toEqual([]);
  });

  it("la cola de consulta externa usa el id de la cirugía", () => {
    const a = adaptarTablero(
      tablero(),
      [],
      [
        {
          cirugia_id: "c9",
          paciente: "Externa Prueba",
          incapacidad: { tipo: "RT", inicio: "2026-08-01" },
          posicion: 2,
        },
      ],
    );
    expect(a.colas.externa[0].id).toBe("c9");
    expect(a.colas.externa[0].incapacidad).toEqual({ tipo: "RT", inicio: "2026-08-01" });
    expect(a.referencias.get("c9")).toEqual({ origen: "externa", cirugiaId: "c9" });
    expect(a.acomodo.externa).toEqual(["c9"]);
  });
});

describe("tramos de la base en el tablero", () => {
  const a = adaptarTablero(tablero(), [], []);
  const sala = a.salas[0];

  it("solo los tramos del servicio tienen ventana", () => {
    expect(ventanaEnSala(a.contexto, sala, "2026-12-15", "matutino")).not.toBeNull();
    expect(ventanaEnSala(a.contexto, sala, "2026-12-15", "nocturno")).toBeNull();
    expect(ventanaEnSala(a.contexto, sala, "2026-12-16", "matutino")).toBeNull();
    expect(tramosDelDia(a.contexto, a.salas, "2026-12-15").map((t) => t.turno)).toEqual([
      "matutino",
      "vespertino",
    ]);
  });

  it("sin tramos (la muestra) vale lo que dice la sala", () => {
    const { tramos: _sinTramos, ...ctx } = a.contexto;
    void _sinTramos;
    expect(ventanaEnSala(ctx, sala, "2026-12-16", "nocturno")).not.toBeNull();
  });

  it("no se suelta en un turno que no es del servicio", () => {
    const r = evaluarSoltar(
      a.contexto,
      a.salas,
      a.cirugias,
      { tipo: "hueco", fecha: "2026-12-15", salaId: S1, turno: "nocturno", inicioMin: 1260 },
      { tipo: "paciente" },
      () => "",
    );
    expect(r.ok).toBe(false);
  });
});
