import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Fecha } from "./Fecha";

const verla = (enPiso: boolean, llamar = true) =>
  renderToStaticMarkup(
    <Fecha
      cirugia={{
        estado: "con_fecha",
        fecha: "2027-01-06",
        hora: "08:00",
        llamar,
        faltan: [],
        valoraciones: [],
        pidio: false,
      }}
      revisar={null}
      enPiso={enPiso}
      pedir={async () => ({ lo: null, error: null })}
      alVolver={() => {}}
    />,
  );

describe("mi fecha de cirugía", () => {
  it("dice el día, la hora y que puede cambiar", () => {
    for (const enPiso of [true, false]) {
      const html = verla(enPiso);
      expect(html).toContain("Miércoles 6 de enero");
      expect(html).toContain("8:00 de la mañana");
      expect(html).toContain("Puede cambiar sin previo aviso");
    }
  });

  it("que esté atento al teléfono, solo a quien no está internado y dejó uno", () => {
    expect(verla(false)).toContain("Esté atento al teléfono que le dio a su médico");
    expect(verla(true)).not.toContain("teléfono");
    expect(verla(false, false)).not.toContain("teléfono");
  });
});
