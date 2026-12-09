# m1 · Censos anteriores: exportar, depurar y límite · aviso naranja

Rama local `m1-censos-exportar-depurar-limite`, desde `origin/foundation` (926c255, con 0690). Sin
push ni PR. Migración **0691**. Pedidos de Ángel (8 dic):

- «las copias del censo que se queden para siempre, agrega un boton de exportar uno por uno o
  exportar todos, asi como boton de depurar el almacenamiento. seria bueno añadir un limite de
  almacenamiento para los censos» (entrevista: «ZIP por mes o año», «con candados», «avisar y seguir
  guardando»).
- «el aviso naranja quitalo».

Origen y decisiones: `docs/especificacion/origen/historial-de-censos.md` («Exportar, depurar y
límite») y `docs/especificacion/origen/fallas-de-fondo-6-dic.md` («Aviso naranja de lo que pidió una
valoración»).

## Qué quedó

| Pieza | Dónde |
|---|---|
| `exportaciones_censos` (quién, cuándo, qué periodo, cuántas copias y hasta qué toma cubre) y `depuraciones_censos` (registro permanente: quién, cuándo, periodo, copias, bytes). Las dos con `unidad_id`/`servicio_id` y llave compuesta a `servicios`, RLS activa y forzada, solo el jefe de su servicio lee, inmutables, sin datos de pacientes | `supabase/migrations/0691_censos_exportar_depurar_limite.sql` |
| `app.fn_depurar_censos`: la única excepción a «sin delete desde la app». Servicio, unidad y persona de la sesión en sus primeras líneas; solo el jefe titular; «DEPURAR»; periodo entero antes de hoy − 12 meses; todo exportado; PIN de la computadora al final (con el bloqueo de 0603); `FOR UPDATE`, borra y registra | misma migración |
| La inmutabilidad de 0680 sigue: el disparador solo deja pasar el delete de ESTA transacción y ESTE periodo, con una fila en `privado.depuracion_en_curso` por `txid` (nadie más puede escribirla; nunca `set_config`). `authenticated` no tiene delete | misma migración |
| Medidor (`app.almacenamiento_censos`), meses con lo exportado (`app.meses_de_censos`), límite por servicio (`app.fn_configurar_limite_censos`, `banderas.historial_censos.limite_mb`, de fábrica 500 MB) | misma migración |
| Aviso naranja: el resultado del pendiente dice `de_valoracion` si es hijo de un pedido de valoración; `esperaResultado` deja solo «Hecho» para esos «otro» | misma migración; `src/lib/dominio/censo/resultado.ts` |
| Prueba SQL con dos unidades (la vecina no ve, no exporta ni depura), privilegios, medidor, exportar, cada candado, PIN que se bloquea, depurar correcto y registro | `supabase/tests/691_censos_exportar_depurar_limite.sql` (+ 460, 999) |
| Vaciar la demo: las dos tablas se vacían con el historial; `privado.depuracion_en_curso` se conserva | `supabase/demo/vaciar-pacientes.sql`, `scripts/probar-vaciar.sh` |
| ZIP propio por partes (sin compresión, sin dependencias, con su prueba) | `src/lib/servidor/zip.ts`, `zip.test.ts` |
| Exportar un día (`?descargar=1`, nombre `censo-<servicio>-AAAA-MM-DD.pdf`) y un mes (`/api/censo/historial/mes/AAAA-MM/zip`, `censos-<servicio>-AAAA-MM.zip`) | `src/app/api/censo/historial/**` |
| Pantallas: medidor, «Exportar y depurar» (exportar un mes o un año; depurar con candados), «Depurado», «Exportar» en el día y «Exportar el mes (ZIP)» en el mes; límite en Jefatura › Servicio | `src/app/(personal)/jefatura/censos/**`, `src/app/(personal)/jefatura/servicio/LimiteCensos.tsx` |
| La cookie del equipo (para contar fallos del PIN) salió de `privilegiado/` a `src/lib/servidor/equipo.ts`: no usa la clave de servicio y la depuración la necesita desde una acción | `src/lib/servidor/equipo.ts` |
| E2E | `e2e/censos-exportar-depurar.spec.ts` |

## Medición (Vercel)

| Qué | Resultado |
|---|---|
| ZIP de un mes de 3 días (1 paciente) | 0.45 s |
| ZIP de un mes de **31 días con 30 pacientes** | **20.1 s**, 1.29 MB (≈ 42 KB por PDF) |
| Un año en un solo ZIP (estimado) | ≈ 4 min: al borde de los 300 s de una función |
| Lo que se hizo | Un ZIP por mes (`maxDuration = 300`, muy lejos del tope); un año = 12 ZIP que la pantalla baja uno tras otro con «Preparando … (3 de 12)…». El ZIP sale por partes (`ReadableStream` con `pull`): en memoria solo el PDF del día en curso y el índice |

