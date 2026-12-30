import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { ZonaDeLaUnidad } from "@/componentes/ui/ZonaDeLaUnidad";
import type { CirugiaDelEgreso, MotivoPrevisto } from "@/lib/dominio/censo/egreso-con-cirugia";

/** Qué se ve primero al egresar a quien tiene cirugía programada (1475). */
vi.mock("next/navigation", () => ({ usePathname: () => "/censo", useRouter: () => ({}) }));
// Con qué se pinta el embudo mientras la hoja va aparte.
const posiciones: { fraccion: number | null }[] = [];
vi.mock("@/componentes/ui/EmbudoGuiado", async (original) => {
  const real = await original<typeof import("@/componentes/ui/EmbudoGuiado")>();
  return {
    ...real,
    EmbudoGuiado: (props: Parameters<typeof real.EmbudoGuiado>[0]) => {
      posiciones.push(props.posicion);
      return <real.EmbudoGuiado {...props} />;
    },
  };
});
const { EgresoDelPaciente } = await import("./EgresoDelPaciente");

const cirugia: CirugiaDelEgreso = {
  id: "c1",
  que: "Clavo de fémur",
  sala: "Sala 2",
  fecha: "2027-01-08",
  hora: "08:00",
  esHoy: false,
  porCerrar: false,
  material: null,
};
const dicho: MotivoPrevisto = {
  motivo: "no_quiere",
  detalle: null,
  destino: null,
  en: "2027-01-05T10:00:00+00:00",
  igual: true,
};
const pinta = (cirugias: CirugiaDelEgreso[], previsto: MotivoPrevisto | null, pendientes = 0) =>
  renderToStaticMarkup(
    <ZonaDeLaUnidad zona="America/Mexico_City">
      <ProveedorReloj instante="2027-01-06T15:00:00Z" zona="America/Mexico_City">
        <EgresoDelPaciente
          p={{
            estanciaId: "e1",
            nombre: "Paciente Ficticio",
            cama: "301",
            camaAjena: false,
            diagnostico: "Fractura ficticia",
            estado: "alta_demorada",
            estadoMotivo: "Sin ambulancia",
            estadoVisto: { estado: "alta_demorada", motivo: "Sin ambulancia" },
            graveVisto: { grave: false, motivo: null },
            espacio: "prueba",
          }}
          contexto={{
            estado: "alta_demorada",
            ambulanciaSugerida: false,
            diagnostico: "Fractura ficticia",
            yaSeFue: true,
            pendientes: Array.from({ length: pendientes }, (_, i) => ({
              id: `x${i}`,
              texto: "Curación",
              protocolo: false,
            })),
          }}
          cirugias={cirugias}
          previsto={previsto}
        />
      </ProveedorReloj>
    </ZonaDeLaUnidad>,
  );

describe("egresar a quien tiene cirugía programada", () => {
  it("sin motivo dicho: la alerta", () => {
    const h = pinta([cirugia], null);
    expect(h).toContain("alerta-cirugia-programada");
    expect(h).toContain("¿Cuál es el motivo del egreso?");
  });
  it("con la hoja aparte, el embudo no mueve una barra que no se pinta", () => {
    for (const previsto of [null, dicho]) {
      posiciones.length = 0;
      pinta([cirugia], previsto);
      expect(posiciones.length).toBeGreaterThan(0);
      expect(posiciones.every((x) => x.fraccion === null)).toBe(true);
    }
  });
  it("con el motivo ya dicho: directo a la hoja, y se puede cambiar", () => {
    const h = pinta([cirugia], dicho);
    expect(h).toContain("hoja-egreso-con-cirugia");
    expect(h).toContain("Ya no se quiere operar");
    expect(h).toContain("Cambiar motivo");
    expect(h).toContain("Egresar y cancelar cirugía");
    // Ya contestada con «Ya se fue»: no se pregunta, pero se ve.
    expect(h).not.toContain("¿Ya está la ambulancia?");
    expect(h).toContain("Ya se fue en ella");
  });
  it("si su cirugía cambió desde entonces: la alerta otra vez, y lo dice", () => {
    const h = pinta([cirugia], { ...dicho, igual: false });
    expect(h).toContain("alerta-cirugia-programada");
    expect(h).toContain("Su cirugía cambió");
  });
  it("si ya pasó su hora: primero se cierra, aunque el motivo ya esté dicho", () => {
    const h = pinta([{ ...cirugia, porCerrar: true }], dicho, 1);
    expect(h).toContain("Cerrar la cirugía");
    expect(h).not.toContain("Egresar y cancelar cirugía");
  });
  it("si ya no tiene cirugía: el egreso de siempre, y lo dice", () => {
    const h = pinta([], { ...dicho, igual: false });
    expect(h).toContain("Ya no tiene cirugía programada");
    // «¿Cómo se va?»: lo sugerido es lo que ya se dijo.
    expect(h.match(/>Sugerido</g)).toHaveLength(1);
    expect(h).toMatch(/>En ambulancia<[^]*>Sugerido</);
    expect(h).not.toContain("alerta-cirugia-programada");
  });
});
