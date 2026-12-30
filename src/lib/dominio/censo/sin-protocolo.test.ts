import { describe, expect, it } from "vitest";
import type { JuicioProtocolo, ProgramarDirecto } from "./fila";
import {
  accionSinProtocolo,
  caminoSinProtocolo,
  gravesSinCubrir,
  leyendaLabsAlterados,
  leyendaProgramarDirecto,
  leyendaSinProtocolo,
  ofrecerSinProtocolo,
  puedeDarDia,
  puedeProgramarSinProtocolo,
} from "./sin-protocolo";

const falta: JuicioProtocolo = {
  listo: false,
  requiere: true,
  motivos: [{ clave: "falta_vpa", nivel: "amarillo", texto: "Falta VPA" }],
};

describe("camino 2: programar sin protocolo (0641)", () => {
  it("solo el jefe y los médicos de base", () => {
    expect(puedeProgramarSinProtocolo("jefe")).toBe(true);
    expect(puedeProgramarSinProtocolo("medico_base")).toBe(true);
    expect(puedeProgramarSinProtocolo("residente")).toBe(false);
    expect(puedeProgramarSinProtocolo(null)).toBe(false);
  });

  it("se ofrece solo si la base dice que algo del protocolo lo detiene", () => {
    expect(ofrecerSinProtocolo(falta, "medico_base")).toBe(true);
    expect(ofrecerSinProtocolo(falta, "residente")).toBe(false);
    expect(ofrecerSinProtocolo({ ...falta, listo: true, motivos: [] }, "jefe")).toBe(false);
    // Lo que detiene a «Programar» o el estado a mano no son del protocolo: no se saltan aquí.
    expect(
      ofrecerSinProtocolo(
        { ...falta, motivos: [{ clave: "detencion", nivel: "amarillo", texto: "Piel" }] },
        "jefe",
      ),
    ).toBe(false);
    expect(ofrecerSinProtocolo({ ...falta, requiere: false }, "jefe")).toBe(false);
  });

  it("la marca: «Sin protocolo completo · motivo · quién»; ya puesta, no se ofrece otra", () => {
    const puesta: JuicioProtocolo = {
      listo: true,
      requiere: true,
      motivos: [],
      sin_protocolo_completo: {
        origen: "excepcion",
        id: "x",
        motivo: "urgencia",
        motivo_texto: "Urgencia",
        nota: null,
        en: "2026-12-06T10:00:00Z",
        por: "Dra. Base",
        puede_deshacer: true,
        faltan: falta.motivos,
      },
    };
    expect(leyendaSinProtocolo(puesta)).toBe("Sin protocolo completo · Urgencia · Dra. Base");
    expect(leyendaSinProtocolo(falta)).toBeNull();
    expect(ofrecerSinProtocolo(puesta, "jefe")).toBe(false);
  });
});

describe("«Programar de todos modos» (0960; Ángel, 11 dic)", () => {
  const hb = { clave: "hb_baja", nivel: "rojo", texto: "Corregir Hb 9.5, menor de 10" };
  const conGrave: JuicioProtocolo = { listo: false, requiere: true, motivos: [hb] };
  it("se ofrece a jefe y base, no al residente, con su nombre", () => {
    expect(gravesSinCubrir(conGrave)).toEqual([hb]);
    expect(ofrecerSinProtocolo(conGrave, "jefe")).toBe(true);
    expect(ofrecerSinProtocolo(conGrave, "medico_base")).toBe(true);
    expect(ofrecerSinProtocolo(conGrave, "residente")).toBe(false);
    expect(accionSinProtocolo(conGrave)).toBe("Programar de todos modos");
    expect(accionSinProtocolo(falta)).toBe("Programar sin protocolo");
  });
  it("aunque ya tenga la marca de 0641, un grave sin cubrir se ofrece", () => {
    const conMarca: JuicioProtocolo = {
      ...conGrave,
      sin_protocolo_completo: {
        origen: "excepcion",
        id: "x",
        motivo: "urgencia",
        motivo_texto: "Urgencia",
        nota: null,
        en: "2026-12-11T10:00:00Z",
        por: "Dra. Base",
        puede_deshacer: true,
        faltan: falta.motivos,
      },
    };
    expect(ofrecerSinProtocolo(conMarca, "jefe")).toBe(true);
  });
  it("la marca puesta lleva el valor", () => {
    const puesta: JuicioProtocolo = {
      listo: true,
      requiere: true,
      motivos: [],
      labs_alterados: {
        origen: "excepcion",
        id: "y",
        motivo: "indicacion",
        motivo_texto: "Indicación de la dirección o del servicio",
        nota: null,
        en: "2026-12-11T10:00:00Z",
        por: "Jefe Prueba",
        puede_deshacer: true,
        registrado: [{ clave: "hb_baja", valor: 9.5, texto: hb.texto }],
        valores: [hb],
      },
    };
    expect(leyendaLabsAlterados(puesta)).toBe(
      "Programar con labs alterados · Corregir Hb 9.5, menor de 10 · Indicación de la dirección o del servicio · Jefe Prueba",
    );
    expect(gravesSinCubrir(puesta)).toEqual([]);
    expect(ofrecerSinProtocolo(puesta, "jefe")).toBe(false);
  });
});

