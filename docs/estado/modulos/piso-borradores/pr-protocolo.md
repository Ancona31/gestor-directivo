## Qué cambia

«Completar protocolo» ya no guarda sobre lo que otra persona capturó mientras se contestaba. Usa la misma regla, los mismos avisos y las mismas piezas del #364.

- **Cubre todo lo que se guarda ahí:** VPO, VPA, laboratorios y estudios (electrocardiograma y tórax).
- **Si otra persona cambió algo**, al retomar el embudo o con la pantalla abierta: se dice qué («Ya contestaron la VPO · Ahora: Apto con recomendaciones»), lo contestado sigue ahí y el primer guardado no pasa; con otro toque, sí. Un borrador que no dice qué se veía avisa igual.
- **Si con lo ajeno el protocolo quedó completo**, lo contestado sigue a la vista: se guarda con otro toque o se deja con «Aún no».
- **Si no se pudo leer lo de ahora**, se dice y no se guarda.
- **Si nadie cambió nada**, igual que antes: ni un toque más.
- **La valoración viaja con el pendiente que se vio** (`p_pendiente`), que la base ya acepta. Si no se pudo leer qué pendiente está abierto, es un error y no se guarda sin él.

### Los toques rápidos no guardan sobre lo que no se vio

En todos los embudos que usan esta pieza (grave, egreso, actualizar, otro servicio, valoraciones y «Completar protocolo»):

- Tras «No se guardó», el toque siguiente cuenta cuando ese aviso lleva cerca de un segundo dentro de la pantalla. Los de antes no guardan ni se quedan en espera.
- Si el aviso quedó fuera de la vista, la pantalla lo trae. Si llega otro cambio, el segundo empieza de nuevo.
- Vale igual cuando quien rechaza es la base. «Ya lo cerró…» también pone la pantalla al día.
- En la tarjeta de choque, los toques que venían para «Guardar» no contestan ni la cierran.

### Lo propio no se avisa como de otra persona

Si se pierde la respuesta de un guardado que sí quedó, «Completar protocolo» y «Actualizar hoy» lo reconocen por su clave. En los demás embudos, al repetir se dice que no llegó la respuesta, que pudo guardarse y cómo está ahora.

## Compatible con MCP: sí

- La comparación vive en `src/lib/dominio/censo/lo-visto.ts`, pura; la usan la pantalla y el servidor.
- `guardarProtocoloCompleto` recibe `visto`, relee con `leerVigente` antes de escribir y, si otra persona cambió algo, no guarda nada y contesta con el código común de choque. Sin `visto` no guarda.
- `pendientes` es obligatorio (`null` si no hay): quien llama lo dice.
- `protocolo-lo-visto.test.ts` la llama sin pantalla: con algo cambiado, no guarda.
- Las consultas nuevas están en `src/lib/datos/`, reciben el `cliente` y no conocen Next.

## Pruebas de `develop` que esto deja en verde

`e2e/borrador-retomado.spec.ts` espera el motivo del manejo conjunto tal como se escribió, con su mayúscula, como lo dejó el #347 (en `develop` fallaban dos pruebas por eso).

`e2e/corregir-motivo.spec.ts`: desde el #364 el aviso sale antes de guardar. En dos casos cambió solo el texto y la protección es la misma: la prueba exige ahora ese aviso, con el motivo de la otra persona, y que insistir guarde. El tercero era una falla de la app (lo propio salía como ajeno) y se corrigió la app.

Sin migraciones.

## Al unirlo con el #401

Los dos cambiaban los mismos archivos. Quedan completas las dos reglas: el aviso se ve un segundo antes de que cuente el siguiente toque, y la base compara lo que se vio.

