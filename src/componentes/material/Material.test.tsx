import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { pedidoDe } from "@/lib/material/pedido";
import { borradorDeUsado, materialUsadoDe } from "@/lib/material/usado";
import {
  CapturaMaterialUsado,
  InsigniaMaterial,
  MarcaMaterial,
  rutaDelVale,
  TarjetaMaterial,
} from "./index";

const nada = () => {};
const base = {
  estado: "solicitado",
  abierto: true,
  solicitud_id: "m1",
  version: 1,
  nombre: "DHS",
  dia: "2026-12-30",
  opciones: [
    { id: "o1", orden: 1, nombre: "DHS", estado: "pendiente", renglones: [] },
    { id: "o2", orden: 2, nombre: "DCS", estado: "pendiente", renglones: [] },
  ],
};
const tarjeta = (extra: object, puede = true) =>
  renderToStaticMarkup(
    <TarjetaMaterial
      pedido={pedidoDe({ ...base, ...extra })}
      paciente="Ana Prueba"
      alPedir={puede ? nada : undefined}
      alMarcar={vi.fn()}
      rutaVale={rutaDelVale({ cirugiaId: "c1" })}
    />,
  );

describe("tarjeta de material", () => {
  it("solo la jefatura marca a mano", () => {
    expect(tarjeta({ es_jefe: true })).toMatch(/a mano/);
    expect(tarjeta({ es_jefe: false })).not.toMatch(/a mano/);
  });
  it("sin permiso de pedir es de solo lectura", () => {
    const sinPedir = { estado: "falta_pedir", solicitud_id: null, version: null, opciones: [] };
    expect(tarjeta(sinPedir)).toMatch(/Pedir/);
    expect(tarjeta(sinPedir, false)).not.toMatch(/>[^<]*Pedir material/);
  });
  it("«No requiere» sale mientras no haya pedido, también tras decir «Sí» por error", () => {
    const ver = (estado: string, extra: object = {}) =>
      renderToStaticMarkup(
        <TarjetaMaterial
          pedido={pedidoDe({ estado, abierto: true, opciones: [], ...extra })}
          paciente="Ana Prueba"
          alPedir={nada}
          alNoRequerir={nada}
        />,
      );
    expect(ver("sin_contestar")).toMatch(/<button[^>]*>.*No requiere/);
    expect(ver("falta_pedir")).toMatch(/class="mto-plano"[^>]*>No requiere/);
    expect(ver("falta_pedir", { abierto: false })).not.toContain("No requiere");
    expect(ver("solicitado", { en_texto: true, nombre: "Vale de Piso" })).not.toContain(
      "No requiere",
    );
    expect(ver("solicitado", { ...base })).not.toContain("No requiere");
  });
  it("cada vale es de su cirugía o de su estancia", () => {
    expect(rutaDelVale({ cirugiaId: "a" })).toBe("/api/material/vale?cirugia=a");
    expect(rutaDelVale({ estanciaId: "b" })).toBe("/api/material/vale?estancia=b");
  });
});

describe("insignia", () => {
  it("dice qué opción se confirmó; «No requiere» no lleva marca", () => {
    const ver = (n: React.ReactElement) => renderToStaticMarkup(n);
    expect(ver(<InsigniaMaterial estado="confirmado" opcion={2} nombre="DCS" />)).toContain(
      "Confirmado · opción 2: DCS",
    );
    expect(ver(<MarcaMaterial estado="no_requiere" />)).toBe("");
    expect(ver(<MarcaMaterial estado="solicitado" />)).toContain("Material: Solicitado");
  });
});

describe("material usado", () => {
  it("pide mm u orificios según la pieza", () => {
    const vista = materialUsadoDe({
      cirugia_id: "c",
      version: null,
      opciones: [
        {
          id: "o",
          orden: 1,
          nombre: "Placa",
          piezas: [
            { clave: "a", nombre: "Placa DCP", pide: "orificios" },
            { clave: "b", nombre: "Cortical", pide: "mm" },
          ],
        },
      ],
    });
    const html = renderToStaticMarkup(
      <CapturaMaterialUsado
        vista={vista}
        valor={borradorDeUsado(vista)}
        alCambiar={nada}
        piezas={vi.fn()}
      />,
    );
    for (const t of ["No se usó", "orif", "mm", "Agregar del catálogo"]) expect(html).toContain(t);
  });
});
