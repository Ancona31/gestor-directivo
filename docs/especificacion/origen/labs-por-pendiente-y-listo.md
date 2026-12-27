# Laboratorios por pendiente y «Listo para programar» con valores graves (11-dic-2026, t1)

Origen: decisiones de Ángel del 11 de diciembre de 2026, al probar el censo. Construido por t1 en
las migraciones 0960, 0961 y 0962 (rama `t1-labs-por-pendiente-y-listo`). Etiquetas: [Ángel] lo dijo
Ángel el 11 dic; [Aceptada] propuesta que Ángel aceptó; [t1] decisión menor del escritor, sin
preguntar, anotada para que Ángel la confirme o la cambie.

## Lo que encontró Ángel

Un paciente «Listo para programar» con Hb 13. Se le pidió una Hb nueva con el pendiente
«Laboratorio» («nueva hemoglobina»), salió en 8 y:

1. la Hb 8 quedó solo como texto del cierre del pendiente: nunca entró a la pestaña de
   laboratorios, ni a la gráfica, ni a las alertas;
2. aunque hubiera entrado, el paciente seguía «listo», porque desde el 6 dic (0640) toda analítica
   fuera de rango avisa y no detiene.

## Constancia de lo que Ángel cambió

- **0671 (6 dic, noche):** decía que el resultado del laboratorio especial «no entra a la pestaña de
  laboratorios». **Ángel lo cambió el 11 dic** para los estudios que tienen renglón numérico (Hb, TP,
  plaquetas, glucosa, creatinina, TSH, INR, TTPa, PCR, procalcitonina): sus números entran a
  `laboratorios` con todos sus efectos. El estudio raro escrito a mano sigue como 0650/0671 (texto o
  foto del reporte). **Desde el 26 dic, también el raro y lo que pide quien valora** (sección C).
- **0640 (6 dic):** «toda analítica fuera de rango avisa y no bloquea». **Ángel lo cambió el 11 dic**
  para dos valores graves (Hb menor de 10 y glucosa mayor del corte de descontrol), que ahora sacan
  del «listo». Lo demás sigue como aviso, como lo dejó el 6 dic.
- **Ángel aclaró el 11 dic que la regla es menor de 10** (no menor de 8; el 8 era solo el ejemplo de
  su prueba): «Si sale 9.9, ahí es cuando se tiene que salir; programar con menos de 10 de
  hemoglobina. Esa es la regla, no menos de 8». La primera versión de t1 usaba el corte de
  transfusión (8); se corrigió en sitio antes de subir.

## A. Pendiente «Laboratorio» con lista de estudios

1. [Ángel] Al elegir «Laboratorio» en «Agregar pendiente», botones para marcar los estudios: Hb, TP,
   plaquetas, glucosa, creatinina, TSH; luego INR, TTPa, PCR, procalcitonina. Y un campo para el
   estudio raro (lo escrito en «Pendiente»).
2. [Ángel] Un solo pendiente para todo lo marcado: «Labs: Hb, glucosa» (con raro: «Labs: Hb,
   glucosa · ferritina»).
3. [Ángel] Se captura por partes: lo capturado queda, el pendiente dice lo que falta («falta
   glucosa · Hb 7.9») y se cierra solo cuando están todos los marcados, con los valores como nota
   («Hb 8 g/dL · glucosa 150 mg/dL»).
4. [Ángel] Los números entran a `laboratorios` (gráfica, alertas, semáforo, estado, en vivo).
5. [Ángel] Si lo escrito nombra un estudio que tiene botón («hb y glucosa»), se sugiere el botón:
   «"hb y glucosa" ya tiene botón: marcar Hb, Glucosa». Un toque los marca.
6. [Ángel] Los automáticos («Actualizar labs», «Hb posquirúrgica», «Tomar TSH», los del protocolo) no
   cambian. Los pendientes de antes, de solo texto, tampoco (cambió el 26 dic: sección C).
