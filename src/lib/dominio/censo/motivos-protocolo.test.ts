import { describe, expect, it } from "vitest";
import {
  AVISOS_DEL_PROTOCOLO,
  GRAVES_DEL_PROTOCOLO,
  esGraveDelProtocolo,
  accesoMotivoProtocolo,
  conValoracionesQueFaltan,
  faltaEnRenglon,
  sinPrefijoFalta,
  faltaSegunElJuez,
  esValoracionQueFalta,
  servicioQueFalta,
  avisosDelProtocolo,
  esAvisoDelProtocolo,
  leyendaAvisos,
  motivosDelProtocolo,
  motivosFueraDelEmbudo,
  protocoloCompleto,
  sugerenciaReprogramar,
  textoMotivoProtocolo,
} from "./motivos-protocolo";
import { resumenProtocolo } from "../secciones-ficha";
import type { JuicioProtocolo, ProgramarCirugia } from "./fila";
import { lineaProgramar } from "./recomendaciones";

const E = "00000000-0000-0000-0000-000000000640";
const juicio = (...motivos: JuicioProtocolo["motivos"]): JuicioProtocolo => ({
  listo: motivos.length === 0,
  requiere: true,
  motivos,
});

describe("un solo juez del protocolo (0640)", () => {
  it("«completo» solo si la base lo dice; sin juicio, nunca", () => {
    expect(protocoloCompleto(juicio())).toBe(true);
    expect(
      protocoloCompleto(juicio({ clave: "falta_vpa", nivel: "amarillo", texto: "Falta VPA" })),
    ).toBe(false);
    expect(protocoloCompleto(null)).toBe(false);
    expect(protocoloCompleto(undefined)).toBe(false);
  });

  it("cada motivo con su número", () => {
    const labs = {
      hb: { valor: 9.1 },
      tp: { valor: 16 },
      plaquetas: { valor: 100000 },
      glucosa: { valor: 250 },
      tsh: { valor: 12 },
    };
    const t = (clave: string) => textoMotivoProtocolo({ clave, texto: "base" }, labs);
    expect(t("hb_baja")).toBe("Corregir Hb 9.1, menor de 10");
    expect(textoMotivoProtocolo({ clave: "hb_baja", texto: "base" }, { hb: { valor: 7.9 } })).toBe(
      "Corregir Hb 7.9, menor de 10 · anemia severa",
    );
    expect(t("tp_prolongado")).toBe("TP 16 s, mayor de 15 s");
    expect(t("plaquetas_bajas")).toBe("Plaquetas 100 mil, menor de 150 mil");
    expect(t("glucosa_alta")).toBe("Glucosa 250 mg/dL, mayor de 190");
    expect(t("tsh_critica")).toBe("TSH 12, mayor de 10");
    // Sin valor, el texto de la base tal cual.
    expect(textoMotivoProtocolo({ clave: "hb_baja", texto: "Hb menor de 10 g/dL" }, {})).toBe(
      "Hb menor de 10 g/dL",
    );
    expect(t("vpa_no_apto")).toBe("base");
  });

  it("cada motivo con su acceso directo", () => {
    const a = (clave: string, pendiente_id?: string) =>
      accesoMotivoProtocolo({ clave, pendiente_id }, E).href;
    expect(a("hb_baja")).toBe(`/censo/${E}/protocolo?labs=1`);
    expect(a("actualizar_labs")).toBe(`/censo/${E}/protocolo?labs=1`);
    expect(a("labs_vencidos")).toBe(`/censo/${E}/protocolo?labs=1`);
    expect(a("grave")).toBe(`/censo/${E}/grave`);
    expect(a("estado")).toBe(`/censo/${E}/estado`);
    expect(a("vpa_no_apto")).toBe(`/censo?paciente=${E}`);
    expect(a("detencion", "p1")).toBe(`/censo?paciente=${E}&pendiente=p1`);
  });

  it("el resumen del embudo no dice «completo» con lo que la base dice fuera de él", () => {
    const m = motivosDelProtocolo(
      juicio(
        { clave: "hb_baja", nivel: "amarillo", texto: "Hb menor de 10 g/dL" },
        { clave: "detencion", nivel: "rojo", texto: "Piel: escoriación", pendiente_id: "p1" },
        { clave: "actualizar_labs", nivel: "amarillo", texto: "Faltan laboratorios actualizados" },
      ),
      E,
      { hb: { valor: 9.1 } },
    );
    expect(m.map((x) => x.texto)).toEqual([
      "Corregir Hb 9.1, menor de 10",
      "Piel: escoriación",
      "Faltan laboratorios actualizados",
    ]);
    // El semáforo del embudo ya predice la Hb; la detención y los laboratorios abiertos, no.
    expect(motivosFueraDelEmbudo(m, false).map((x) => x.clave)).toEqual([
      "detencion",
      "actualizar_labs",
    ]);
    // Si el embudo pide toma, el laboratorio abierto se resuelve ahí.
    expect(motivosFueraDelEmbudo(m, true).map((x) => x.clave)).toEqual(["detencion"]);
  });

  it("la valoración de otra especialidad (1507): acceso, resumen del embudo y semáforo", () => {
    const falta = {
      clave: "falta_valoracion",
      nivel: "amarillo",
      texto: "Falta valoración de Cardiología",
      pendiente_id: "i1",
    };
    const j = juicio(falta);
    const m = motivosDelProtocolo(j, E, {});
    expect(m[0].acceso).toEqual({
      href: `/censo?paciente=${E}&pendiente=i1`,
      etiqueta: "Ver la interconsulta",
    });
    // El embudo no la captura: su resumen no puede decir «Tiene protocolo completo».
    expect(motivosFueraDelEmbudo(m, true).map((x) => x.texto)).toEqual([falta.texto]);
    expect(servicioQueFalta(falta)).toBe("Cardiología");
    expect(esValoracionQueFalta({ protocolo: j }, "i1")).toBe(true);
    expect(esValoracionQueFalta({ protocolo: j }, "otro")).toBe(false);
    const semaforo = (color: "verde" | "rojo") => ({ color, motivos: [] });
    const con = (color: "verde" | "rojo", protocolo: JuicioProtocolo) =>
      conValoracionesQueFaltan({ semaforo: semaforo(color), protocolo }).semaforo;
    expect(con("verde", j)).toEqual({
      color: "amarillo",
      motivos: [{ clave: falta.clave, nivel: "amarillo", texto: falta.texto }],
    });
    expect(con("rojo", j).color).toBe("rojo");
    expect(con("verde", juicio())).toEqual(semaforo("verde"));
    // La que se dejó pasar con «Sin protocolo completo» sigue faltando: tampoco en verde.
    const pasada = {
      ...juicio(),
      sin_protocolo_completo: { faltan: [falta] },
    } as unknown as JuicioProtocolo;
    expect(con("verde", pasada).color).toBe("amarillo");

    // El encabezado «Protocolo prequirúrgico» no dice «Completo» con una abierta.
    const dice = (estado: string, protocolo: JuicioProtocolo, resuelto?: (id: string) => boolean) =>
      resumenProtocolo([], faltaSegunElJuez({ estado, protocolo }, resuelto));
    expect(dice("recien_ingresado", j)).toBe("Falta 1: Valoración de Cardiología");
    expect(dice("listo_para_programar", pasada)).toBe("Falta 1: Valoración de Cardiología");
    expect(dice("recien_ingresado", j, (id) => id === "i1")).toBe("Completo");
    expect(dice("listo_para_programar", juicio())).toBe("Completo");
    expect(dice("programado", j)).toBe("Completo");
    expect(
      resumenProtocolo(
        [{ tipo: "ecg" }],
        faltaSegunElJuez({ estado: "recien_ingresado", protocolo: j }),
      ),
    ).toBe("Faltan 2: ECG, Valoración de Cardiología");
    // Lo que no es un renglón pendiente se dice como lo dice la base.
    const hb = juicio({ clave: "hb_baja", nivel: "rojo", texto: "Corregir Hb 5, menor de 10" });
    expect(dice("recien_ingresado", hb)).toBe("Corregir Hb 5, menor de 10");
  });

  it("«Falta» se dice una sola vez (1507)", () => {
    const programar = {
      condicion: "le_falta" as const,
      motivos: ["Falta valoración de Cardiología", "Falta la valoración de otro servicio", "VPA"],
      detenciones: [],
    } as unknown as ProgramarCirugia;
    expect(lineaProgramar(programar, "2026-12-30T12:00:00Z")).toBe(
      "Completar protocolo · Falta: valoración de Cardiología, valoración de otro servicio, VPA",
    );
    expect(faltaEnRenglon("Falta valoración de Cardiología")).toBe("Valoración de Cardiología");
    expect(faltaEnRenglon("Corregir Hb 5, menor de 10")).toBe("Corregir Hb 5, menor de 10");
  });

  it("lo que faltaba al programar sin protocolo se lee tras «Le faltaba:» y bajo «Le falta»", () => {
    const valoracion = "No hay valoración para esta cirugía";
    const labs = "Laboratorios de antes de la última cirugía: Hb, TP, plaquetas";
    expect([valoracion, labs, "Falta decir si lleva material"].map(sinPrefijoFalta)).toEqual([
      "valoración para esta cirugía",
      "laboratorios posteriores a la última cirugía (Hb, TP, plaquetas)",
      "decir si lleva material",
    ]);
    expect(faltaEnRenglon(valoracion)).toBe("Valoración para esta cirugía");
    expect(faltaEnRenglon(labs)).toBe(
      "Laboratorios posteriores a la última cirugía (Hb, TP, plaquetas)",
    );
  });

  it("falta y aviso: una sola lista, espejo de app.protocolo_es_aviso", () => {
    // Las analíticas fuera de rango avisan (Ángel, 6 dic); «grave» y «no apto» detienen. La
    // glucosa no operable y la Hb menor de 10 detienen desde el 11 dic (0960).
    expect([...AVISOS_DEL_PROTOCOLO].sort()).toEqual([
      "plaquetas_bajas",
      "tp_prolongado",
      "tsh_baja",
      "tsh_critica",
      "tsh_elevada",
    ]);
    // Lo que falta de verdad sigue faltando.
    for (const c of [
      "grave",
      "vpo_no_apto",
      "vpa_no_apto",
      "falta_vpa",
      "falta_hb",
      "labs_vencidos",
      "actualizar_labs",
      "detencion",
      "estado",
      "glucosa_alta",
      "hb_baja",
    ])
      expect(esAvisoDelProtocolo(c)).toBe(false);
    // Los graves: espejo de app.protocolo_es_grave.
    expect([...GRAVES_DEL_PROTOCOLO].sort()).toEqual(["glucosa_alta", "hb_baja"]);
    expect(esGraveDelProtocolo("hb_transfusion")).toBe(false);
    expect(esGraveDelProtocolo("tp_prolongado")).toBe(false);
  });

  it("los avisos con su número, su umbral y su acceso; la leyenda", () => {
    const a = avisosDelProtocolo(
      {
        avisos: [
          { clave: "plaquetas_bajas", nivel: "amarillo", texto: "base" },
          { clave: "glucosa_alta", nivel: "rojo", texto: "base" },
        ],
      },
      { plaquetas: { valor: 132000 }, glucosa: { valor: 250 } },
      undefined,
      E,
    );
    expect(a.map((x) => x.texto)).toEqual([
      "Plaquetas 132 mil, menor de 150 mil",
      "Glucosa 250 mg/dL, mayor de 190",
    ]);
    expect(a[0].acceso?.href).toBe(`/censo/${E}/protocolo?labs=1`);
    expect(leyendaAvisos(a)).toBe(
      "Protocolo completo, con analíticas anormales: Plaquetas 132 mil, menor de 150 mil · Glucosa 250 mg/dL, mayor de 190",
    );
    expect(leyendaAvisos([{ clave: "grave", texto: "Grave: choque" }])).toBe(
      "Protocolo completo, con avisos: Grave: choque",
    );
    expect(leyendaAvisos([])).toBeNull();
  });

  it("programado: sigue programado; lo serio solo sugiere reprogramar (se calcula al leer)", () => {
    const m = [
      { clave: "hb_baja", texto: "Hb menor de 10" },
      { clave: "vpa_no_apto", texto: "VPA: no apto" },
    ];
    expect(sugerenciaReprogramar("programado", m)).toBe("Se sugiere reprogramar: VPA: no apto");
    expect(sugerenciaReprogramar("programado", [{ clave: "grave", texto: "Grave: choque" }])).toBe(
      "Se sugiere reprogramar: Grave: choque",
    );
    // Un aviso de laboratorio solo no sugiere nada; antes de programar, tampoco (manda el paso).
    expect(sugerenciaReprogramar("programado", [m[0]])).toBeNull();
    expect(sugerenciaReprogramar("listo_para_programar", m)).toBeNull();
  });
});
