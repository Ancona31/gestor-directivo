# Iconos de los servicios del hospital (mesa de la colegiada)

Archivo: `src/componentes/quirofano/mesa/iconos/catalogo.ts` (46 iconos en 6 categorías; los pinta
`IconoServicio`). En lo impreso no hay iconos: solo siglas.

## Origen y licencia

- **Dibujo propio del proyecto** (Argus / Gestor Directivo): los símbolos `s-*` de la maqueta aprobada
  de la mesa (diciembre de 2026), una línea, caja de 24, trazo 1.7. En P5 se redibujaron los flojos:
  rodilla, columna, prótesis de cadera, tiroides, tráquea, hígado, colon y piel e injerto. Misma
  licencia que el resto del repositorio. No se copió ningún archivo de terceros.
- **Health Icons** (healthicons.org, repositorio `resolvetosavelives/healthicons`) se evaluó el
  19-dic-2026: su archivo `LICENSE` dice que los iconos (`public/icons`) son de dominio público bajo
  **CC0 1.0 Universal** (el código del sitio, MIT). **No se usan**: son contornos rellenos en caja de 48
  que a 14 px (el chip de Semana) quedan con trazos de ~0.6 px y no casan con el trazo de estos; los de
  más detalle (tiroides, columna) se vuelven una mancha. Algunas formas (hígado, intestino) sirvieron de
  referencia para redibujar a mano los propios; al ser CC0 no piden atribución, se anota por claridad.

## Reglas

- La clave (`servicios_hospital.icono`, `^[a-z0-9-]{1,40}$`) nunca cambia: la guarda la base. El nombre
  y las palabras del buscador sí.
- Iconos de fábrica: `app.mesa_icono_de_fabrica` (1150) y su espejo `ICONO_DE_FABRICA`.
- Un icono nuevo: dibujo de una línea en caja de 24, que se lea a 14 px en blanco sobre el chip.
