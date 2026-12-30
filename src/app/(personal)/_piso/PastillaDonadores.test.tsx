import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PastillaDonadores } from "./PastillaDonadores";

const texto = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const cuenta = (id: string, comentario: string | null, en: string) => ({
  id,
  llegaron: 0,
  comentario,
  en,
  por: null,
});

describe("«Donadores» en la ficha", () => {
  it("con 0 y abierto, el último comentario va debajo", () => {
    const html = renderToStaticMarkup(
      <PastillaDonadores
        donadores={{
          pedidos: 2,
          llegaron: 0,
          sinNumero: false,
          contestado: true,
          abiertos: {
            p: [
              cuenta("a", "Vienen hoy", "2026-12-28T10:00:00Z"),
              cuenta("b", "Vienen mañana", "2026-12-29T10:00:00Z"),
            ],
          },
        }}
      />,
    );
    expect(texto(html)).toBe("|Donadores: 0 de 2|Vienen mañana|");
  });

  it("sin nada contestado no ocupa lugar", () => {
    expect(renderToStaticMarkup(<PastillaDonadores donadores={undefined} />)).toBe("");
  });
});
