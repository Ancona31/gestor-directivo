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
  foto del reporte).
- **0640 (6 dic):** «toda analítica fuera de rango avisa y no bloquea». **Ángel lo cambió el 11 dic**
  para dos valores graves (Hb menor del corte de transfusión y glucosa mayor del corte de
  descontrol), que ahora sacan del «listo». Lo demás sigue como aviso, como lo dejó el 6 dic.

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
   cambian. Los pendientes de antes, de solo texto, tampoco.
7. [t1] Cuenta lo capturado desde el pendiente y también cualquier toma hecha después de que se
   pidió (si el residente lo captura desde la ficha no tiene que repetirlo). Una toma anterior al
   pedido no cuenta.
8. [t1] Con estudio raro, los números no lo cierran: falta su resultado o foto (hoja de 0650).
9. [t1] En la nota de cierre solo Hb (g/dL) y glucosa (mg/dL) llevan unidad; los demás, el número.
10. [t1] En la solicitud 4-30-200 cada estudio marcado va en su renglón del catálogo; lo demás en
    «Otros».

## B. «Listo para programar» con valores graves

1. [Ángel] **Detienen** (sacan a «En protocolo» con su motivo): Hb **menor** del corte de
   transfusión del servicio (`hb_transfusion`, 8 de fábrica) → «Corregir Hb 7.9, menor de 8»; y
   glucosa **mayor** del corte de descontrol (`glucosa_no_operable`, 190 de fábrica) → «Glucosa 210
   mg/dL, mayor de 190». Con los cortes del servicio, nunca números fijos.
2. [Ángel] **Siguen como aviso**: Hb entre el corte y 10, TP prolongado, plaquetas bajas, TSH, y la
   glucosa menor de 60 (que nunca entró al semáforo, 0711).
3. [Ángel] Regresa a «listo» solo, cuando llega un valor corregido.
4. [Ángel] «Programar de todos modos»: el jefe y los médicos de base, **no el residente**; motivo de
   un toque (Urgencia, Indicación de la dirección o del servicio, No hay especialista en la unidad,
   Otro con nota); queda registrado quién, cuándo, el motivo y el valor alterado.
5. [Ángel] Al paciente ya programado **no se le desprograma**: aviso urgente al tratante y al jefe
   («· programado», «no se desprogramó») y letrero rojo «Labs alterados · Sigue programado. Se avisó
   al tratante y al jefe.».
6. [Ángel] «Valorar transfusión» para cualquier Hb menor del corte (no solo la posquirúrgica), al
   tratante y al jefe, sin duplicar (una por laboratorio).
7. [t1] La Hb exactamente en el corte (8) no detiene: la regla es «menor de 8». Pregunta para Ángel:
   ¿8 también debe detener?
8. [t1] La excepción cubre los valores que tenía al ponerse y termina sola cuando ya ninguno es
   grave; un valor grave nuevo (otra clave) vuelve a detener. Mientras haya una vigente, para cubrir
   otra clave hay que deshacerla y volver a decidir.
9. [t1] La urgencia de 0467 (cirugía de urgencia) y la marca «Sin protocolo completo» de 0641 no
   cubren los graves; si faltan las dos cosas, una sola decisión pone las dos marcas.
10. [t1] La sugerencia «Se sugiere reprogramar» del programado ya no incluye la glucosa (ahora tiene
    su propio aviso).

## Lo descartado o no hablado

- [No se habló] Que el residente pueda pedir al jefe «Programar de todos modos» desde la app: no se
  construyó; lo ve con candado y «Solo el jefe y los médicos de base».
- [No se habló] Cambiar los cortes por paciente: siguen siendo del servicio (los edita el jefe).
