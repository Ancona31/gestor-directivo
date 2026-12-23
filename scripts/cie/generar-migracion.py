#!/usr/bin/env python3
"""Genera las migraciones de datos de los catálogos CIE-10 y CIE-9 completos (Quirófano, Q2C).

Fuente oficial: Secretaría de Salud, DGIS / CEMECE, catálogos de la NOM-024-SSA3-2012. Son
catálogos públicos de referencia, no datos de pacientes.

  CIE-10 (rev. abril 2024)
    página   http://www.dgis.salud.gob.mx/contenidos/intercambio/diagnostico_gobmx.html
    archivo  http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/DIAGNOSTICOS_20240416.zip
    hoja     CIE-ABRIL-2024
  CIE-9-MC (febrero 2024)
    página   http://www.dgis.salud.gob.mx/contenidos/intercambio/procedimientos_gobmx.html
    archivo  http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/PROCEDIMIENTO_202402.xlsx
    hoja     Catálogo-CIE9MC

Descargados el 11-dic-2026; las sumas SHA-256 de abajo son las de esa descarga. Si la DGIS
publica otra versión, se descarga, se actualizan URL, fecha y sumas aquí y se genera de nuevo:
la migración resultante es lo que se revisa y se guarda (nueva, con otro número; las ya
aplicadas no se reescriben).

Uso (sin dependencias: zipfile y xml.etree; los archivos descargados son datos no confiables,
por eso se corre con -I y desde fuera de su carpeta):

  python3 -I scripts/cie/generar-migracion.py \\
      --cie10 /ruta/DIAGNOSTICOS_20240416.zip --cie9 /ruta/PROCEDIMIENTO_202402.xlsx \\
      --salida supabase/migrations

Escribe 0881_cie10_completo_<letras>.sql y 0882_… (la CIE-10 en partes de menos de 1 MB) y
0883_cie9_completo.sql. Formato canónico: CIE-10 «S720» → «S72.0»; CIE-9 «7935» → «79.35»,
«00A1» → «00.A1», «793» → «79.3», «79» → «79».
"""

import argparse
import hashlib
import io
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

FUENTES = {
    "cie10": {
        "url": "http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/DIAGNOSTICOS_20240416.zip",
        "sha256": "48057dc8e5121b465ad63a645f583a2035860a2b8f4eab3ed29b7ea09923332d",
        "hoja": "CIE-ABRIL-2024",
        "version": "CIE-10, revisión abril 2024 (DGIS)",
    },
    "cie9": {
        "url": "http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/PROCEDIMIENTO_202402.xlsx",
        "sha256": "da082b9e036e5e8a219f33f888b0de2b459d93fff4c631627a3ce51b55ee5829",
        "hoja": "Catálogo-CIE9MC",
        "version": "CIE-9-MC, febrero 2024 (DGIS)",
    },
}
FECHA_DESCARGA = "11-dic-2026"
TOPE_BYTES = 1_000_000  # cada archivo de datos por debajo de 1 MB (plan técnico §6)

# ── Lector mínimo de .xlsx ──────────────────────────────────────────────────────
_M = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
_PR = "http://schemas.openxmlformats.org/package/2006/relationships"
_NS = {"m": _M}


def _abrir(ruta):
    z = zipfile.ZipFile(ruta)
    if "xl/workbook.xml" not in z.namelist():
        # La DGIS publica la CIE-10 como un .zip con un solo .xlsx dentro.
        dentro = [n for n in z.namelist() if n.lower().endswith(".xlsx")]
        if len(dentro) != 1:
            sys.exit(f"{ruta}: se esperaba un solo .xlsx dentro del .zip, hay {dentro}")
        z = zipfile.ZipFile(io.BytesIO(z.read(dentro[0])))
    return z


def _texto(nodo):
    return "".join(t.text or "" for t in nodo.iter(f"{{{_M}}}t"))


def _columna(ref):
    n = 0
    for c in re.match(r"[A-Z]+", ref).group(0):
        n = n * 26 + (ord(c) - 64)
    return n - 1


