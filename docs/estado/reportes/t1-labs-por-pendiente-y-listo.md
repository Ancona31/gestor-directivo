# t1 · Laboratorios por pendiente y «Listo para programar» con valores graves

Rama local `t1-labs-por-pendiente-y-listo`, sale de `origin/foundation` (0361e7e, ya con Acceso).
Sin push ni PR. Migraciones 0960, 0961 y 0962; pruebas SQL 960, 961 y 962. Datos ficticios. Nada
de PHEDS ni de otros sistemas del IMSS.

**Origen:** decisiones de Ángel del 11 dic, registradas en
`docs/especificacion/origen/labs-por-pendiente-y-listo.md` (con la constancia de que Ángel cambió lo
de 0671 y lo de 0640).

## Qué se construyó

**A. Pendiente «Laboratorio» con estudios (0962).** En «Agregar pendiente» → «Laboratorio» salen
botones: Hb, TP, plaquetas, glucosa, creatinina, TSH; luego INR, TTPa, PCR, procalcitonina. Lo
escrito queda como estudio raro; si nombra un estudio que tiene botón, sale «"hb y glucosa" ya
tiene botón: marcar Hb, Glucosa» y un toque los marca. Un solo pendiente («Labs: Hb, glucosa»), con
`datos.estudios`, `datos.raro` y `datos.capturados`. Al recabarlo se abre «Capturar laboratorios»
solo con los marcados que faltan; los números entran a `laboratorios` por `app.fn_capturar_bateria`
(alertas, semáforo, estado, gráfica, en vivo). Se captura por partes («falta glucosa · Hb 7.9») y se
cierra solo con todos («Hb 7.9 g/dL · glucosa 150 mg/dL»). La 4-30-200 pone cada estudio en su
renglón del catálogo. Los automáticos y los pendientes viejos de solo texto no cambian.

**B. Valores graves (0960, 0961).** Hb menor de `hb_transfusion` (8) y glucosa mayor de
`glucosa_no_operable` (190), con los cortes del servicio, sacan al paciente del «listo» con su
motivo («Corregir Hb 7.9, menor de 8», «Glucosa 210 mg/dL, mayor de 190»). Siguen como aviso: Hb
entre 8 y 10, TP, plaquetas, TSH y glucosa menor de 60. Regresa solo con el valor corregido.
«Programar de todos modos» (jefe y base; el residente ve el candado): motivo de un toque, queda
`public.labs_alterados_excepciones` con quién, cuándo, motivo y valores; se deshace. Al programado
no se le desprograma: aviso urgente al tratante y al jefe («· programado», «no se desprogramó») e
insignia y letrero rojos. «Valorar transfusión» para cualquier Hb menor del corte, una por
laboratorio, al tratante y al jefe.

## Contrato con Quirófano

- Sin cambios: `estado`, `j->>'listo'`, `j->'motivos'` [{texto…}], la llave `sin_protocolo_completo`.
  No se tocaron `fn_preparar_cirugia`, `soltar_programado`, `cirugia_programada_de`,
  `fn_detener_programar` ni cómo `estado_derivado` sale de «Programado». Sin `drop function`.
- Llave nueva en el juicio (`app.protocolo_juicio`/`app.protocolo_de`), solo con la excepción
  vigente: `j->'labs_alterados'` = `{origen, id, motivo, motivo_texto, nota, en, por,
  puede_deshacer, registrado:[{clave, valor, texto}], valores:[{clave, nivel, texto}]}`.
- En la fila del censo (`app.censo_filas`), la llave `labs_alterados` solo para el programado (nula
  en los demás estados), con la forma de `labs_alterados_de`: `{alterado, motivos:[{clave, texto}],
  desde}`. De ahí salen la insignia y el letrero rojos.
- `app.labs_alterados_de(p_estancia uuid)` → `{alterado, motivos:[{clave, texto}], desde}`; toma el
  servicio de la sesión; la vecina recibe `alterado = false`.
- Claves graves: `hb_transfusion` y `glucosa_alta`.

## Decisiones menores (sin preguntar; para que Ángel las confirme)

1. **Hb 8 exacta no detiene**: la regla es «menor de 8»; 8 avisa (hb_baja). El e2e usa 7.9.
   Pregunta para Ángel: ¿8 también debe detener?
