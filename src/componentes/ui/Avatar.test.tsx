import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar } from "./Avatar";

describe("Avatar (0809: foto opcional)", () => {
  it("sin foto: solo iniciales, como siempre", () => {
    const html = renderToStaticMarkup(<Avatar texto="AP" semilla="x" />);
    expect(html).toContain(">AP</span>");
    expect(html).toContain('data-avatar="iniciales"');
    expect(html).not.toContain("<img");
    expect(html).toContain("size-10");
  });

  it("con foto: la foto encima de las iniciales (si no carga, quedan las iniciales)", () => {
    const html = renderToStaticMarkup(
      <Avatar texto="AP" foto="https://ejemplo.invalid/firmada?token=t" tamano="perfil" />,
    );
    expect(html).toContain('data-avatar="foto"');
    expect(html).toMatch(/<img[^>]+alt=""/);
    expect(html).toContain('="no-referrer"');
    expect(html).toContain("AP<img");
    expect(html).toContain("size-33");
    expect(html).toContain('aria-hidden="true"');
  });

  it("foto nula o vacía: iniciales", () => {
    expect(renderToStaticMarkup(<Avatar texto="AP" foto={null} />)).not.toContain("<img");
    expect(renderToStaticMarkup(<Avatar texto="AP" foto="" />)).not.toContain("<img");
  });
});
