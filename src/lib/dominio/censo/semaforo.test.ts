import { describe, expect, it } from "vitest";
import { CONFIG_CENSO_FABRICA, normalizarConfig } from "./config";
import { labsGraves, semaforoPrequirurgico, type EntradaSemaforo } from "./semaforo";

const completo: EntradaSemaforo = {
  grave: false,
  impedimentos: [],
  comorbilidades: [],
  labs: { hb: { valor: 13 }, tp: { valor: 12 }, plaquetas: { valor: 250_000 } },
  valoraciones: {},
  pendientesAbiertos: [],
};
const claves = (e: Partial<EntradaSemaforo>) =>
  semaforoPrequirurgico({ ...completo, ...e }).motivos.map((m) => m.clave);

describe("semáforo prequirúrgico (mismos casos que 040_censo.sql)", () => {
  it("joven con labs en rango y protocolo completo: verde desde el ingreso", () => {
    expect(semaforoPrequirurgico(completo)).toEqual({ color: "verde", motivos: [] });
  });

  it("recién ingresado sin nada: amarillo con todo lo que falta, en orden", () => {
    const s = semaforoPrequirurgico({
      ...completo,
      labs: {},
      pendientesAbiertos: ["labs_prequirurgicos", "ecg", "rx_lesion", "rx_torax", "vpo", "vpa"],
    });
    expect(s.color).toBe("amarillo");
    expect(s.motivos.map((m) => m.clave)).toEqual([
      "falta_hb",
      "falta_tp",
      "falta_plaquetas",
      "falta_ecg",
      "falta_rx_lesion",
      "falta_rx_torax",
      "falta_vpo",
      "falta_vpa",
    ]);
  });

  it("en protocolo, sin VPA apta falta aunque su pendiente se haya cerrado (0598)", () => {
    // Fuera de protocolo (o sin decirlo) manda el pendiente, como antes.
    expect(claves({})).toEqual([]);
    expect(claves({ enProtocolo: true })).toEqual(["falta_vpa"]);
    expect(claves({ enProtocolo: true, valoraciones: { vpa: "apto" } })).toEqual([]);
    expect(
      claves({ enProtocolo: true, valoraciones: { vpa: "apto_con_recomendaciones" } }),
    ).toEqual([]);
    // El «No apto» es rojo; no se suma «Falta».
    expect(claves({ enProtocolo: true, valoraciones: { vpa: "no_apto" } })).toEqual([
      "vpa_no_apto",
    ]);
    // La VPO sigue igual: solo con su pendiente abierto.
    expect(claves({ enProtocolo: true, valoraciones: { vpa: "apto" } })).not.toContain("falta_vpo");
  });

  it("fuera de rango: Hb < 10, TP > 15 s, plaquetas < 150,000 (bordes no cuentan)", () => {
    expect(
      claves({ labs: { hb: { valor: 9.9 }, tp: { valor: 15.1 }, plaquetas: { valor: 149_999 } } }),
    ).toEqual(["hb_baja", "tp_prolongado", "plaquetas_bajas"]);
    expect(
      claves({ labs: { hb: { valor: 10 }, tp: { valor: 15 }, plaquetas: { valor: 150_000 } } }),
    ).toEqual([]);
    expect(claves({ labs: { ...completo.labs, tp: { valor: 8 } } })).toEqual([]);
  });

  it("textos con el corte configurado", () => {
    const s = semaforoPrequirurgico({
      ...completo,
      labs: { ...completo.labs, plaquetas: { valor: 1 } },
    });
    expect(s.motivos[0].texto).toBe("Plaquetas menores de 150,000");
  });

  it("rojo SOLO: grave, glucosa > 190, TSH > 10, no apto (con su motivo); sin impedimentos", () => {
    const s = semaforoPrequirurgico({
      ...completo,
      grave: true,
      graveMotivo: " Choque ",
      impedimentos: ["tce_sin_resolver", "derrame_pleural"],
      labs: { ...completo.labs, glucosa: { valor: 191 }, tsh: { valor: 10.1 } },
      valoraciones: { vpo: "no_apto", vpa: "apto_con_recomendaciones" },
      notasValoracion: { vpo: "TSH elevada; control tiroideo" },
    });
    expect(s.color).toBe("rojo");
    expect(s.motivos.map((m) => [m.clave, m.nivel])).toEqual([
      ["grave", "rojo"],
      ["glucosa_alta", "rojo"],
      ["tsh_critica", "rojo"],
      ["vpo_no_apto", "rojo"],
    ]);
    expect(s.motivos[3].texto).toBe("VPO: no apto · TSH elevada; control tiroideo");
    // Los impedimentos ya no existen (ronda 2): se ignoran; TCE es motivo de gravedad
    expect(semaforoPrequirurgico({ ...completo, impedimentos: ["tce_sin_resolver"] }).color).toBe(
      "verde",
    );
    expect(s.motivos[0].texto).toBe("Grave: Choque");
    // 0711: 190 es alerta (amarillo en el censo) pero NO toca el semáforo; la hipoglucemia tampoco.
    expect(claves({ labs: { ...completo.labs, glucosa: { valor: 190 } } })).toEqual([]);
    expect(claves({ labs: { ...completo.labs, glucosa: { valor: 150 } } })).toEqual([]);
    expect(claves({ labs: { ...completo.labs, glucosa: { valor: 59 } } })).toEqual([]);
  });

  it("rojo con faltantes: el color es rojo y lo amarillo va después", () => {
    const s = semaforoPrequirurgico({ ...completo, grave: true, labs: {} });
    expect(s.color).toBe("rojo");
    expect(s.motivos.map((m) => m.nivel)).toEqual(["rojo", "amarillo", "amarillo", "amarillo"]);
  });

  it("TSH: 4.5 normal, 4.6–10 elevada, < 0.4 baja (amarillo); > 10 rojo (mismos casos que 044)", () => {
    const tsh = (valor: number) => claves({ labs: { ...completo.labs, tsh: { valor } } });
    expect(tsh(4.5)).toEqual([]);
    expect(tsh(4.6)).toEqual(["tsh_elevada"]);
    expect(tsh(10)).toEqual(["tsh_elevada"]);
    expect(tsh(10.1)).toEqual(["tsh_critica"]);
    expect(tsh(0.3)).toEqual(["tsh_baja"]);
    expect(
      semaforoPrequirurgico({ ...completo, labs: { ...completo.labs, tsh: { valor: 12 } } }).color,
    ).toBe("rojo");
    expect(
      semaforoPrequirurgico({ ...completo, labs: { ...completo.labs, tp: { valor: 16 } } }).color,
    ).toBe("amarillo");
    // La Hb menor de 10 ya no es amarilla: detiene (0960; Ángel, 11 dic).
    expect(
      semaforoPrequirurgico({ ...completo, labs: { ...completo.labs, hb: { valor: 9.5 } } }).color,
    ).toBe("rojo");
  });

  it("diabético sin glucosa y tiroideo sin TSH: amarillo", () => {
    expect(claves({ comorbilidades: ["diabetes", "tiroides"] })).toEqual([
      "falta_glucosa",
      "falta_tsh",
    ]);
    expect(
      claves({
        comorbilidades: ["diabetes", "tiroides"],
        labs: { ...completo.labs, glucosa: { valor: 110 }, tsh: { valor: 2 } },
      }),
    ).toEqual([]);
  });

  it("apto con recomendaciones no detiene; los pendientes de labs no cuentan (cuentan los valores)", () => {
    expect(claves({ valoraciones: { vpo: "apto_con_recomendaciones", vpa: "apto" } })).toEqual([]);
    expect(
      claves({ pendientesAbiertos: ["labs_prequirurgicos", "labs_tomados", "curacion"] }),
    ).toEqual([]);
  });

  it("respeta la configuración del servicio", () => {
    const cfg = normalizarConfig({ glucosa_no_operable: 180, hb_baja: "diez" });
    expect(cfg.glucosa_no_operable).toBe(180);
    expect(cfg.hb_baja).toBe(CONFIG_CENSO_FABRICA.hb_baja);
    const s = semaforoPrequirurgico(
      { ...completo, labs: { ...completo.labs, glucosa: { valor: 190 } } },
      cfg,
    );
    expect(s.motivos[0]).toEqual({
      clave: "glucosa_alta",
      nivel: "rojo",
      texto: "Glucosa 190 mg/dL, mayor de 180",
    });
  });
});

