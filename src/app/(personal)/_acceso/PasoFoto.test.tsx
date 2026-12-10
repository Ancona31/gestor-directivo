import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EncuadreCirculo, FotoGuardada, PasoFoto } from "./PasoFoto";

/** Textos de la maqueta (sección «Foto de perfil», pasos 1, 2, 4 y 5), tal cual. Datos ficticios. */
const nada = () => {};
const guardar = async () => ({ ok: true as const, url: null });

describe("PasoFoto (0809)", () => {
  it("paso 1, residente: obligatoria, sin «Ahora no»", () => {
    const html = renderToStaticMarkup(
      <PasoFoto nombre="Dra. Nora Ficción Rey" obligatoria alTerminar={nada} guardar={guardar} />,
    );
    expect(html).toContain("Tu foto");
    expect(html).toContain("Los residentes necesitan foto para entrar.");
    expect(html).toContain(
      "Solo la ven quienes ya entraron a la app. Puedes cambiarla después en «Mi acceso».",
    );
    expect(html).toContain("Tomar foto");
    expect(html).toContain("Elegir de mis fotos");
    expect(html).not.toContain("Ahora no");
    // Iniciales, nunca foto, antes de tener una.
    expect(html).toContain(">NR<");
    expect(html).not.toContain("<img");
  });

  it("paso 2, médico de base: opcional, con «Ahora no»", () => {
    const html = renderToStaticMarkup(
      <PasoFoto
        nombre="Dr. Demo Ejemplo"
        obligatoria={false}
        alTerminar={nada}
        guardar={guardar}
      />,
    );
    expect(html).toContain("Así te reconocen tus compañeros en el pase y en el piso.");
    expect(html).toContain("Ahora no");
  });

  it("paso 3: cámara frontal del sistema y galería, solo imágenes", () => {
    const html = renderToStaticMarkup(
      <PasoFoto nombre="Ana Prueba" obligatoria alTerminar={nada} guardar={guardar} />,
    );
    expect(html).toMatch(/<input[^>]+type="file"[^>]+accept="image\/\*"[^>]+capture="user"/);
    expect(html).toMatch(/data-entrada="galeria"/);
  });

  it("Mi acceso › Cambiar foto: con la foto actual y sin «Ahora no»", () => {
    const html = renderToStaticMarkup(
      <PasoFoto
        nombre="Dra. Ana Prueba Ejemplo"
        obligatoria={false}
        variante="cambiar"
        fotoActual="https://ejemplo.invalid/firmada"
        alTerminar={nada}
        alCancelar={nada}
        guardar={guardar}
      />,
    );
    expect(html).toContain("Cambiar foto");
    expect(html).toContain("Solo la ven quienes ya entraron a la app.");
    expect(html).not.toContain("Ahora no");
    expect(html).toContain("Atrás");
    expect(html).toContain("<img");
  });

  it("paso 4, encuadre: caja de 260, círculo de 220 y barra de acercar", () => {
    const html = renderToStaticMarkup(
      <EncuadreCirculo url="blob:x" dims={{ ancho: 1200, alto: 900 }} alCambiar={nada} />,
    );
    expect(html).toContain('aria-label="Arrastra para mover la foto"');
    expect(html).toContain('aria-label="Acercar o alejar"');
    expect(html).toContain("width:260px;height:260px");
    expect(html).toContain("width:220px;height:220px");
    expect(html).toMatch(/type="range"[^>]+min="1"[^>]+max="3"/);
    expect(html).toContain("touch-none");
  });

  it("paso 5: «Foto guardada» con la foto en su círculo", () => {
    const html = renderToStaticMarkup(
      <FotoGuardada nombre="Dra. Nora Ficción Rey" foto="https://ejemplo.invalid/f" />,
    );
    expect(html).toContain("Foto guardada");
    expect(html).toContain('data-avatar="foto"');
    expect(html).toContain('role="status"');
  });
});