| Archivo | Qué se decidió |
| ------- | -------------- |
| `EmbudoPasos.tsx` | El guardado manda lo visto (#401). Si la base contesta que algo cambió, sale el mismo aviso y espera el segundo a la vista (#388). No aplica con tarjeta de choque, en lo que se guarda aparte ni si el paciente ya egresó: esos lo dicen por su cuenta |
| `vigente.tsx` | Se queda la memoria del #388. El rechazo de la base ya no da el cambio por visto (como hacía el #401): pone la pantalla al día y espera a que se vea |
| `EmbudoValoracion.tsx` | Los tres guardados contestan con `noGuardo` (#401), con el código de `codigoDe` (#388): distingue el rechazo de la base de la respuesta que no llegó |
| `EmbudosSalida.tsx` | La respuesta lleva las dos señales, «cambió algo» (#401) y «ya egresó» (#388); «Ya está en condiciones», también con `codigoDe` |
| `censo.md` | Quedan los párrafos de los dos; «Donde la base no compara» pasa a «Donde no sale la tarjeta de choque» |

Además, `cambio-al-guardar.spec.ts` espera a que el aviso se vea antes de volver a tocar.

## Lo que queda

Entre la lectura y el guardado queda un momento corto (de 22 a 43 ms medidos en «Grave», en local; aquí no se midió). Un cambio ajeno justo ahí:

| Dato | ¿La base lo rechaza? | Función |
| ---- | -------------------- | ------- |
| VPO y VPA | sí, si otra persona ya cerró ese pendiente, y dice quién. No, si capturó «No apto» (el pendiente sigue abierto) o si no había pendiente abierto | `fn_capturar_valoracion` |
| Laboratorios | no: agrega otra toma | `fn_capturar_bateria` |
| Electrocardiograma y tórax | sí, si otra persona ya cerró ese pendiente. Si solo registró la solicitud, un «Se tomaron» que llega ahí lo cierra | `fn_decidir_pendiente` |

Este cambio no lo cierra. Lo cierra la migración 1463, que va en otra rama y todavía no está unida.

## Cómo se probó

Navegador (solo Chromium, base propia, `develop` 82f8e9602). El último cambio de la app es 159dc43cb:

- **Con el código final:** `cama-sin-pisarse`, `cama-y-egreso-seguros` y `prioritarios-al-egreso`, 49 de 50. La que falló, «Regresó» (`cama-sin-pisarse:365`), contestaba la tarjeta de choque antes de que llevara un segundo a la vista, y ese toque ya no cuenta. La prueba ahora espera, como las demás del archivo, y pasó.
- **Con el código final:** `resultado-del-valorador`, `salidas`, `salidas-bloqueo`, `valoracion-cierre`, `valoracion-viva` y `preanestesica-para-todos`, 47 de 47. De `toques-rapidos` se repitieron 14 casos y pasan.
- **Un cambio de la app antes** (5593c7b72): `toques-rapidos` y `corregir-motivo` completas, 52 de 56. Los 4 casos que fallaron eran de las pruebas, se corrigieron y pasaron al repetirlos. `borrador-retomado`, `protocolo-sin-pisar`, `atras-al-dia` y `embudos-cortos`, 83 de 83. También `egresos-de-hoy`, `ingreso-por-completar`, `ingreso-tras-alta-voluntaria`, `iniciar-protocolo` y `labs-bateria`, salvo lo de WebKit.
- **Primero fallan en `940e833c5`:** los 24 casos de toques. En 14 la pantalla guardó lo que no debía; en los demás no existe el aviso que la prueba espera.
- **Fallan sin que sea por esto:** `egreso-con-cirugia:136` a 1280 (dos textos encimados en la página pública del día; falla igual en `940e833c5`) y tres que abren WebKit, que no está instalado donde se corrió.
- **Falta repetirlo en el navegador** unido al #401, que toca los mismos embudos: `toques-rapidos`, `cambio-al-guardar`, `corregir-motivo` y `protocolo-sin-pisar`.

Sin navegador, unido a `develop` 02cc4952b (con el #401): 5214 de 5214 unitarias, tipos, lint sin errores (2 avisos), `verificar`, `build` y, en la base, 999, 1459 (`.sql` y `.sh`), 1486 y 1487.

`scripts/guardados-permitidos.json` y `scripts/zona-fija-permitida.json`: esta rama no los cambia. La diferencia que se veía contra `develop` era de `develop`: #370 y #371 quitaron entradas de la primera lista. Al unirlo, la rama queda igual que `develop`.

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| «Completar protocolo», si nadie cambió nada | igual | igual |
| Si otra persona cambió algo de lo que se guarda | se guardaba encima | uno más, con el aviso ya visto |

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
