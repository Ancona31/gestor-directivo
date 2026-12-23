# Q2C · Catálogos CIE-10 y CIE-9 completos

Rama local `q2c-catalogos-cie`, sale de `origin/quirofano` (c365e89). Sin push ni PR. Migraciones
0880–0885. Catálogos públicos de la DGIS (no son datos de pacientes). Nada de PHEDS ni de otros
sistemas del IMSS.

**Referencias:** plan técnico §6 y §7.3 (Q2C), `docs/especificacion/origen/colegiada.md` §12,
`quirofano-colegiada.md` §6.2.

## Fuente

| Catálogo | Archivo (descargado el 11-dic-2026) | SHA-256 |
|---|---|---|
| CIE-10, rev. abril 2024 | `http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/DIAGNOSTICOS_20240416.zip` (2.9 MB, hoja `CIE-ABRIL-2024`) | `48057dc8e5121b465ad63a645f583a2035860a2b8f4eab3ed29b7ea09923332d` |
| CIE-9-MC, feb 2024 | `http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/PROCEDIMIENTO_202402.xlsx` (0.5 MB, hoja `Catálogo-CIE9MC`) | `da082b9e036e5e8a219f33f888b0de2b459d93fff4c631627a3ce51b55ee5829` |

El guion `scripts/cie/generar-migracion.py` (sin dependencias, `python3 -I`) comprueba las dos
sumas, lee los `.xlsx` y escribe 0881–0883; correrlo de nuevo da exactamente los mismos archivos.

**Conteos reales** (el plan decía 14 497 y 4 978):
- CIE-10: 14 498 renglones; se carga **14 497** (se omite el `9999` de relleno). Válidos 12 551;
  1 811 categorías de tres caracteres y 136 de cuatro que la DGIS marca no válidas.
- CIE-9: 4 978 renglones, pero **16 son encabezados de capítulo** («OPERACIONES SOBRE EL OJO
  (08 - 16)»…) que la DGIS publica todos con la clave `00`. Se queda el primero (la sección 00 de
  verdad) y se cargan **4 962**; válidos 3 968 (procedimientos de cuatro posiciones con tipo
  Q/D/T: 2 686 quirúrgicos); 994 secciones y categorías quedan como títulos.

## Qué se construyó

- **0880** `cat_diagnosticos` + `descripcion_oficial` y `valido`; tabla global **`cat_cie9`**
  (código canónico `79.35`, `00.A1`, `01.6X`; `descripcion` en tipo oración, `descripcion_oficial`,
  `valido`, `tipo`, `sexo`, `sinonimos`, columnas de búsqueda e índices iguales a
  `cat_diagnosticos`); RLS activa y forzada, solo lectura (jefe, personal, quirófano, como
  `diagnosticos_leer`); `app.normalizar_cie9`; **`app.buscar_cie9(texto, limite)`** (security
  definer; el servicio sale de la sesión en su primera línea; primero los procedimientos del
  servicio con `cie9mc`, luego la CIE-9; código tecleado, todas las palabras, parecido; títulos solo
  por código; kiosko, pantalla, proveedor y anon nada; la colegiada solo el global).
- **0881–0882** CIE-10 (A–W 956 KB y X–Z 270 KB: cada archivo bajo 1 MB) y **0883** CIE-9 (379 KB).
  Upsert idempotente: lo nuevo entra; lo existente (los 126 de 0008) solo recibe texto oficial y
  `valido`. Descripción, sinónimos, región y lado de los 126: intactos (huella md5 idéntica a la
  de antes). El lado (`admite_lado`) de los códigos nuevos sigue la regla de 0045.
- **0884** llave de `cirugias.procedimiento_planeado_cie9`/`_realizado_cie9` → `cat_cie9`, solo si
  Q0 ya creó las columnas (aquí no existen; integradas, Q0 corre antes y la llave se crea).
- **0885** (aparte, retirable) orden de `app.buscar_diagnosticos`: misma firma, mismos candidatos y
  misma `relevancia`; cambia solo el orden (abajo).
