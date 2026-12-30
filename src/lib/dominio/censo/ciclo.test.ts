import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FORMATOS_DE_PENDIENTE } from "@/lib/dominio/formatos";
import {
  CICLO_DE_SOLICITUD,
  cierreDe,
  detalleSolicitud,
  esDeSolicitud,
  cierraConSuFoto,
  fotoAlRecabar,
  preguntaCuantosLlegaron,
  seRecabaConUnToque,
  solicitudAtorada,
  solicitudesPorPendiente,
  tiempoDe,
  TIPOS_DE_SOLICITUD,
  type SolicitudPendiente,
} from "./ciclo";
import { ETIQUETA_PENDIENTE, textoPendiente } from "./etiquetas";
import { CATEGORIAS_ESCRITAS } from "./pedido";

// La última definición de app.tipos_de_solicitud() (0461 sumó el estudio de gabinete del hilo).
const SQL = readFileSync(
  path.join(process.cwd(), "supabase/migrations/0551_donadores_hemoderivados.sql"),
  "utf8",
);

const impresa: SolicitudPendiente = {
  modo: "impresa",
  folio: 12,
  formato: "estudios",
  formatoEmitidoId: "f-1",
  desde: "2026-12-03T10:00:00Z",
  por: { id: "r1", nombre: "Luis Felipe Tun Cauich", grado: "R2" },
};

describe("pendientes de solicitud (0401)", () => {
  it("son los mismos tipos que la base y su hoja es la primera de su formato", () => {
    const cuerpo = SQL.slice(SQL.indexOf("function app.tipos_de_solicitud()"));
    const enBase = [...cuerpo.slice(0, cuerpo.indexOf("$$;")).matchAll(/'(\w+)'/g)].map(
      (m) => m[1],
    );
    expect([...TIPOS_DE_SOLICITUD].sort()).toEqual([...enBase].sort());
    for (const t of TIPOS_DE_SOLICITUD)
      expect(CICLO_DE_SOLICITUD[t]!.formato, t).toBe(FORMATOS_DE_PENDIENTE[t]![0]);
  });

  it("cada formato suelto tiene su tipo en la lista; los de cirugía van con «Programar cirugía»", () => {
    const tipos = CATEGORIAS_ESCRITAS.map((c) => c.tipo);
    const formatos = new Set(
      tipos.filter(esDeSolicitud).map((t) => CICLO_DE_SOLICITUD[t]!.formato),
    );
    expect([...formatos].sort()).toEqual(
      ["estudios", "material", "referencia", "servicios", "transfusion"].sort(),
    );
    // z1 (Ángel, 5 dic): hoja quirúrgica y consentimiento salen en paquete con la programación.
    expect(FORMATOS_DE_PENDIENTE.programar_cirugia).toEqual(
      expect.arrayContaining(["hoja_quirurgica", "consentimiento", "material", "transfusion"]),
    );
    expect(tipos).not.toContain("hoja_quirurgica");
    expect(tipos).not.toContain("consentimiento");
    expect(tipos).toContain("donadores");
    expect(tipos).toContain("curacion");
    // Donadores (t5, 0551): con la solicitud de hemoderivados; la curación no se pide con hoja.
    expect(esDeSolicitud("donadores")).toBe(true);
    expect(CICLO_DE_SOLICITUD.donadores).toMatchObject({
      formato: "transfusion",
      recabar: "Confirmar donadores",
      cierre: "donadores",
    });
    expect(esDeSolicitud("curacion")).toBe(false);
    expect(ETIQUETA_PENDIENTE.rx_control).toBe("Estudio de imagen");
  });

  it("el tiempo: «pedir» sin solicitud, «recabar» con ella; los «¿Ya se tomaron?» viejos, en recabar", () => {
    expect(tiempoDe({ tipo: "rx_torax" })).toBe("pedir");
    expect(tiempoDe({ tipo: "rx_torax", solicitud: impresa })).toBe("recabar");
    expect(tiempoDe({ tipo: "labs_tomados" })).toBe("recabar");
    expect(tiempoDe({ tipo: "curacion" })).toBeNull();
    expect(tiempoDe({ tipo: "otro" })).toBeNull();
    expect(cierreDe("labs_tomados")).toBe("laboratorios");
    expect(cierreDe("vpo")).toBe("valoracion");
    expect(cierreDe("transfundir")).toBe("transfusion");
    expect(cierreDe("consentimiento")).toBe("ya_esta");
  });

  it("se lee según su tiempo en todas partes (textoPendiente)", () => {
    expect(textoPendiente({ tipo: "labs_prequirurgicos", descripcion: null })).toBe(
      "Pedir laboratorios prequirúrgicos",
    );
    expect(
      textoPendiente({ tipo: "labs_prequirurgicos", descripcion: null, solicitud: impresa }),
    ).toBe("Recabar laboratorios");
    expect(textoPendiente({ tipo: "labs_tomados", descripcion: null })).toBe(
      "Recabar laboratorios",
    );
    expect(textoPendiente({ tipo: "rx_control", descripcion: null, solicitud: impresa })).toBe(
      "Recabar estudio de imagen",
    );
    expect(textoPendiente({ tipo: "vpo", descripcion: null, solicitud: impresa })).toBe(
      "Revisar si ya está la valoración (VPO)",
    );
    expect(textoPendiente({ tipo: "otra_unidad", descripcion: null, solicitud: impresa })).toBe(
      "Esperar respuesta de la unidad",
    );
    expect(textoPendiente({ tipo: "transfundir", descripcion: null, solicitud: impresa })).toBe(
      "Transfundir · solicitud impresa, en espera de paquetes",
    );
    expect(
      textoPendiente({
        tipo: "transfundir",
        descripcion: null,
        solicitud: { ...impresa, modo: "sin_imprimir", folio: null },
      }),
    ).toBe("Transfundir · solicitud entregada, en espera de paquetes");
    expect(textoPendiente({ tipo: "hoja_quirurgica", descripcion: null, solicitud: impresa })).toBe(
      "Entregar hoja quirúrgica a quirófano",
    );
    expect(textoPendiente({ tipo: "consentimiento", descripcion: null, solicitud: impresa })).toBe(
      "Recabar firma del consentimiento",
    );
    expect(
      textoPendiente({ tipo: "material_osteosintesis", descripcion: null, solicitud: impresa }),
    ).toBe("Confirmar que llegó el material");
    // Lo que se pidió con texto libre (t3): se lee en los dos tiempos.
    expect(
      textoPendiente({ tipo: "material_osteosintesis", descripcion: "Placa DCP", solicitud: null }),
    ).toBe("Elegir material de osteosíntesis: Placa DCP");
    expect(CICLO_DE_SOLICITUD.material_osteosintesis!.confirmar).toBe("Ya llegó el material");
    expect(
      textoPendiente({ tipo: "interconsulta", descripcion: "Hematología", solicitud: impresa }),
    ).toBe("Revisar si ya contestó la interconsulta a Hematología");
  });

  it("dice cómo se pidió y quién", () => {
    expect(detalleSolicitud(impresa)).toBe("Solicitud impresa · folio 000012 · R2 Tun");
    expect(detalleSolicitud({ ...impresa, modo: "sin_imprimir", folio: null, por: null })).toBe(
      "Entregada sin hoja de Argus",
    );
  });

  it("lee la base sin fallar y descarta lo mal formado", () => {
    const m = solicitudesPorPendiente([
      {
        pendiente_id: "p1",
        modo: "impresa",
        folio: 3,
        formato: "estudios",
        formato_emitido_id: "f",
        desde: "2026-12-03T10:00:00Z",
        por: { id: "x", nombre: "Res", grado: null },
      },
      { pendiente_id: "p2", modo: "otro", desde: "x" },
      null,
      7,
    ]);
    expect([...m.keys()]).toEqual(["p1"]);
    expect(m.get("p1")!.folio).toBe(3);
    expect(solicitudesPorPendiente("nada").size).toBe(0);
  });

  it("atorada: en «recabar» hace más de N horas (sin reloj propio)", () => {
    const p = { tipo: "rx_torax" as const, creado_en: "2026-12-01T00:00:00Z", solicitud: impresa };
    expect(solicitudAtorada(p, new Date("2026-12-03T21:59:00Z"), 12)).toBe(false);
    expect(solicitudAtorada(p, new Date("2026-12-03T22:00:00Z"), 12)).toBe(true);
    expect(solicitudAtorada({ ...p, solicitud: null }, new Date("2026-12-09T00:00:00Z"))).toBe(
      false,
    );
  });
});