Medido con `MEDIR_M1=1` (prueba «medición» del E2E), app compilada en el contenedor de desarrollo;
`docs/estado/reportes/m1-capturas/medicion-zip.txt`.

## Capturas

`docs/estado/reportes/m1-capturas/` (datos ficticios de la prueba E2E):

| Pantalla | Archivo |
|---|---|
| Censos anteriores con el medidor | `escritorio-1-censos-anteriores.jpg`, `telefono-1-censos-anteriores.jpg` |
| Depurar: elegir periodo | `escritorio-2-depurar-elegir.jpg` |
| Bloqueado: falta exportar | `escritorio-3-depurar-sin-exportar.jpg` |
| Bloqueado: últimos 12 meses | `escritorio-4-depurar-reciente.jpg` |
| Exportar un día | `escritorio-5-dia-exportar.jpg` |
| Exportar el mes (ZIP) | `escritorio-6-mes-exportar.jpg` |
| Exportar un mes o un año | `escritorio-7-exportar-modal.jpg` |
| Confirmar (qué se borra, que no se deshace, DEPURAR, PIN) | `escritorio-8-depurar-confirmar.jpg`, `telefono-2-depurar.jpg` |
| PIN incorrecto | `escritorio-9-depurar-pin-malo.jpg` |
| Depurado y su registro | `escritorio-10-depurado.jpg` |
| Medidor: aviso (80 %) y lleno (100 %) | `escritorio-11-medidor-aviso.jpg`, `escritorio-12-medidor-lleno.jpg` |
| Límite en Jefatura › Servicio | `escritorio-13-limite-servicio.jpg` |

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | todo con el estilo de Prettier |
| `npm run pruebas` | 144 archivos, **1583** pruebas en verde (nuevas: ZIP 5, historial de censos 8, resultado «de valoración») |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento en verde |
| `npm run build` | compila (46 s) |
| `BD_LOCAL=gd_m1 npm run bd:todo` | 135 en verde (incluye 691, 460 y 999) |
| `scripts/bd-reloj.sh "07:02" "23:55"` | las dos horas en verde (270 en verde en total) |
| `scripts/probar-vaciar.sh` | en verde (dos unidades; exportaciones y depuraciones vacías; lo conservado, idéntico) |
| `npm run supabase:local` + `npm run supabase:probar` | 135 en verde sobre Supabase real (tras reiniciar el stack) |
| E2E nuevo (`e2e/censos-exportar-depurar.spec.ts`) | 4/4 (exportar día PDF, mes ZIP con un PDF por día, bloqueos sin exportar / reciente / PIN malo, depurar correcto y su registro, medidor 80 % y 100 % con la copia diaria tomada, límite en Servicio, residente sin acceso; medición con `MEDIR_M1=1`) |
| E2E completo (`--trace off`) | **527 en verde, 1 falla, 138 omitidas** (capturas y mediciones que piden su variable), 34.5 min |
| La falla ajena | `e2e/dar-de-alta.spec.ts:185` («Dar de alta» en el pase a 390×560…): «Element is not attached to the DOM» al hacer scroll. Sola, 3 de 3 en verde: inestable, no relacionada (pase, que esta rama no toca) |

## Decisiones para que el jefe confirme

1. **Solo el jefe titular depura.** El suplente con la jefatura vigente exporta y ve el medidor, pero
   no depura.
2. **Un año se exporta como 12 ZIP, uno por mes**, que se bajan uno tras otro. Un solo ZIP de un año
   tardaría unos 4 minutos y podría cortarse.
3. **Una exportación cuenta cuando el servidor terminó de armar el archivo.** Si el ZIP falla a
   medias, no cuenta. Una copia tomada mientras se armaba no cuenta.
4. **Exportar un solo día también cuenta** para poder depurar ese día dentro de su mes.
5. **«Últimos 12 meses»**: el mes (o el año) entero debe terminar antes de hoy − 12 meses. Hoy, 8 de
   diciembre de 2026, se puede depurar hasta noviembre de 2025; un año solo cuando terminó hace más
   de 12 meses (2024 sí, 2025 todavía no).
6. **Opciones del límite**: 250 MB, 500 MB (de fábrica), 1 GB, 2 GB y 5 GB. Medido en la base local: una copia con 24 pacientes ocupa ~60 KB y una con 60 pacientes
   ~157 KB (≈ 57 MB al año): 500 MB alcanzan para unos 9 años con 60 pacientes diarios.
7. **Los PIN fallidos al depurar cuentan como al entrar**: 5 en el mismo equipo bloquean 10 minutos;
   15 en 24 horas apagan el PIN.
8. **Demo**: al vaciar los pacientes de la demo, los registros de exportaciones y depuraciones se
   vacían junto con el historial.
9. **Aviso naranja**: solo se quitó en los «otro» que nacen de lo que pide una valoración
   («Actualizar indicaciones: …» y «Otro»); los demás «otro» sueltos lo conservan.