- **`BuscadorCie`** (`src/componentes/quirofano/`): se escribe, salen las opciones (220 ms tras la
  última tecla, como Piso), se elige con toque o con flechas, Inicio/Fin y Enter (combobox ARIA);
  Esc limpia; el código queda a la vista con «Cambiar» y el cursor pasa al texto libre
  (precargado con el del catálogo si estaba vacío). Lógica en `src/lib/dominio/quirofano/cie.ts`,
  lecturas en `src/lib/datos/quirofano/cie.ts` (`buscarCie10` usa la misma función de Piso).
  Sin pantalla que lo use todavía (la conectan Q2A/Q2B).
- `cat_cie9` → «conservar» en `vaciar-pacientes.sql` y en `probar-vaciar.sh`; guardas 8, 12, 17,
  18 y 19 al día.

## Por qué «colles» traía «calles y carreteras»

En llano: el catálogo completo trae el capítulo XX de **causas externas** (V01–Y98: «disparo de
arma corta, calles y carreteras»…) y la búsqueda acepta palabras **parecidas** para tolerar errores
de tecleo; «colles» y «calles» difieren en una letra. Con los 126 de ortopedia no había vecinos así.

**Regla de orden de 0885** (nada se excluye): 0) el código tecleado, válidos primero;
1) ortopedia (los 126 con sinónimos) con todas las palabras; 2) el resto con todas las palabras;
3) ortopedia que solo se parece; 4) el resto que solo se parece; en 2 y 4, válidos primero y causas
externas (V–Y) al final; dentro de cada grupo, la relevancia de siempre.

Cifras sobre 442 búsquedas (cada sinónimo y descripción de 0008 y búsquedas frecuentes), 8
resultados cada una:

| | Catálogo 126 (hoy) | Completo, orden de 0007 | Completo + 0885 |
|---|---|---|---|
| Primer resultado distinto al de hoy | — | **37** | **0** |
| Causas externas en los 8 primeros | 0 | 22 (en 6 búsquedas) | 10 (en 4, siempre detrás de lo de ortopedia) |
| Categorías de 3 caracteres (no válidas) en los 8 | 0 | 301 | 53 |
| «colles»: causas externas en los 8 | 0 | 7 | 0 |

Las siete del plan con 0885: «fractura humero» S42.3 · «fx cadera» S72.0 · «colles» S52.5 · «S72»
S72.0 (antes del ajuste salía la categoría S72) · «diabetes» E23.2 (antes no salía nada) · «fra»
S32.1 · «gonartrosis» M17.1.

## Tiempos (Postgres 16 local, catálogo completo, mediana de 30)

| Búsqueda | 126 (hoy) | Completo, 0007 | Completo + 0885 |
|---|---|---|---|
| fractura humero | 2.0 ms | 7.7 | 8.4 |
| fx cadera | 2.0 | 7.8 | 8.5 |
| colles | 0.3 | 25.5 | 26.1 |
| S72 | 0.1 | 1.4 | 1.5 |
| diabetes | 0.1 | 3.6 | 3.8 |
| fra | 1.7 | 11.0 | 11.4 |
| gonartrosis | 0.3 | 2.9 | 2.9 |

Sigue instantáneo: lo más lento (26 ms) es una décima de la espera de 220 ms tras la última tecla.
`app.buscar_cie9` «reduccion abierta femur»: bajo 50 ms (la prueba lo exige). La prueba 880 tiene
tope de 50 ms por búsqueda (la mejor de tres).

**Tamaño y tiempo de carga:** migraciones de datos 1.6 MB en total; tabla de diagnósticos 13 MB
con índices, `cat_cie9` 6 MB. Cargar 0880–0883: 0.05 + 5.4 + 1.4 + 2.1 s. Recrear la base local
(`bd-local.sh reiniciar`) pasó de 10 s a 23 s; la prueba 880 tarda 13 s (vuelve a correr las tres
migraciones de datos para probar idempotencia). `bd:todo` completo: 216 s. `supabase:probar`: 259 s.

## Verificación

- `npm run lint` ✓ · `npm run tipos` ✓ · `npm run formato:verificar` ✓ ·
  `BASE_REF=origin/develop npm run verificar` ✓ · `npm run pruebas` ✓ (174 archivos, 1 825
  pruebas) · `npm run build` ✓ · `BD_LOCAL=gestor_q2c npm run bd:todo` ✓ (161 de 161) ·
  `supabase:probar` con stack propio `argus-q2c` (54510/54511) ✓ (161 de 161) · `tipos:bd`
  regenerado (solo cambia lo de Q2C) · `scripts/probar-vaciar.sh` ✓ (116 s).
