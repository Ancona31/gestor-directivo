# Layout de la cartilla (solo estructura)

Descripción de formato para el lector de cartilla del embudo de ingreso. Sin datos de personas: los ejemplos son inventados. La foto de referencia que envió el dueño no se guarda en el repo.

Hoja vertical, impresa, con sellos y a veces grapas o firmas encima del texto. Fotografía del titular arriba a la derecha.

## Bloque superior (recuadro, arriba a la izquierda)

Dos columnas con encabezado y valor debajo:

| Encabezado impreso | Valor | Formato |
|---|---|---|
| `No. SEG SOCIAL:` | `9900000137 - 2` | 10 dígitos, espacio, guion, espacio, 1 dígito verificador |
| `AGREGADO MEDICO` | `1M1990OR` | dígito 1–6, M/F, año de 4 dígitos, OR/ES/PE (8 caracteres, sin espacios) |

## IDENTIFICACIÓN (recuadro)

- `NOMBRE:` en dos renglones: primero los apellidos, debajo el o los nombres. En mayúsculas. Un sello puede cruzar esta zona.
- `UNIDAD MÉDICA:` (p. ej. `UMF 000`), `HORARIO:`, `CONSULTORIO No.` en casillas.

## DATOS GENERALES (recuadro)

- `CURP:` 18 caracteres. `EDAD:` en casilla, con ceros a la izquierda (`021`).
- `DOMICILIO:` calle y número; colonia/localidad; delegación/municipio; entidad federativa.
- `LUGAR Y FECHA DE NACIMIENTO:` ciudad, municipio, entidad; `DIA` `MES` `AÑO` en tres casillas.

## Qué lee la plataforma y cómo se comprueba

Solo se extraen nombre, NSS y agregado. El resto se usa únicamente para comprobar la lectura, y no se guarda:

- NSS: 10 dígitos + verificador. En el ejemplar de referencia el verificador coincide con el algoritmo de Luhn sobre los 10 dígitos (una sola muestra; confirmar con más cartillas).
- Agregado contra CURP y fecha de nacimiento: el año del agregado debe coincidir con el año de nacimiento; el sexo del agregado (M/F) con el de la CURP (H/M: H↔M masculino, M↔F femenino).
- Edad impresa contra año de nacimiento.
- Si algo no coincide o un sello tapa un dato: se marca "lectura dudosa" en ese campo; nunca se rellena por adivinanza. El usuario siempre revisa y confirma.

La imagen de la cartilla es temporal: se procesa y se descarta (tarea de purga pendiente en el módulo de archivos).
