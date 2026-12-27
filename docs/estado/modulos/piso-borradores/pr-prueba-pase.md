## Qué cambia

Solo pruebas. `e2e/pase-no-cambia-de-paciente.spec.ts` (#317) se quedaba esperando hasta agotar el tiempo en las corridas completas de GitHub.

**Causa:** esperaba `response().finished()` de la lectura de `/hoy/pase`. El Chromium del CI a veces da por cancelada (`ERR_ABORTED`) una petición que ya contestó, y entonces `finished()` de Playwright no termina nunca. La app sí leía y pintaba. Pasa con una sola lectura; no hace falta que otra la cancele.

**Arreglo:** `seguirPeticiones` y `esRelectura`, en `e2e/apoyo/red.ts`, siguen las lecturas con los eventos `requestfinished` y `requestfailed` hasta que no quede ninguna en camino.

Que la pantalla ya se enteró del egreso ahora se comprueba en ella: «faltan 5 de ver» pasa a «faltan 4 de ver». No se quitó ni se saltó ninguna comprobación.

## Cómo se probó

Con `--workers=1 --trace off`, base propia y el mismo Chromium que usa el CI, salvo donde se indica:

- Antes: se reproduce en local con ese Chromium; en dos vueltas, 8 de 16 lecturas se quedaban sin terminar. Con el Chromium del contenedor de desarrollo no pasa.
- Después: 11 de 11 con cada uno de los dos Chromium; 44 de 44 (cuatro vueltas) con el procesador ocupado.
- 11 de 11 en cada caso forzado: la primera lectura demorada 4 s, la descarga a 15 KB/s y el procesador seis veces más lento.
- Sin el arreglo del #317 en la app fallan las 11, cada una en la comprobación de su caso.

- [x] `npm run lint` · `npm run tipos`
- [x] `npm run build` · e2e de esta pantalla
- [x] `npm run verificar` (secretos, frontera, migraciones)

## Conteo de toques (si es flujo de médico o residente)

No cambia ningún flujo.

## Lista de RLS (si crea o cambia tablas)

No toca SQL.

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