2. El estudio raro no lo cierran los números: falta su resultado o foto.
3. Cuenta lo capturado desde el pendiente y cualquier toma posterior a pedirlo; lo anterior no.
4. La excepción cubre por clave, termina sola cuando ya nada es grave y una clave grave nueva vuelve
   a detener; mientras haya una vigente, para cubrir otra hay que deshacerla y volver a decidir.
5. La urgencia de 0467 y la marca de 0641 no cubren los graves; una sola decisión pone las dos
   marcas si también falta protocolo. Mismos motivos y permisos que 0641.
6. La hipoglucemia sigue fuera del semáforo (0711).
7. El aviso al jefe va con destinatario nulo (como los demás avisos del jefe).
8. Para la Hb del programado, un solo aviso (el de «Valorar transfusión» con «· programado»).
9. «Se sugiere reprogramar» ya no incluye la glucosa (tiene su aviso propio).
10. En la nota de cierre solo Hb y glucosa llevan unidad.
11. La 4-30-200 usa el mapeo de cada estudio a su renglón del catálogo; lo demás va en «Otros».
12. Al médico de base, tocar el renglón del pendiente abre «Asignar» (como siempre); captura desde
    «Estudios y labs» y le cuenta al pendiente.

## Pruebas que se tuvieron que ajustar (por el cambio de regla, no por fallas)

040 (glucosa 201 ya no deja «listo»; valorar_transfusion también fuera del posquirúrgico), 230
(copias del semáforo, del protocolo y de la fila), 640 (la glucosa pasa de aviso a «falta»), 690
(tabla nueva en «en vivo»), 711 (texto de la glucosa), 999 (lista blanca de las funciones nuevas),
`supabase/demo/vaciar-pacientes.sql` (tabla nueva). En TS: semaforo, motivos-protocolo, reglas y
sin-protocolo.

## Verificación

| Paso | Resultado |
|---|---|
| `npm run lint` | limpio |
| `npm run tipos` | OK |
| `npm run formato:verificar` | OK |
| `npm run pruebas` | 176 archivos, 1850 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | OK (migraciones, frontera, secretos, aislamiento) |
| `npm run build` | OK |
| `BD_LOCAL=gd_t1 npm run bd:todo` | 170 ✓, 0 ✗ |
| `scripts/bd-reloj.sh "07:02" "23:55"` | las dos horas ✓ (340 ✓, 0 ✗) |
| `scripts/probar-vaciar.sh` | OK |
| `npm run tipos:bd:verificar` | `src/tipos/bd.ts` al día |
| `supabase:local` + `reiniciar` + `supabase:probar` | 170 ✓, 0 ✗ (con `SUPABASE_BD_PUERTO` del stack propio) |
| e2e nuevo `labs-por-pendiente-y-listo.spec.ts` | 2 de 2 pasan |
| Suite e2e completa (`--trace off`) | 584 pasan, 166 se saltan, 2 fallan (ajenas, abajo) |

### Fallas ajenas (Acceso)

- `e2e/acceso-entrada.spec.ts:247` «código de la hoja por QR: … PIN obvio rechazado»: falla también
  sola. Tras escribir «123456» en «Crea tu PIN», la alerta queda vacía y no aparece «Ese PIN es fácil
  de adivinar. Prueba con otro.» (el texto existe en `src/lib/acceso/pin.ts`). No toca nada de esta
  rama (Acceso no se tocó). Se reporta y no se arregla.
- `e2e/acceso-proveedores-jefatura.spec.ts:58`: no encontró «Escríbelo otra vez» en la suite
  completa; sola, pasa. Intermitente por carga.
- `e2e/residentes-guardias.spec.ts`: falla entre las 05:00 y las 07:00 de Mérida (lo dijo el
  coordinador). La suite corrió a mediodía de Mérida y pasó; no se pudo reproducir ni arreglar aquí.

## Capturas

`docs/capturas/t1-labs-por-pendiente-y-listo/`: 390-1 agregar con botones, 390-2 captura solo de
los marcados, 390-3 «En protocolo» con su motivo, 1280-4 «Programar de todos modos», 1280-5 la marca
«Programar con labs alterados», y 390/1280-6 y -7 con la glucosa.