7. [t1] Cuenta lo capturado desde el pendiente y también cualquier toma hecha después de que se
   pidió (si el residente lo captura desde la ficha no tiene que repetirlo). Una toma anterior al
   pedido no cuenta.
8. [t1] Con estudio raro, los números no lo cierran: falta su resultado o foto (cambió el 26 dic: el
   raro también se captura como laboratorio; sección C).
9. [t1] En la nota de cierre solo Hb (g/dL) y glucosa (mg/dL) llevan unidad; los demás, el número.
10. [t1] En la solicitud 4-30-200 cada estudio marcado va en su renglón del catálogo; lo demás en
    «Otros».

## B. «Listo para programar» con valores graves

1. [Ángel] **Detienen** (sacan a «En protocolo» con su motivo): Hb **menor** del corte de Hb baja
   del servicio (`hb_baja`, 10 de fábrica) → «Corregir Hb 9.9, menor de 10»; y
   glucosa **mayor** del corte de descontrol (`glucosa_no_operable`, 190 de fábrica) → «Glucosa 210
   mg/dL, mayor de 190». Con los cortes del servicio, nunca números fijos.
2. [Ángel] **Siguen como aviso**: TP prolongado, plaquetas bajas, TSH, y la glucosa menor de 60
   (que nunca entró al semáforo, 0711). Ya no hay «Hb entre 8 y 10 que solo avisa»: toda Hb menor
   de 10 detiene.
3. [Ángel] Regresa a «listo» solo, cuando llega un valor corregido.
4. [Ángel] «Programar de todos modos»: el jefe y los médicos de base, **no el residente**; motivo de
   un toque (Urgencia, Indicación de la dirección o del servicio, No hay especialista en la unidad,
   Otro con nota); queda registrado quién, cuándo, el motivo y el valor alterado.
5. [Ángel] Al paciente ya programado **no se le desprograma**: con Hb menor de 10 o glucosa mayor
   de 190, aviso urgente al tratante y al jefe
   («· programado», «no se desprogramó») y letrero rojo «Labs alterados · Sigue programado. Se avisó
   al tratante y al jefe.».
6. [Ángel] «Valorar transfusión» para cualquier Hb menor del corte de transfusión (8; no solo la
   posquirúrgica), al tratante y al jefe, sin duplicar (una por laboratorio). No se movió a 10.
7. [Ángel, aclarado] La Hb exactamente en 10 no detiene («menos de 10»). Una sola clave por la Hb
   (`hb_baja`); debajo de 8 el motivo añade la gravedad: «Corregir Hb 7.9, menor de 10 · anemia
   severa».
8. [t1] La excepción cubre los valores que tenía al ponerse y termina sola cuando ya ninguno es
   grave; un valor grave nuevo (otra clave) vuelve a detener. Mientras haya una vigente, para cubrir
   otra clave hay que deshacerla y volver a decidir.
9. [t1] La urgencia de 0467 (cirugía de urgencia) y la marca «Sin protocolo completo» de 0641 no
   cubren los graves; si faltan las dos cosas, una sola decisión pone las dos marcas.
10. [t1] La sugerencia «Se sugiere reprogramar» del programado ya no incluye la glucosa (ahora tiene
    su propio aviso).

## C. Lo que pide quien valora y lo escrito a mano (Ángel, 26 dic; pedido 98)

**Lo que se encontró.** Una glucosa de 260 mg/dL pedida al aceptar la VPO se registraba como texto:
no llegaba a Laboratorios, el Censo decía «En rango», el paciente quedaba «Listo para programar» y el
jefe lo programaba sin aviso. La misma cifra capturada en Laboratorios sí lo detenía.

**Lo que dijo Ángel.** Se le enseñaron tres propuestas; contestó **«Sí, propuesta 3»** (26 dic, por la
sesión Project Manager). **Cambia lo del 6 dic** («no entra a la pestaña de laboratorios», 0671) y
completa lo del 11 dic.

