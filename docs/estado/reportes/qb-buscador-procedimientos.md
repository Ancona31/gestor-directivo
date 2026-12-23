# QB · Buscador de procedimientos que entiende al cirujano

Rama `qb-buscador-procedimientos` (desde `origin/develop`). Sin migraciones: todo en la app, con
`app.buscar_cie9` y la tabla global `cat_cie9` (0880–0883).

## Regla quirúrgica (A)

`src/lib/dominio/quirofano/procedimientos-quirurgicos.ts` · `esProcedimientoQuirurgico`. Un código
se ofrece en Quirófano si y solo si: es válido (cuatro posiciones), su capítulo es 00–86 y su tipo
DGIS es **Q**; con dos listas explícitas:

- **Fuera aunque sea Q:** `81.98` («otros procedimientos diagnósticos sobre estructura de
  articulación»). Los Q de 87–99 (radiocirugía 92.3x, 92.41, 95.10) caen por capítulo.
- **Dentro aunque sea D:** las biopsias que se hacen abiertas en la sala: toda «biopsia abierta»
  del catálogo (26), hueso `77.4x`, articulación `80.3x` y tejido blando `83.21`.

Con el catálogo cargado: quedan **2 726 de 3 968** válidos; salen **1 242** (radiología,
entrevistas, pruebas, terapias, biopsias cerradas, endoscopias diagnósticas…). La prueba lo cuenta
contra el archivo de 0883. Vale para todas las especialidades; ortopedia (76–84, 03.0x, 03.5x,
00.7x, 00.8x) solo sale primero. Se piden 40 resultados a la base y se muestran 8. Un código
exacto que no es cirugía no se ofrece.

## Diccionario del cirujano (B)

`src/lib/dominio/quirofano/procedimientos-jerga.ts`: **90 entradas** (artroplastias y revisiones,
columna por nivel —el nivel escrito C/T/L decide cervical, dorsal, lumbar o toracolumbar—, RAFI,
CRIF/clavillos, clavo centromedular y cefalomedular, DHS/DCS, fijador externo e Ilizarov, retiro de
material, injerto, osteotomía, hallux, artroscopia, menisco, LCA, manguito, Bankart, túnel del
carpo, tenorrafias, fasciotomía, amputaciones…). El sitio del hueso, la fractura o la articulación
sale de la región escrita (79.3 + radio = 79.32). Cada entrada trae un ejemplo probado. Los 315 códigos
posibles existen en `cat_cie9` y pasan la regla (prueba). Los niveles y el lado van al
complemento.

## Sugerencias (C)

`src/lib/servidor/quirofano/sugerencias-procedimiento.ts` + acción `sugerirProcedimiento`
(`src/lib/servidor/quirofano/procedimientos.ts`). SDK oficial `@anthropic-ai/sdk` 1.17.0, modelo
`claude-haiku-5-5`, `thinking: disabled`, `effort: low`, salida estructurada (`{codigos: string[]}`),
`max_tokens` 300, tiempo límite 6 s con cancelación, sin reintentos, URL base fija
(`api.anthropic.com`). Viaja solo lo escrito en el buscador (200 caracteres, sin cifras de 5+ ni
fechas) y hasta 60 candidatos «código | descripción» del catálogo. Todo código devuelto se valida
contra `cat_cie9` y la regla; lo demás se descarta. Sesión de personal (`capturaVigente`), freno de
10 por minuto por persona (`app.registrar_intento`), nada se guarda ni se registra. Sin
`ANTHROPIC_API_KEY`: «Sugerencias inteligentes no disponibles» y sigue la capa 1.

Se piden solas cuando el diccionario no reconoce nada y menos de dos opciones traen todas las
palabras (600 ms después de llegar lo local); si no, un toque en «Buscar con sugerencias».

## Interfaz (D)

`BuscadorProcedimiento` (sobre `BuscadorCie`) en la solicitud de consulta externa, urgencias y el
cierre. Al elegir: código oficial y «Complemento» precargado con lo escrito (los campos de texto
de siempre: `procedimiento_planeado_texto` / `procedimiento_texto`). La hoja de programar no elige
procedimiento (lo hereda de la solicitud o del censo). Piso (ingreso) sigue con su buscador.

## Operación

`ANTHROPIC_API_KEY` en Vercel (Production y Preview), solo servidor. `.env.example` y
`docs/operacion/primer-arranque.md` al día; `api.anthropic.com` en la lista blanca de
`scripts/verificar-frontera.mjs`.
