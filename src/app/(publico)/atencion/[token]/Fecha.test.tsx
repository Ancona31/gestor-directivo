import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { leerInicio } from "@/lib/dominio/atencion-paciente";
import { Fecha } from "./Fecha";
import { Turno } from "./Paciente";
import { Piso } from "./Piso";

// Sin efectos no llega la lectura nueva: se pone aquí cómo quedó.
const { queda } = vi.hoisted(() => ({ queda: { es: "listo" } }));
vi.mock("./Revisar", () => ({
  useAlDia: () => ({ queda: queda.es, leer: async () => {} }),
  SinRed: () => "sin red",
}));
beforeEach(() => void (queda.es = "listo"));

const comun = {
  servicio: "Traumatología",
  revisar: "revise sus datos",
  pedir: async () => ({ lo: null, error: null }),
  alVolver: () => {},
};
const inicioDe = (x: { cirugia?: object; piso?: object }) =>
  leerInicio({ hoy: "2026-12-30", dados: 0, nombre: "Ana Prueba", ...x }, false)!;
const suFecha = (x: Parameters<typeof inicioDe>[0]) =>
  renderToStaticMarkup(<Fecha {...comun} inicio={inicioDe(x)} />);
const suPiso = (x: Parameters<typeof inicioDe>[0]) =>
  renderToStaticMarkup(
    <Piso
      {...comun}
      inicio={inicioDe(x)}
      alVerTurno={() => {}}
      alSacarTurno={() => {}}
      sacando={false}
      aviso={null}
    />,
  );
