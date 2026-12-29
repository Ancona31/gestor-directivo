import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import {
  agruparPorResponsable,
  coincide,
  compromisosPorCirugia,
  contarPor,
  diasParaCompromiso,
  filtrarCompromisos,
  gruposPresentes,
  horaCorta,
  inicialesDe,
  lugarDeCompromiso,
  puedeLevantar,
  revisados,
  serviciosDeApoyo,
  type CompromisoJunta,
} from "./junta";
import type { PresenteMesa, ServicioMesa } from "./tipos";

const sv = (id: string, apoyo: boolean): ServicioMesa => ({
  id,
  abreviatura: id.toUpperCase(),
  nombre: id,
  color: 0,
  icono: null,
  opera: !apoyo,
  respondeCompromisos: apoyo,
});
const SERVICIOS = [sv("tyo", false), sv("bs", true), sv("ceye", true), sv("alm", true)];

let n = 0;
const k = (
  resp: string,
  extra: Partial<CompromisoJunta> = {},
  quir: string | null = "tyo",
): CompromisoJunta => ({
  id: `k${++n}`,
  version: 1,
  general: quir === null,
  programacionId: quir ? `p-${quir}` : null,
  responsableServicioHospitalId: resp,
  responsablePersona: null,
  texto: "Sangre disponible",
  paraFecha: "2027-01-13",
  estado: "pendiente",
  cirugia: quir
    ? {
        paciente: { nombre: null, iniciales: "P.C.U.", edad: 58, nss: null },
        codigo: "81.51",
        complemento: "Reemplazo total de cadera",
        servicioHospitalId: quir,
        sala: "Sala 1",
        fecha: "2027-01-13",
        turno: "matutino",
        espacio: 1,
        turnoCompleto: false,
      }
    : null,
  ...extra,
});

describe("compromisos", () => {
  it("agrupa por servicio responsable en el orden de los de apoyo", () => {
    const g = agruparPorResponsable(
      [
        k("alm"),
        k("bs", { paraFecha: "2027-01-14" }),
        k("bs", { paraFecha: "2027-01-12" }),
        k("xx"),
      ],
      SERVICIOS,
    );
    expect(g.map((x) => x.servicioId)).toEqual(["bs", "alm", "xx"]);
    expect(g[0].compromisos.map((x) => x.paraFecha)).toEqual(["2027-01-12", "2027-01-14"]);
    expect(g[2].servicio).toBeNull();
  });

  it("filtra por responsable y por servicio quirúrgico, y cuenta", () => {
    const lista = [k("bs"), k("bs", {}, "cg"), k("ceye"), k("alm", {}, null)];
    expect(filtrarCompromisos(lista, { responsable: "bs" })).toHaveLength(2);
    expect(filtrarCompromisos(lista, { quirurgico: "cg" })).toHaveLength(1);
    expect(filtrarCompromisos(lista, { responsable: "bs", quirurgico: "tyo" })).toHaveLength(1);
    expect(filtrarCompromisos(lista, {})).toHaveLength(4);
    const q = contarPor(lista, (x) => x.cirugia?.servicioHospitalId);
    expect(Object.fromEntries(q)).toEqual({ tyo: 2, cg: 1 });
  });

  it("cuenta por cirugía sin repetir", () => {
    const a = k("bs");
    const b = k("ceye");
    const m = compromisosPorCirugia([a, b, k("alm", {}, null)], [a]);
    expect(m.get("p-tyo")).toBe(2);
    expect(m.size).toBe(1);
  });

  it("dice el lugar de la cirugía", () => {
    expect(lugarDeCompromiso(k("bs"))).toBe("Sala 1 · mié 13 · TM");
    expect(
      lugarDeCompromiso(
        k("bs", {
          cirugia: { ...k("bs").cirugia!, fecha: "2027-01-16", turnoCompleto: true },
        }),
      ),
    ).toBe("Sala 1 · sáb 16 · Mañana · turno completo");
    expect(lugarDeCompromiso(k("bs", {}, null))).toBeNull();
  });

  it("revisados y quién levanta", () => {
    expect(revisados([k("bs", { estado: "cumplido" }), k("bs")])).toEqual({ hechos: 1, total: 2 });
    expect(puedeLevantar({ rol: "moderador", fase: "en_sesion" })).toBe(true);
    expect(puedeLevantar({ rol: "moderador", fase: "cerrada" })).toBe(false);
    expect(puedeLevantar({ rol: "jefe", fase: "en_sesion" })).toBe(false);
    expect(puedeLevantar({ rol: "apoyo", fase: "carga" })).toBe(false);
    expect(serviciosDeApoyo(SERVICIOS).map((s) => s.id)).toEqual(["bs", "ceye", "alm"]);
  });

  it("«para cuándo»: el día de la cirugía, o el primero que no haya pasado", () => {
    const dias = ["2027-01-11", "2027-01-12", "2027-01-13"];
    expect(diasParaCompromiso(dias, "2027-01-12", "2027-01-11").porOmision).toBe("2027-01-12");
    expect(diasParaCompromiso(dias, null, "2027-01-12").porOmision).toBe("2027-01-12");
    expect(diasParaCompromiso(dias, null, "2027-02-01").porOmision).toBe("2027-01-13");
    expect(diasParaCompromiso(dias, "2027-01-20", "2027-01-11").dias).toHaveLength(4);
  });
});

describe("presentes", () => {
  const p = (
    nombre: string,
    origen: PresenteMesa["origen"],
    presente: boolean,
    hora: string,
  ): PresenteMesa => ({
    personalId: nombre,
    nombre,
    cargo: null,
    servicio: null,
    origen,
    presente,
    hora,
  });

  it("tres grupos: en la app, agregados y quitados", () => {
    const g = gruposPresentes([
      p("Dra. Sofía Pech", "app", true, "2027-01-07T17:58:00Z"),
      p("Dr. Raúl Kú", "app", true, "2027-01-07T17:56:00Z"),
      p("Enf. Lucía Chan", "moderador", true, "2027-01-07T18:06:00Z"),
      p("Dra. Laura Chi", "alta_en_junta", true, "2027-01-07T18:10:00Z"),
      p("Dr. Jorge Canché", "app", false, "2027-01-07T18:01:00Z"),
    ]);
    expect(g.enApp.map((x) => x.nombre)).toEqual(["Dr. Raúl Kú", "Dra. Sofía Pech"]);
    expect(g.agregados.map((x) => x.origen)).toEqual(["moderador", "alta_en_junta"]);
    expect(g.quitados.map((x) => x.nombre)).toEqual(["Dr. Jorge Canché"]);
  });

  it("iniciales sin el título, hora y búsqueda sin acentos", () => {
    expect(inicialesDe("Dr. Raúl Kú")).toBe("RK");
    expect(inicialesDe("Q. F. B. Nora Ek")).toBe("NE");
    expect(inicialesDe("Enf. Lucía Chan")).toBe("LC");
    expect(inicialesDe("  ")).toBe("?");
    expect(horaCorta("2027-01-07T17:56:00Z", ZONA_HORARIA)).toBe("11:56");
    expect(horaCorta(null, ZONA_HORARIA)).toBe("");
    expect(coincide("anestesio ruth", "Dra. Ruth Pool", "Anestesiología")).toBe(true);
    expect(coincide("urologia", "Dr. Jorge", "Cirugía")).toBe(false);
  });
});
