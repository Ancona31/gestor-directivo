# t1 · Pase en teléfonos bajos y cama de 8 caracteres

Rama `t1-pase-colisiones-y-cama`, desde `origin/foundation`. Atiende dos defectos que Ángel
reportó el 4 dic con fotos de su iPhone.

## 1. `/hoy/pase`: textos encimados en pantallas bajas

**Causa raíz.**

- La tarjeta del teléfono (`TarjetaPase`, `article`) tenía alto fijo (`[&>article]:h-full`), con
  `overflow-hidden` y `flex-col`.
- Sus bloques podían encogerse:
  - Un hijo flex con `line-clamp`/`overflow-hidden` tiene alto mínimo efectivo 0.
  - El bloque de pendientes llevaba `min-h-0` explícito.
- Al faltar alto, el navegador repartía el déficit encogiendo los bloques por debajo de su
  contenido. El texto seguía pintándose fuera de la caja encogida:
  - El diagnóstico se cortaba a media línea.
  - La lista de pendientes se dibujaba encima de «Lo último».

**Arreglo.**

- Ningún bloque se encoge (`*:shrink-0`).
- La tarjeta se desplaza por dentro (`overflow-y-auto overscroll-y-contain`).
- Barra, filtros y tira quedan arriba; «＋ Pendiente» y «Visto» quedan abajo, fuera de la
  tarjeta.
- La pantalla ya era `fixed inset-0` con `env(safe-area-inset-*)`, que equivale a `dvh`; se
  dejó así.
- «Le falta» va compacto:
  - Rótulo y detalle en un renglón.
  - Lo que falta en dos renglones como mucho: las dos primeras cosas y luego «… y N más» aparte
    (`resumirFalta` en `src/lib/dominio/pase/pase.ts`). El recorte nunca esconde el «y N más».
  - La lista completa queda en `title` y en la ficha.
- En pantallas de 640 px o menos de alto cabe un pendiente menos a la vista (`cupoExtra`).
- Se conserva `lugarAviso` de foundation.

**Teléfono acostado (dato de Ángel: la colisión sale en horizontal).**

- A 844×390 o 667×375, el ancho pasa de 768 y el pase elegía la vista de computadora. Esa vista
  no se pensó para 375 px de alto: la tarjeta y sus botones quedaban fuera de la pantalla.
- Ahora la vista de computadora pide ancho **y** alto: `(min-width: 768px) and (min-height:
  500px)`. Esto aplica a la consulta de JS y a las clases CSS con la misma variante.
- Con el teléfono acostado se usa la vista del teléfono:
  - Barra arriba.
  - Tarjeta que se desplaza por dentro.
  - «＋ Pendiente» y «Visto» fijos abajo.
  - Márgenes `safe-area` de izquierda y derecha, por la muesca.
- Acostado (alto ≤ 460 y ancho ≥ 480), los filtros suben a la barra, entre «Salir» y «Censo».
  Así la tarjeta gana ese alto.
- Con el pase del teléfono encima, la página de atrás queda sin desplazarse
  (`overflow: hidden` en `html`, que se restaura al salir). Acostado, su pie y sus pestañas
  la hacían más alta que la pantalla.

**El control redondo flotante.**

- No es de la app:
  - El único fijo propio arriba a la derecha es «Terminar» (VigiladorSesion): una pastilla con
    texto, solo en sesión compartida.
  - El e2e comprueba con `elementFromPoint` que nada de la app tapa «Visto», «＋ Pendiente»,
    «Salir» ni «Paciente siguiente».
- Staging es un despliegue *preview* de Vercel (`…-git-develop-…vercel.app`). Ahí la **Vercel
  Toolbar** sale a quien tiene sesión de Vercel en ese navegador, como un círculo flotante
  arrastrable.
- Pendiente de decidir (ver preguntas abiertas).

**Comprobado.**

- `e2e/pase-de-visita.spec.ts` se corre a 390×560, 320×568 y 390×844, y acostado a 844×390,
  667×375 y 568×320, con un paciente con protocolo y 8 pendientes. Comprueba que:
  - Todos los controles están dentro de la pantalla y se pueden tocar (centro propio y toque de
    prueba de Playwright): «Visto», «＋ Pendiente», «Salir», «Censo», el paginador (anterior,
    siguiente y los puntos) y los filtros.
  - La tarjeta queda entre el paginador y «Visto», sin taparlos, con al menos 120 px de alto.
  - La tarjeta se desplaza con la rueda.
  - Las cajas de «Pendientes» y «Lo último» no se cruzan.
  - Ningún bloque queda encogido ni se encima con el siguiente.
  - Nada se sale a lo ancho y la página no se desplaza.
  - El diagnóstico ocupa renglones enteros.
  - «Le falta» ocupa 2 renglones o menos, con «y N más» a la vista.
  - Los controles de abajo quedan dentro de la pantalla y sin nada encima.
  - Al desplazar la tarjeta hasta el fondo, «y N más · abrir ficha» y «Lo último» quedan
    enteros.
- Capturas en `docs/capturas/t1-pase-colisiones/`:
  - `pase-390x560*.png`
  - `pase-320x568*.png` (arriba y desplazada al fondo)
  - `pase-390x844.png`
  - `pase-844x390*.png`, `pase-667x375*.png` y `pase-568x320*.png` (acostado)

## 2. La cama: hasta 8 caracteres

**En la app.**

- Contador visible «n/8» (naranja al llegar) y `maxLength` en todos los puntos donde se
  escribe la cama:
  - Ingreso: cama de otro servicio y «Otra cama».
  - Embudos de salidas y cambio de cama: los cuatro campos «Cama».
  - Catálogo del jefe: identificador y lista pegada; «Agregar» se apaga si alguna pasa de 8.