describe("valores graves (0960; Ángel, 11 dic): bordes", () => {
  const conHb = (valor: number) => ({ ...completo, labs: { ...completo.labs, hb: { valor } } });
  const conGlucosa = (valor: number) => ({
    ...completo,
    labs: { ...completo.labs, glucosa: { valor } },
  });
  const claves = (s: { motivos: { clave: string }[] }) => s.motivos.map((m) => m.clave);
  it("Hb 9.9 / 10 detiene o no; 7.9 / 8 solo cambia el texto (anemia severa)", () => {
    const s99 = semaforoPrequirurgico(conHb(9.9));
    expect(s99.color).toBe("rojo");
    expect(s99.motivos).toEqual([
      { clave: "hb_baja", nivel: "rojo", texto: "Corregir Hb 9.9, menor de 10" },
    ]);
    expect(claves(semaforoPrequirurgico(conHb(10)))).toEqual([]);
    expect(semaforoPrequirurgico(conHb(10)).color).toBe("verde");
    expect(semaforoPrequirurgico(conHb(8)).motivos).toEqual([
      { clave: "hb_baja", nivel: "rojo", texto: "Corregir Hb 8, menor de 10" },
    ]);
    // Una sola clave por la Hb, también debajo del corte de transfusión.
    expect(semaforoPrequirurgico(conHb(7.9)).motivos).toEqual([
      { clave: "hb_baja", nivel: "rojo", texto: "Corregir Hb 7.9, menor de 10 · anemia severa" },
    ]);
  });
  it("glucosa 59 / 60 / 190 / 191 (la hipoglucemia no toca el semáforo)", () => {
    expect(claves(semaforoPrequirurgico(conGlucosa(59)))).toEqual([]);
    expect(claves(semaforoPrequirurgico(conGlucosa(60)))).toEqual([]);
    expect(claves(semaforoPrequirurgico(conGlucosa(190)))).toEqual([]);
    expect(semaforoPrequirurgico(conGlucosa(191)).motivos).toEqual([
      { clave: "glucosa_alta", nivel: "rojo", texto: "Glucosa 191 mg/dL, mayor de 190" },
    ]);
  });
  it("los cortes son los del servicio", () => {
    const cfg = normalizarConfig({ hb_baja: 9, hb_transfusion: 7, glucosa_no_operable: 250 });
    expect(labsGraves({ hb: { valor: 9.5 }, glucosa: { valor: 210 } }, cfg)).toEqual([]);
    expect(labsGraves({ hb: { valor: 9.5 }, glucosa: { valor: 210 } })).toEqual([
      { clave: "hb_baja", texto: "Corregir Hb 9.5, menor de 10", valor: 9.5 },
      { clave: "glucosa_alta", texto: "Glucosa 210 mg/dL, mayor de 190", valor: 210 },
    ]);
    expect(labsGraves({ hb: { valor: 7.5 } }, cfg)[0].texto).toBe("Corregir Hb 7.5, menor de 9");
    expect(labsGraves({ hb: { valor: 6.9 } }, cfg)[0].texto).toBe(
      "Corregir Hb 6.9, menor de 9 · anemia severa",
    );
  });
});

