## La regla

Un estudio que tiene su renglón (Hb, glucosa, creatinina…) se guarda en su renglón, con cualquiera de sus nombres. Si un nombre solo se parece a uno que avisa, se pide decir cuál es. Capturar, agregar y corregir usan ahora la misma función de la base.

- **Lo ya guardado se sigue corrigiendo:** si conserva su nombre, se le puede cambiar el valor, la unidad y la fecha, también si el nombre es dudoso. Un texto («pendiente») no pasa a ser el número de un estudio que tiene su renglón.
- **Sin repetidos:** corregir tampoco deja dos estudios con el mismo nombre en una toma, como al capturar.
- **En pantalla:** sale el mismo mensaje que al agregar y lo escrito se queda.

No cambia nada de lo guardado ni el número de toques.

## Técnico

Migración 1423: `app.lab_otro_motivo` (la regla) y `app.lab_otro_valido` (la aplica) sustituyen a `app.lab_otro_nuevo_valido`. Las usan `fn_capturar_bateria`, `fn_agregar_laboratorio` y `fn_corregir_laboratorio_personalizado`, sin cambiar su firma. El espejo en pantalla está en `src/lib/dominio/censo/laboratorios.ts`; la que manda es la base.

## Comprobado

- `1423_corregir_sin_duplicar.sql`, con dos hospitales: compara corregir contra capturar en 84 combinaciones de nombre y valor. Falla antes y pasa después.
- En verde: 077, 145, 300, 710, 999, 1307, 1418 (las dos), 1486, 1487 y 1488 (las dos); 882 unitarias de lo tocado, tipos, lint sin errores y `npm run verificar`.
- `src/tipos/bd.ts` coincide con lo que genera la base.
- Sin correr: e2e (se amplió `censo-adjuntos.spec.ts` con el mensaje), build y `bd:todo` completo.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