def leer_hoja(ruta, nombre_hoja):
    """Filas de la hoja como dicts encabezado → texto (la primera fila es el encabezado)."""
    z = _abrir(ruta)
    libro = ET.fromstring(z.read("xl/workbook.xml"))
    rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    destino = {r.get("Id"): r.get("Target") for r in rels.iter(f"{{{_PR}}}Relationship")}
    hojas = {h.get("name"): h.get(f"{{{_R}}}id") for h in libro.find("m:sheets", _NS)}
    if nombre_hoja not in hojas:
        sys.exit(f"{ruta}: no existe la hoja {nombre_hoja!r} (hay {list(hojas)})")
    camino = destino[hojas[nombre_hoja]].lstrip("/")
    if not camino.startswith("xl/"):
        camino = "xl/" + camino
    compartidas = []
    if "xl/sharedStrings.xml" in z.namelist():
        sst = ET.fromstring(z.read("xl/sharedStrings.xml"))
        compartidas = [_texto(si) for si in sst.findall("m:si", _NS)]
    crudas = []
    for fila in ET.fromstring(z.read(camino)).iter(f"{{{_M}}}row"):
        valores = {}
        for c in fila.findall("m:c", _NS):
            tipo = c.get("t")
            if tipo == "s":
                v = compartidas[int(c.find("m:v", _NS).text)]
            elif tipo == "inlineStr":
                v = _texto(c.find("m:is", _NS))
            else:
                nodo = c.find("m:v", _NS)
                v = nodo.text if nodo is not None else ""
            valores[_columna(c.get("r"))] = " ".join((v or "").split())
        crudas.append(valores)
    encabezados = [crudas[0].get(i, "") for i in range(max(crudas[0]) + 1)]
    return [
        {e: v.get(i, "") for i, e in enumerate(encabezados) if e}
        for v in crudas[1:]
        if any(v.values())
    ]


# ── Conversión ──────────────────────────────────────────────────────────────────
def sha256(ruta):
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(1 << 16), b""):
            h.update(bloque)
    return h.hexdigest()


def sql_texto(t):
    return "'" + t.replace("'", "''") + "'"


def cie10_canonico(clave):
    return clave if len(clave) == 3 else clave[:3] + "." + clave[3:]


def cie9_canonico(clave):
    return clave if len(clave) == 2 else clave[:2] + "." + clave[2:]


def filas_cie10(ruta):
    filas = leer_hoja(ruta, FUENTES["cie10"]["hoja"])
    salida, descartadas = [], []
    for f in filas:
        clave = f["CATALOG_KEY"].upper()
        if not re.fullmatch(r"[A-Z][0-9]{2}[0-9A-Z]?", clave):
            descartadas.append(clave)  # el renglón 9999 de relleno
            continue
        if f["VALID"] not in ("SI", "NO") or not f["NOMBRE"]:
            sys.exit(f"CIE-10 {clave}: VALID o NOMBRE inesperados: {f['VALID']!r} {f['NOMBRE']!r}")
        salida.append((cie10_canonico(clave), f["NOMBRE"], f["VALID"] == "SI"))
    codigos = [c for c, _, _ in salida]
    if len(codigos) != len(set(codigos)):
        sys.exit("CIE-10: claves repetidas")
    return len(filas), salida, descartadas


def filas_cie9(ruta):
    filas = leer_hoja(ruta, FUENTES["cie9"]["hoja"])
    salida, descartadas, vistas = [], [], set()
    for f in filas:
        clave = f["CATALOG_KEY"].upper()
        if not re.fullmatch(r"[0-9]{2}[0-9A-Z]{0,2}", clave):
            sys.exit(f"CIE-9: clave inesperada {clave!r}")
        if clave in vistas:
            # Los encabezados de capítulo («OPERACIONES SOBRE EL OJO (08 - 16)») vienen todos
            # con la clave 00; se queda el primero, que es la sección 00 de verdad.
            descartadas.append(f"{clave} {f['PRO_NOMBRE']}")
            continue
        vistas.add(clave)
        tipo = f["PROCEDIMIENTO_TYPE"] or None
        if tipo not in (None, "Q", "D", "T"):
            sys.exit(f"CIE-9 {clave}: PROCEDIMIENTO_TYPE inesperado {tipo!r}")
        sexo = {"0": None, "1": "hombre", "2": "mujer"}.get(f["SEX_TYPE"], "?")
        if sexo == "?":
            sys.exit(f"CIE-9 {clave}: SEX_TYPE inesperado {f['SEX_TYPE']!r}")
        # Válido = procedimiento de cuatro posiciones con tipo; secciones y categorías son títulos.
        salida.append((cie9_canonico(clave), f["PRO_NOMBRE"], tipo, sexo))
    return len(filas), salida, descartadas