1. [Aceptada] Todo resultado pedido al aceptar la VPO o la VPA, y el laboratorio escrito en «Agregar
   pendiente», se guarda como laboratorio: se ve en Laboratorios y su histórico, en la tarjeta del
   pase y sus Resultados, en el Censo y su hoja, en el protocolo y en la revaloración, y detiene igual
   que uno capturado en Laboratorios.
2. [Aceptada] El día de la toma se elige siempre, sin «Hoy» puesto: tres toques (abrir el pendiente, el
   día, «Guardar») más escribir el número.
3. [Aceptada] Un estudio fuera del catálogo también se ve; sin rango, nunca dice «En rango».
4. [Aceptada] Lo escrito a mano nunca se convierte solo si el número o la unidad no están claros: se
   pregunta. «Hb pre» → «¿Qué resultado es?»; un número sin unidad → «¿En qué unidad?».
5. [Aceptada] Con pura foto se dice que ese resultado no cuenta para los avisos.
6. [Aceptada] «Sin laboratorios» del Censo deja de salir cuando solo hay estudios no básicos.
7. [Aceptada] Los pendientes que ya estaban abiertos también se cierran como laboratorio. Lo ya cerrado
   como texto se ve en Laboratorios con «Pasar a laboratorios», uno por uno; nada de conversión en
   masa (1441).
8. [Piso] Ya no se cierra solo con texto. Un resultado en palabras («Negativo») sí se captura, con su
   día; va hasta 40 caracteres, como los demás de Laboratorios (la nota admitía 300).
9. [Piso] Lo marcado con botón sigue pidiendo su número, con foto o sin ella (11 dic). «Solo tengo la
   foto» sale solo en lo que se pidió con texto.
10. [Piso] Si dos personas lo registran a la vez, no se pierde ningún número: quedan los dos en
    Laboratorios y a la segunda se le dice quién lo cerró.
11. [Piso] En la columna Laboratorios del Censo, con los básicos bien y otros estudios capturados, dice
    «Básicos en rango» y debajo los demás.

12. [Aceptada, 26 dic] Glucosa capilar: **«Solo avisa»**. Arriba del corte de glucosa del servicio sale el aviso de
    siempre y dice que se confirme con una de laboratorio; no detiene ni saca de «Listo para programar».
13. [Piso] Un estudio pedido con otras palabras va a su renglón solo si es seguro; si se parece o no se
    reconoce, se pregunta. Un resultado que trae el nombre de uno con renglón («Hb 8.5») pasa a su renglón.
14. [Aceptada] «Pasar a laboratorios»: tres toques, el día se elige siempre y, mientras no se pase, dice que
    no cuenta para los avisos. Varios estudios en un texto se confirman uno por uno. En egresados solo se ve.
15. [Piso] Los días se ofrecen por su fecha (el que se anotó y los dos anteriores), no como «Hoy» o «Ayer»;
    la toma no puede ser posterior al día en que se anotó.
16. [Piso] El título es «Anotados como texto», porque ahí también está lo escrito a mano, no solo lo que pidió
    quien valoró. En el histórico solo se ve; el Censo no lo enseña.

## Lo descartado o no hablado

- [Descartadas, 26 dic] Del pedido 98: la propuesta 1 (solo lo nuevo; lo ya cerrado como texto seguiría sin
  verse) y la 2 (solo enseñar el texto en Laboratorios: una glucosa de 260 se vería, pero no detendría).
  También dejar «Hoy» puesto en el día de la toma.
- [No se habló] Que el residente pueda pedir al jefe «Programar de todos modos» desde la app: no se
  construyó; lo ve con candado y «Solo el jefe y los médicos de base».
- [No se habló] Cambiar los cortes por paciente: siguen siendo del servicio (los edita el jefe).
