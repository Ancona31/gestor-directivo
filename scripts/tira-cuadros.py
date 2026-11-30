#!/usr/bin/env python3
"""Une cuadros sueltos en una tira horizontal con su rótulo (capturas de movimiento).

uso: tira-cuadros.py salida.jpg "título" "0 ms=cuadro0.png" "17 ms=cuadro1.png" ...
Cada cuadro se reduce a 360 px de alto. Requiere Pillow. Solo para documentación.
"""
import sys

from PIL import Image, ImageDraw

ALTO = 360
salida, titulo, *pares = sys.argv[1:]
cuadros = []
for p in pares:
    rotulo, ruta = p.split("=", 1)
    im = Image.open(ruta).convert("RGB")
    im = im.resize((round(im.width * ALTO / im.height), ALTO), Image.LANCZOS)
    cuadros.append((rotulo, im))
ancho = sum(im.width for _, im in cuadros) + 8 * (len(cuadros) + 1)
lienzo = Image.new("RGB", (ancho, ALTO + 52), (245, 245, 247))
d = ImageDraw.Draw(lienzo)
d.text((8, 6), titulo, fill=(30, 30, 30))
x = 8
for rotulo, im in cuadros:
    lienzo.paste(im, (x, 26))
    d.text((x + 2, ALTO + 32), rotulo, fill=(60, 60, 60))
    x += im.width + 8
lienzo.save(salida, quality=82)