ENCABEZADO_CIE10 = """-- Catálogo CIE-10 completo ({parte}): datos de referencia, no de pacientes.
-- Fuente: {version}, {url}
-- (hoja {hoja}; descargado el {fecha}; SHA-256 {sha}).
-- Generado por scripts/cie/generar-migracion.py: no se edita a mano.
--
-- Idempotente: un código nuevo entra con la descripción en tipo oración; uno que ya existe (los
-- 126 de ortopedia de 0008, con sus sinónimos) solo recibe el texto oficial y si es válido: su
-- descripción, sinónimos, región y lado no se tocan. Volver a correrla no cambia ninguna fila.
-- El lado (admite_lado) se fija al entrar con la misma regla de 0045 (extremidades, cadera…).
create or replace function pg_temp.oracion(t text) returns text language sql immutable as $$
  select translate(upper(left(b, 1)), 'áéíóúüñ', 'ÁÉÍÓÚÜÑ') || substr(b, 2)
    from (select regexp_replace(regexp_replace(
                   lower(translate(t, 'ÁÉÍÓÚÜÑ', 'áéíóúüñ')),
                   '\\s+([.,;:])', '\\1', 'g'),
                   '([.;:])([a-záéíóúüñ])', '\\1 \\2', 'g') as b) x
$$;

insert into public.cat_diagnosticos as d (cie10, descripcion, descripcion_oficial, valido, admite_lado)
select v.cie10, pg_temp.oracion(v.nombre), v.nombre, v.valido,
       v.cie10 ~ '^S[4-9]' or v.cie10 in ('S32.4', 'G56.0', 'T79.6')
         or v.cie10 ~ '^M(00|16|17|19|20|65|67|71|72|75|77|84|86|87)' or v.cie10 ~ '^T84'
  from (values
"""

PIE_CIE10 = """  ) as v (cie10, nombre, valido)
on conflict (cie10) do update
  set descripcion_oficial = excluded.descripcion_oficial, valido = excluded.valido
  where (d.descripcion_oficial, d.valido) is distinct from (excluded.descripcion_oficial, excluded.valido);
"""

ENCABEZADO_CIE9 = """-- Catálogo CIE-9-MC completo de procedimientos: datos de referencia, no de pacientes.
-- Fuente: {version}, {url}
-- (hoja {hoja}; descargado el {fecha}; SHA-256 {sha}).
-- Generado por scripts/cie/generar-migracion.py: no se edita a mano.
--
-- {n} renglones de {total}: los {desc} encabezados de capítulo vienen todos con la clave 00 y
-- se omiten (la sección 00 de verdad es la primera). Válido = procedimiento de cuatro posiciones
-- con tipo (Q quirúrgico, D diagnóstico, T terapéutico); secciones y categorías son títulos.
-- Idempotente: volver a correrla no cambia ninguna fila.
-- En la CIE-9 el punto separa el sitio («…FIJACIÓN INTERNA. FÉMUR»): se muestra con coma.
create or replace function pg_temp.oracion(t text) returns text language sql immutable as $$
  select translate(upper(left(b, 1)), 'áéíóúüñ', 'ÁÉÍÓÚÜÑ') || substr(b, 2)
    from (select regexp_replace(regexp_replace(regexp_replace(regexp_replace(
                   lower(translate(t, 'ÁÉÍÓÚÜÑ', 'áéíóúüñ')),
                   '\\.+\\s*,', ',', 'g'),
                   '\\s*\\.+\\s*$', ''),
                   '\\s*\\.+\\s*', ', ', 'g'),
                   '\\s+,', ',', 'g') as b) x
$$;

insert into public.cat_cie9 as c (codigo, descripcion, descripcion_oficial, valido, tipo, sexo)
select v.codigo, pg_temp.oracion(v.nombre), v.nombre, v.tipo is not null, v.tipo, v.sexo
  from (values
"""

PIE_CIE9 = """  ) as v (codigo, nombre, tipo, sexo)
on conflict (codigo) do update
  set descripcion_oficial = excluded.descripcion_oficial, valido = excluded.valido,
      tipo = excluded.tipo, sexo = excluded.sexo
  where (c.descripcion_oficial, c.valido, c.tipo, c.sexo)
        is distinct from (excluded.descripcion_oficial, excluded.valido, excluded.tipo, excluded.sexo);
"""