/** Lo que se lee, sin el pie de cada pantalla. */
const leido = (html: string) =>
  html
    .replace(/<div class="mt-auto.*$/, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** Lo mismo en las dos. */
const enLasDos = (piso: object, cirugia?: object) => {
  const texto = leido(suPiso({ piso, cirugia }));
  expect(leido(suFecha({ piso, cirugia }))).toBe(texto);
  return texto;
};
const va = { actualizado: "2026-12-30 07:40", medico: "Dr. Prueba", ya: [], faltan: [] };
const dia = { fecha: "2027-01-06", hora: "08:00" };

describe("de consulta externa", () => {
  const puesta = { estado: "con_fecha", ...dia, faltan: [] };

  it("el día, la hora, que puede cambiar y que esté atento al teléfono que dejó", () => {
    const html = suFecha({ cirugia: { ...puesta, llamar: true } });
    expect(html).toContain("Miércoles 6 de enero");
    expect(html).toContain("8:00 de la mañana");
    expect(html).toContain("Puede cambiar sin previo aviso");
    expect(html).toContain("Esté atento al teléfono que le dio a su médico");
    expect(suFecha({ cirugia: puesta })).not.toContain("teléfono");
  });

  it("lo vencido, por su nombre, y que vaya a jefatura", () => {
    const con = (...vencidos: string[]) =>
      suFecha({ cirugia: { estado: "espera", faltan: [], vencidos } });
    expect(con("laboratorios")).toContain(
      "Sus laboratorios están vencidos. Acuda por favor a jefatura a renovarlos.",
    );
    expect(con("vpo")).toContain(
      "Su valoración preoperatoria está vencida. Acuda por favor a jefatura a renovarla.",
    );
    expect(con("vpo", "vpa")).toContain(
      "Su valoración preoperatoria y su valoración preanestésica están vencidas. Acuda por favor a jefatura a renovarlas.",
    );
    expect(con("vpa", "vpo", "laboratorios")).toContain(
      "Sus laboratorios, su valoración preoperatoria y su valoración preanestésica están vencidos. Acuda por favor a jefatura a renovarlos.",
    );
    expect(con("vpo")).not.toMatch(/No le falta nada|en espera/);
    const puestaYVencida = suFecha({ cirugia: { ...puesta, vencidos: ["laboratorios"] } });
    expect(puestaYVencida).toContain("Miércoles 6 de enero");
    expect(puestaYVencida).toContain("a renovarlos.");
  });

  it("suspendida: lo que le falta y que vaya a jefatura, sin pedirle que lo lleve", () => {
    const html = suFecha({ cirugia: { estado: "suspendida", faltan: ["val"] } });
    expect(leido(html)).toMatch(
      /Le falta Valoración antes de la cirugía Acuda por favor a jefatura\.$/,
    );
    const tambien = { estado: "suspendida", faltan: ["val"], vencidos: ["laboratorios"] };
    expect(leido(suFecha({ cirugia: tambien })).match(/Acuda/g)).toHaveLength(1);
    expect(html).not.toContain("Asistente médica");
  });

  it("una urgencia sin internarse: que está en programación, y nada más", () => {
    const de = (estado: string) => suFecha({ cirugia: { estado, pide: false, faltan: [] } });
    expect(de("en_programacion")).toContain("Falta confirmar la fecha.");
    expect(de("en_programacion")).not.toMatch(/No le falta nada|Quiero|urgencia/);
    expect(leido(de("pasada"))).toMatch(/Su cirugía Estamos actualizando su información/);
  });

  it("sin nada suyo, que revise sus datos; mientras se lee, nada de lo de antes", () => {
    expect(suFecha({})).toContain("revise sus datos");
    queda.es = "espera";
    for (const html of [suFecha({ cirugia: puesta }), suPiso({ piso: va })])
      expect(leido(html)).toBe("Atrás");
  });
});

describe("internado: las dos pantallas dicen lo mismo", () => {
  it("grave: solo que está delicado, y con quién ir", () => {
    const texto = enLasDos({ aviso: "delicado", medico: "Dr. Prueba" });
    expect(texto).toBe(
      "Atrás El paciente está delicado. Pase con su médico tratante a recibir informes. Su médico tratante Dr. Prueba",
    );
    expect(suPiso({ piso: { aviso: "delicado" } })).not.toContain("turno");
  });

  it("protocolo completo o incompleto, con lo que falta o sin decir qué", () => {
    const espera = { ...va, estado: "espera" };
    expect(enLasDos({ ...espera, listo: true, completo: true })).toContain(
      "Protocolo completo Listo, en espera",
    );
    // El jefe lo dejó pasar: está listo, no completo.
    expect(enLasDos({ ...espera, listo: true })).not.toContain("Protocolo");
    const falta = { incompleto: true, faltan: ["int", "don"], valoraciones: ["Cardiología"] };
    expect(enLasDos({ ...espera, ...falta })).toMatch(
      /Protocolo incompleto Falta Valoración por Cardiología Donadores de sangre/,
    );
    const detenido = enLasDos({ ...espera, incompleto: true });
    expect(detenido).toContain("Protocolo incompleto");
    expect(detenido).not.toMatch(/Falta|completo Listo/);
    expect(enLasDos(espera)).toContain("Ana Prueba está en piso");
  });

  it("con fecha, la fecha; suspendida o con su día pasado, solo eso", () => {
    const con = (estado: string, mas = {}) =>
      enLasDos({ ...va, estado, ...mas }, { estado, ...mas });
    expect(con("con_fecha", dia)).toMatch(/Miércoles 6 de enero .*8:00 de la mañana/);
    expect(con("en_programacion")).toContain("Falta confirmar la fecha.");
    expect(con("suspendida")).toContain("Jefatura está revisando su caso");
    const pasada = con("pasada");
    expect(pasada).toContain("vuelva a consultar más tarde");
    expect(pasada).not.toContain("programada");
  });

  it("su estancia: en evolución, su alta, traslado, otro servicio y egreso", () => {
    const de = (aviso: string, mas = {}) => enLasDos({ aviso, medico: "Dr. Prueba", ...mas });
    expect(de("evolucion")).toContain("Acérquese a su médico tratante");
    expect(de("evolucion")).not.toContain("módulo de informes");
    expect(de("prealta")).toContain("prealta");
    expect(de("alta")).toContain("Ya se puede ir.");
    expect(de("tramite")).toContain("Su salida está en trámite.");
    expect(de("tramite")).not.toContain("Ya se puede ir");
    expect(de("ambulancia")).toContain("ambulancia");
    expect(de("traslado")).toContain("traslado a otro hospital");
    expect(de("otro_servicio", { medico: null })).toBe(
      "Atrás El paciente actualmente no está con Traumatología. Acuda al servicio en donde se encuentra internado para más información.",
    );
    expect(de("egreso", { egreso: "2026-12-29" })).toBe(
      "Atrás El paciente ya no está en piso. Fecha de egreso: 29 de diciembre de 2026.",
    );
  });

  it("quien ya se fue y tiene otra de consulta externa: que ya no está, y cómo va la suya", () => {
    const x = { piso: { aviso: "egreso", egreso: "2026-12-29" }, cirugia: { estado: "espera" } };
    expect(leido(suFecha(x))).toMatch(
      /^Atrás El paciente ya no está en piso\. Fecha de egreso: 29 de diciembre de 2026\. .*Todavía no tiene fecha/,
    );
  });

  it("lo lleva otro servicio y aquí le pusieron fecha después: las dos cosas", () => {
    const x = { piso: { aviso: "otro_servicio" }, cirugia: { estado: "con_fecha", ...dia } };
    expect(leido(suFecha(x))).toMatch(
      /^Atrás El paciente actualmente no está con Traumatología\. .*Miércoles 6 de enero/,
    );
  });

  it("nunca se le pide traer nada, aunque le falte: sus estudios los hace el hospital", () => {
    const faltan = ["lab", "rx", "val", "int", "don", "mat"];
    for (const estado of ["espera", "en_programacion", "con_fecha", "pasada", "suspendida"])
      expect(
        enLasDos({ ...va, ...dia, estado, faltan }, { ...dia, estado, faltan, vencidos: ["vpo"] }),
      ).not.toMatch(/traer|Vaya con|Asistente médica|jefatura a renovar/);
  });

  it("«Quiero mi fecha», solo en la suya y mientras no la tenga", () => {
    const de = (estado: string, mas = {}) =>
      suFecha({ piso: { ...va, estado, ...mas }, cirugia: { estado, ...mas } });
    for (const estado of ["espera", "en_programacion", "pasada"])
      expect(de(estado)).toContain("Quiero mi fecha");
    expect(de("con_fecha", dia)).not.toContain("Quiero");
    expect(de("suspendida")).not.toContain("Quiero");
    expect(de("en_programacion", { pide: false })).not.toContain("Quiero");
    expect(suPiso({ piso: { ...va, estado: "espera" } })).not.toContain("Quiero");
    expect(suFecha({ piso: { aviso: "delicado" } })).not.toContain("Quiero");
  });
});

describe("su turno, ya terminado", () => {
  const de = (paso: boolean, quitado = false) =>
    leido(
      renderToStaticMarkup(
        <Turno
          turno={null}
          paso={paso}
          quitado={quitado}
          yaLeido
          pedir={comun.pedir}
          alVolver={() => {}}
        />,
      ),
    );

  it("«Gracias por venir», solo a quien sí entró", () => {
    expect(de(true)).toBe("Ya pasó Gracias por venir.");
    expect(de(false)).toBe("Su turno ya pasó.");
  });

  it("si el jefe lo quitó, no dice que ya pasó", () => {
    expect(de(false, true)).toBe(
      "Su turno se canceló. Si quiere hablar con el jefe, pregunte en jefatura.",
    );
  });
});