- «Dónde espera cama»:
  - «otro» hasta 12.
  - El detalle de recuperación hasta 20, y el de urgencias hasta 20 junto con su tipo.
- `src/lib/dominio/censo/cama.ts` concentra:
  - Los topes.
  - `anchoVisualCama` / `escalonCama`: elige entre normal, media y chica según el ancho visual,
    donde W y M cuentan más.

**En la base (0500).**

- Disparadores BEFORE que validan solo cuando el valor se **escribe**: alta, o cambio de ese
  campo. Lanzan 22023 con el hint `cama_larga` / `lugar_largo`, que `errorCenso` ya muestra
  como `dato_invalido`.
- Se aplican a:
  - `estancias.cama`
  - `camas.identificador`
  - `esperas_de_cama.detalle`: «otro» 12, el resto 20. Si es continuación de un tramo con el
    mismo detalle, se respeta.
- Las funciones antes recortaban en silencio a 20 o 40 caracteres.
  `unirDetalleUrgencias` ahora recorta a 20.

**Datos que ya existen.**

- No se recortan ni se renombran. Una cama es identidad: regla de cama única, catálogo e
  historial.
  - Recortar «AISLADO-A» y «AISLADO-B» a 8 las volvería la misma.
  - Un `CHECK … NOT VALID` se revalida en *cualquier* update de la fila, así que un egreso
    fallaría.
- Lo viejo se sigue leyendo; pantalla e impreso lo achican o lo cortan con «…».
- El paciente con cama larga se actualiza y se cambia de cama con normalidad. Solo el valor
  largo no se vuelve a escribir.
- Para listarlos están las consultas del encabezado de `0500_cama_hasta_8_caracteres.sql`.
- `supabase/demo/EJECUTAR` no se tocó: la demo no tiene camas de más de 8.

**Dónde se ve.**

- `TextoCama` (`src/componentes/censo/TextoCama.tsx`) achica en dos escalones y, como red,
  corta con «…».
- Se usa en:
  - El recuadro azul del pase.
  - `CajaCama`: censo en teléfono, ficha, Resumen de piso y egresos de hoy. Se ensancha hasta
    6.25 rem con camas anchas.
  - La tabla del censo: columna de 92 px.
  - Pendientes antiguos, modo pendientes, concentrado y tarjeta de entrega.

**Impreso.**

- `ajustarCama`, medida con la fuente incrustada: un renglón con la letra más grande que quepa;
  si no cabe, dos renglones.
  - En los formatos, los dos renglones caben en el alto de uno: la hoja no crece a dos páginas.
- Se usa en la celda del censo (3 estilos, 3 tamaños de letra, carta/A4/oficio) y en la celda
  «Cama» de los 7 formatos.
- `src/lib/pdf/plantillas/cama-larga.test.tsx` lo comprueba:
  - Con números.
  - Sobre el PDF real, con `pdftotext -bbox`, para «WWWWWWWW» y «AISLADO3».
- `datosLargos` de los formatos usa ahora «WWWWWWWW».

**e2e.**

- `e2e/cama-ocho-caracteres.spec.ts` comprueba que «WWWWWWWW» y «AISLADO3» caben enteras, sin
  «…»:
  - En el censo del teléfono, la ficha y el pase.
  - En la tabla y la ficha de computadora.
- También comprueba que el campo de cambio de cama no pasa de 8 y muestra «8/8».

## Verificación

Stack Supabase propio (`gd-t1-pase`, puertos 5732x) y `BD_LOCAL=gd_t1`.

- `lint`, `tipos`, `formato:verificar` y `build`: en verde.
- `pruebas`: 111 archivos, 1235 pruebas.
  - Se cambió `datosLargos` a «WWWWWWWW». Con ese cambio, la transfusión pasaba a 2 hojas.
  - Se corrigió en el impreso: los dos renglones caben en el alto de uno grande.
- `BASE_REF=origin/develop npm run verificar`: en verde.
- `bd:todo`: en verde. Se ajustaron dos pruebas viejas que escribían camas o detalles largos:
  - 182: un detalle de 41 caracteres; ahora debe fallar.
  - 243: «PASILLO-3» → «PASILLO3».
- `scripts/probar-demo.sh`: en verde.
- `scripts/bd-reloj.sh "07:02" "23:55"`: en verde.
- e2e completo en Chromium (`--trace off`): 365 pasaron, 133 saltadas y 1 falló.
  - La que falló fue `espera-cama` 0243: sembraba «PASILLO-9», de 9 caracteres. Se corrigió a
    «PASILLO9» y su archivo se volvió a correr: 6/6.
  - Después se corrieron aparte `pase-de-visita` y `cama-ocho-caracteres`, con los viewports
    acostados: 13/13.
- Se restauraron las capturas ajenas que el e2e reescribe (`m1-reingreso`,
  `m2-reingreso-familia`) y `supabase/config.toml`, y se borró `.env.local`.

## Preguntas abiertas

1. **Vercel Toolbar en staging.** ¿Se desactiva para el proyecto? Se puede hacer en Vercel ›
   Settings › General › Vercel Toolbar, o con `VERCEL_PREVIEW_FEEDBACK_ENABLED=0` en Preview. En
   el teléfono se puede arrastrar u ocultar.
2. **Camas largas que ya existan en staging.** ¿Se renombran a mano? Por ejemplo, «AISLADO TERCER
   PISO» → «AISL-3P». Las consultas están en 0500. No se hizo automático.
3. **Censo en teléfono.** Con una cama muy ancha («WWWWWWWW»), su recuadro se ensancha y el
   nombre de ese renglón empieza más a la derecha que los demás. ¿Basta así, o se prefiere letra
   más chica con ancho fijo?