describe("recabar con un toque (Ángel, 26 dic)", () => {
  it("la firma y lo que no lleva números; lo demás conserva su hoja", () => {
    for (const tipo of ["consentimiento", "interconsulta"] as const) {
      expect(seRecabaConUnToque({ tipo, solicitud: impresa }), tipo).toBe(true);
      expect(seRecabaConUnToque({ tipo, solicitud: impresa, exigeFoto: true }), tipo).toBe(false);
      expect(seRecabaConUnToque({ tipo }), `${tipo} sin pedir`).toBe(false);
      expect(fotoAlRecabar({ tipo, solicitud: impresa }), tipo).toBeNull();
    }
    for (const tipo of [
      "actualizar_labs",
      "vpo",
      "transfundir",
      "lab_especial",
      "donadores",
    ] as const)
      expect(seRecabaConUnToque({ tipo, solicitud: impresa }), tipo).toBe(false);
  });

  it("los donadores ya pedidos preguntan cuántos llegaron; nadie más", () => {
    expect(preguntaCuantosLlegaron({ tipo: "donadores", solicitud: impresa })).toBe(true);
    expect(preguntaCuantosLlegaron({ tipo: "donadores" })).toBe(false);
    expect(preguntaCuantosLlegaron({ tipo: "transfundir", solicitud: impresa })).toBe(false);
  });

  it("toda imagen abre su hoja de fotos, nunca se da por hecha con el toque; sin pedir, se pide", () => {
    for (const [tipo, hoja] of [
      ["rx_lesion", "vistas"],
      ["rx_control", "vistas"],
      ["rx_torax", "una"],
      ["ecg", "una"],
      ["estudio_gabinete", "una"],
    ] as const) {
      expect(seRecabaConUnToque({ tipo, solicitud: impresa }), tipo).toBe(false);
      expect(fotoAlRecabar({ tipo, solicitud: impresa }), tipo).toBe(hoja);
      expect(fotoAlRecabar({ tipo }), `${tipo} sin pedir`).toBeNull();
      expect(cierraConSuFoto({ tipo, solicitud: impresa }), tipo).toBe(true);
      // Antes de pedirlo, la foto de la radiografía ya es el estudio; la del electro puede ser de su solicitud.
      expect(cierraConSuFoto({ tipo }), `${tipo} sin pedir`).toBe(tipo.startsWith("rx_"));
    }
  });
});