- e2e COMPLETA (`npm run e2e -- --trace off`, stack propio, 58 min): **551 pasan, 25 fallan,
  164 se saltan**. De las 25: 23 son pruebas WebKit y fallan al lanzar el navegador (este
  contenedor no tiene WebKit: `Executable doesn't exist at /opt/pw-browsers/webkit-2359`; en CI sí
  se instala). `pase-de-visita.spec.ts:327` (Esc tras el teclado) pasa sola: intermitente.
  `acceso-sin-telegram.spec.ts:39` falla igual con `origin/quirofano` limpio compilado aparte
  (comprobado): no es de Q2C. Ninguna toca catálogos. Las capturas ajenas que reescribe la e2e se
  restauraron (no van en los commits).
- La prueba 880 falla sin 0885 (37 primeros resultados distintos) — comprobado.
- Dos pruebas viejas de Piso usaban `Z99.9` como «código que no existe» (ahora existe): cambiado a
  `A00.5`, que no está en la CIE-10 (013 y 100; solo el dato de prueba).

## Decisiones

- Nada se excluye del buscador de Piso: los no válidos y las causas externas solo bajan.
- CIE-9: los procedimientos del servicio sin `cie9mc` no salen en `buscar_cie9` (ahí se elige un
  código); el jefe puede ponérselo.
- `cat_cie9` se lee con la misma política que `cat_diagnosticos`; `buscar_cie9` deja buscar también
  a la colegiada (sin servicio, solo el global).
- En la CIE-9 el punto de la DGIS («…INTERNA. FÉMUR») se muestra como coma; el texto oficial se
  conserva tal cual en `descripcion_oficial`.

## Dudas para el orquestador

1. `diagnosticos_leer` y `cie9_leer` no incluyen el ámbito `colegiada`; Q4B tendrá que decidirlo
   para los dos a la vez.
2. La llave de 0884 depende del orden con Q0 (0850 < 0884): si Q0 cambia el nombre de las
   columnas, 0884 no hace nada y la prueba 880 no lo detecta (solo vigila esos dos nombres).
3. `buscar_diagnosticos` sigue sin comprobar sesión (como en 0007); no lo toqué.

## Encargo E2 para la sesión de Piso (en llano)

**Qué cambia:** el buscador del diagnóstico del censo (ingresar y corregir diagnóstico) ahora busca
en la CIE-10 completa (14 497 códigos) en lugar de los 126 de ortopedia. Los 126 siguen igual, con
sus sinónimos («fx cadera», «Colles»…), y para todo lo de ortopedia sale primero lo mismo que hoy
(probado con 442 búsquedas). Lo nuevo: aparecen diagnósticos de otras especialidades
(«diabetes», «apendicitis»), que antes daban «Sin resultados»; los títulos de tres caracteres
(«S72 Fractura del fémur») salen al final; los códigos nuevos de extremidades piden el lado igual
que los de ortopedia. Ninguna pantalla cambia.

**Qué debe revisar Piso:**
1. Que el ingreso y «Corregir diagnóstico» se sientan igual con búsquedas reales del servicio;
   si algo sale abajo, se arregla con un sinónimo (migración de datos como 0008), no con código.
2. Búsquedas que hoy no traen nada útil: «hernia discal» (la CIE-10 dice «trastorno de disco
   lumbar»), «pie diabético». Proponer sinónimos.
3. Las listas de «frecuentes en ortopedia» y las reglas por código (Hb de control, metas de
   tiempo, días de estancia) siguen con sus prefijos; con el catálogo completo puede elegirse un
   código hermano que antes no existía (p. ej. M16.3 o S42.8): revisar que los prefijos lo cubran.
4. Si Piso prefiere hacer el orden ella misma, 0885 se retira sin tocar la carga.

## Qué quedó fuera

- Pantallas que usan `BuscadorCie` (Q2A, Q2B, Q4B) y acciones del servidor que lo conecten.
- Sinónimos para la CIE-9 (la tabla tiene la columna; los sinónimos de ortopedia viven en
  `cat_procedimientos` del servicio).