def renglones(valores):
    return ",\n".join("    (" + ", ".join(v) + ")" for v in valores) + "\n"


def partes_cie10(filas, encabezado):
    """Parte la CIE-10 por letra inicial, en archivos de menos de TOPE_BYTES."""
    por_letra = {}
    for f in filas:
        por_letra.setdefault(f[0][0], []).append(f)
    partes, actual = [], []
    for letra in sorted(por_letra):
        prueba = actual + por_letra[letra]
        tam = len((encabezado + renglones(map(valores_cie10, prueba)) + PIE_CIE10).encode())
        if actual and tam >= TOPE_BYTES:
            partes.append(actual)
            actual = list(por_letra[letra])
        else:
            actual = prueba
    partes.append(actual)
    return partes


def valores_cie10(f):
    return (sql_texto(f[0]), sql_texto(f[1]), "true" if f[2] else "false")


def valores_cie9(f):
    return (
        sql_texto(f[0]),
        sql_texto(f[1]),
        sql_texto(f[2]) if f[2] else "null",
        sql_texto(f[3]) if f[3] else "null",
    )


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--cie10", required=True)
    p.add_argument("--cie9", required=True)
    p.add_argument("--salida", required=True)
    a = p.parse_args()

    for clave, ruta in (("cie10", a.cie10), ("cie9", a.cie9)):
        suma = sha256(ruta)
        if suma != FUENTES[clave]["sha256"]:
            sys.exit(
                f"{ruta}: SHA-256 {suma} no es el de la descarga anotada "
                f"({FUENTES[clave]['sha256']}). Si la DGIS publicó otra versión, actualiza "
                "FUENTES y FECHA_DESCARGA en este guion."
            )

    total10, cie10, desc10 = filas_cie10(a.cie10)
    total9, cie9, desc9 = filas_cie9(a.cie9)
    f10 = FUENTES["cie10"]
    f9 = FUENTES["cie9"]

    escritos = []
    base = ENCABEZADO_CIE10.format(
        parte="letras A a Z", version=f10["version"], url=f10["url"], hoja=f10["hoja"],
        fecha=FECHA_DESCARGA, sha=f10["sha256"],
    )
    partes = partes_cie10(cie10, base)
    if len(partes) > 2:
        sys.exit("La CIE-10 necesita más de dos partes: revisa la numeración de las migraciones.")
    for numero, parte in zip((881, 882), partes):
        a_, z_ = parte[0][0][0], parte[-1][0][0]
        nombre = f"0{numero}_cie10_completo_{a_.lower()}_{z_.lower()}.sql"
        texto = (
            ENCABEZADO_CIE10.format(
                parte=f"letras {a_} a {z_}", version=f10["version"], url=f10["url"],
                hoja=f10["hoja"], fecha=FECHA_DESCARGA, sha=f10["sha256"],
            )
            + renglones(map(valores_cie10, parte))
            + PIE_CIE10
        )
        escritos.append((nombre, texto, len(parte)))

    texto9 = (
        ENCABEZADO_CIE9.format(
            version=f9["version"], url=f9["url"], hoja=f9["hoja"], fecha=FECHA_DESCARGA,
            sha=f9["sha256"], n=len(cie9), total=total9, desc=len(desc9),
        )
        + renglones(map(valores_cie9, cie9))
        + PIE_CIE9
    )
    escritos.append(("0883_cie9_completo.sql", texto9, len(cie9)))

    for nombre, texto, n in escritos:
        ruta = os.path.join(a.salida, nombre)
        with open(ruta, "w", encoding="utf-8", newline="\n") as f:
            f.write(texto)
        tam = len(texto.encode())
        if tam >= TOPE_BYTES:
            sys.exit(f"{nombre}: {tam} bytes, pasa de 1 MB")
        print(f"{nombre}: {n} renglones, {tam} bytes")

    print(
        f"CIE-10: {total10} renglones en la hoja, {len(cie10)} cargados "
        f"({sum(1 for f in cie10 if f[2])} válidos), descartados {desc10}"
    )
    print(
        f"CIE-9: {total9} renglones en la hoja, {len(cie9)} cargados "
        f"({sum(1 for f in cie9 if f[2])} válidos), descartados {len(desc9)} encabezados de capítulo"
    )


if __name__ == "__main__":
    main()