describe("vigencia de laboratorios (0155)", () => {
  const ahora = "2026-12-01T09:00:00-06:00";
  const labs = {
    hb: { valor: 12, tomado_en: "2026-10-31T08:00:00-06:00" },
    tp: { valor: 12, tomado_en: "2026-10-31T08:00:00-06:00" },
    plaquetas: { valor: 200_000, tomado_en: "2026-11-30T08:00:00-06:00" },
  };
  it("vencidos en protocolo: amarillo con el mismo texto que la base", () => {
    const s = semaforoPrequirurgico({ ...completo, labs, vigenciaAplica: true, ahora });
    expect(s.color).toBe("amarillo");
    expect(s.motivos).toEqual([
      {
        clave: "labs_vencidos",
        nivel: "amarillo",
        texto: "Laboratorios vencidos: Hb, TP (más de 30 días)",
      },
    ]);
  });
  it("el día 30 sigue verde; fuera del protocolo no cuenta", () => {
    const hoy = "2026-11-30T23:59:00-06:00";
    expect(
      semaforoPrequirurgico({ ...completo, labs, vigenciaAplica: true, ahora: hoy }).color,
    ).toBe("verde");
    expect(semaforoPrequirurgico({ ...completo, labs, ahora }).color).toBe("verde");
  });
  it("el plazo es del servicio", () => {
    const cfg = normalizarConfig({ vigencia_labs_dias: 45 });
    expect(
      semaforoPrequirurgico({ ...completo, labs, vigenciaAplica: true, ahora }, cfg).color,
    ).toBe("verde");
  });
});

describe("configuración", () => {
  it("de fábrica según las decisiones del 28-nov-2026", () => {
    expect(normalizarConfig(null)).toEqual(CONFIG_CENSO_FABRICA);
    expect(CONFIG_CENSO_FABRICA).toMatchObject({
      hb_baja: 10,
      hb_transfusion: 8,
      tp_prolongado_seg: 15,
      plaquetas_bajas: 150_000,
      glucosa_no_operable: 190,
      glucosa_normal_min: 60,
      glucosa_normal_max: 125,
      edad_valoracion: 45,
      sangrado_sugiere_hb_ml: 100,
    });
  });

  it("ignora claves desconocidas y tipos equivocados", () => {
    const cfg = normalizarConfig({ x: 1, cama_unica: "no", hb_control_cie10: ["S72"] });
    expect(cfg).not.toHaveProperty("x");
    expect(cfg.cama_unica).toBe(true);
    expect(cfg.hb_control_cie10).toEqual(["S72"]);
  });
});
