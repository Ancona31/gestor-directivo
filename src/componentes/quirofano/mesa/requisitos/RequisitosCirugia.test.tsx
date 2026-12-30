import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ProtocoloMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { IconoServicio } from "../iconos/IconoServicio";
import { RequisitosCirugia } from "./RequisitosCirugia";

vi.mock("@/lib/servidor/quirofano/mesa/configuracion", () => ({
  palomearRequisitosAccion: vi.fn(),
}));

const P: ProtocoloMesa = {
  completo: false,
  falta: ["Valoración preoperatoria", "Laboratorios"],
  vpo: false,
  vpa: true,
  labs: false,
  editable: true,
  donadores: 0,
  material: "sin_confirmar",
};
const pendiente = { tipo: "pendiente" as const, id: "00000000-0000-0000-0000-000000000001" };

describe("RequisitosCirugia", () => {
  it("dice qué falta para apartar; la donación y el material no cuentan", () => {
    const html = renderToStaticMarkup(
      <RequisitosCirugia zona="America/Tijuana" cirugia={pendiente} protocolo={P} version={1} />,
    );
    expect(html).toContain("Para apartar falta: Valoración preoperatoria, Laboratorios");
    expect(html).toContain("Donación de hemocomponentes");
    expect(html).toContain("No impide apartar");
    expect(html).toContain("Sin confirmar · no impide apartar");
    // Sin permiso de edición: se lee, sin casillas ni botones de donadores.
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain('role="radiogroup"');
    expect(html).toContain("<b>0</b> donadores");
  });

  it("lista para apartar aunque no haya donadores", () => {
    const listo = {
      ...P,
      completo: true,
      falta: [],
      vpo: true,
      labs: true,
      material: "no_requiere" as const,
    };
    const html = renderToStaticMarkup(
      <RequisitosCirugia
        zona="America/Tijuana"
        cirugia={pendiente}
        protocolo={listo}
        version={1}
      />,
    );
    expect(html).toContain("Lista para apartar");
    expect(html).toMatch(/data-requisito="donacion"[\s\S]*data-tono="aviso"/);
  });

  it("junto a los donadores de la mesa dice los que cuenta Piso", () => {
    const pinta = (contestado: boolean, compacto: boolean) =>
      renderToStaticMarkup(
        <RequisitosCirugia
          zona="America/Tijuana"
          cirugia={pendiente}
          protocolo={{
            ...P,
            donadoresPiso: { pedidos: 2, llegaron: 1, sinNumero: false, contestado },
          }}
          version={1}
          compacto={compacto}
        />,
      );
    for (const compacto of [false, true]) {
      expect(pinta(true, compacto)).toContain("En Piso · Donadores: 1 de 2");
      expect(pinta(false, compacto)).not.toContain("En Piso");
    }
    expect(pinta(true, false)).toContain("<b>0</b> donadores");
  });

  it("el servicio dueño palomea el protocolo y los donadores (0 · 1 · 2)", () => {
    const html = renderToStaticMarkup(
      <RequisitosCirugia
        zona="America/Tijuana"
        cirugia={pendiente}
        protocolo={{ ...P, donadores: 1 }}
        version={1}
        edicion={{ protocolo: true, donadores: true }}
      />,
    );
    expect(html.match(/role="checkbox"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Donadores de hemocomponentes"');
    expect(html).toMatch(/aria-checked="true" aria-label="1 donador"/);
  });

  it("lo de Piso se lee de Piso", () => {
    const piso = {
      ...P,
      vpo: null,
      vpa: null,
      labs: null,
      editable: false,
      falta: ["Falta la VPO"],
    };
    const html = renderToStaticMarkup(
      <RequisitosCirugia
        zona="America/Tijuana"
        cirugia={{ tipo: "estancia", id: pendiente.id }}
        protocolo={piso}
        version={1}
        edicion={{ protocolo: true, donadores: true }}
      />,
    );
    expect(html).toContain("Se ve en Piso");
    expect(html).toContain("Para apartar falta: VPO");
    expect(html).not.toContain('role="checkbox"');
    expect(html).toContain('role="radiogroup"');
  });

  it("compacto: pastillas para la cola", () => {
    const html = renderToStaticMarkup(
      <RequisitosCirugia
        zona="America/Tijuana"
        cirugia={pendiente}
        protocolo={P}
        version={1}
        compacto
      />,
    );
    expect(html).toContain("rq-compacto");
    expect(html).toContain(">VPO<");
    expect(html).toContain("Falta: Valoración preoperatoria, Laboratorios");
  });
});

describe("IconoServicio", () => {
  it("anuncia el servicio, se pinta en su color cuando va solo y nada sin icono", () => {
    const html = renderToStaticMarkup(
      <IconoServicio
        icono="fractura"
        etiqueta="Traumatología"
        tamano={20}
        enColor={{ color: 0, opera: true }}
      />,
    );
    expect(html).toContain('aria-label="Traumatología"');
    expect(html).toContain('data-icono="fractura"');
    expect(html).toContain("light-dark(");
    expect(renderToStaticMarkup(<IconoServicio icono={null} etiqueta="X" />)).toBe("");
    const chico = renderToStaticMarkup(
      <IconoServicio icono="bolsa" etiqueta="BS" tamano={14} decorativo />,
    );
    expect(chico).toContain('aria-hidden="true"');
    expect(chico).not.toContain("aria-label");
  });
});