describe("programar sin protocolo, directo a Quirófano (1509)", () => {
  const operado = {
    grave: false,
    estado: "en_evolucion" as const,
    cirugia: { estado: "realizada" as const },
  };
  const directa: ProgramarDirecto = {
    id: "z",
    quien: "Dra. Base",
    cuando: "2026-12-30T10:00:00Z",
    falta: ["Falta VPA"],
    detenido: null,
    programada: false,
    puede_deshacer: true,
  };

  it("el operado en evolución y quien está en protocolo: la advertencia", () => {
    expect(caminoSinProtocolo(operado, "jefe")).toBe("directo");
    expect(caminoSinProtocolo(operado, "medico_base")).toBe("directo");
    expect(
      caminoSinProtocolo({ grave: false, estado: "recien_ingresado", cirugia: null }, "jefe"),
    ).toBe("directo");
  });

  it("grave: su urgencia, esté como esté", () => {
    for (const estado of [
      "recien_ingresado",
      "listo_para_programar",
      "programado",
      "en_evolucion",
      "listo_para_alta",
    ] as const)
      expect(caminoSinProtocolo({ grave: true, estado, cirugia: null }, "medico_base")).toBe(
        "urgencia",
      );
  });

  it("no se ofrece a quien no puede ni donde la base lo rechazaría", () => {
    expect(caminoSinProtocolo(operado, "residente")).toBeNull();
    expect(caminoSinProtocolo({ ...operado, grave: true }, "residente")).toBeNull();
    expect(
      caminoSinProtocolo({ ...operado, cirugia: { estado: "programada" } }, "jefe"),
    ).toBeNull();
    expect(caminoSinProtocolo({ ...operado, estado: "listo_para_programar" }, "jefe")).toBeNull();
    expect(caminoSinProtocolo({ ...operado, programar_directo: directa }, "jefe")).toBeNull();
  });

  it("con la marca puesta: día y sala, salvo grave (solo su urgencia); al dejar de estarlo, vuelve", () => {
    const f = { ...operado, programar_directo: directa };
    expect(puedeDarDia(f, true)).toBe(true);
    expect(puedeDarDia({ ...f, grave: true }, true)).toBe(false);
    expect(caminoSinProtocolo({ ...f, grave: true }, "jefe")).toBe("urgencia");
    expect(puedeDarDia(f, false)).toBe(false);
    expect(puedeDarDia({ ...f, programar_directo: null }, true)).toBe(false);
    expect(puedeDarDia({ ...f, programar_directo: { ...directa, programada: true } }, true)).toBe(
      false,
    );
    expect(puedeDarDia({ ...f, programar_directo: { ...directa, detenido: "Piel" } }, true)).toBe(
      false,
    );
  });

  it("la marca dice quién y si ya está programado", () => {
    expect(leyendaProgramarDirecto({ programar_directo: directa })).toBe(
      "Programar sin protocolo · Dra. Base",
    );
    expect(leyendaProgramarDirecto({ programar_directo: { ...directa, programada: true } })).toBe(
      "Programado sin protocolo · Dra. Base",
    );
    expect(leyendaProgramarDirecto({})).toBeNull();
  });
});
