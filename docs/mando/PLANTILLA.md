# Usar el Método Mando Único en otro proyecto

## Lo que se copia igual

- `METODO.md`
- `FORMATOS.md`
- `.claude/settings.json` y `.claude/hooks/candado-pm.mjs`

## Lo que se llena

| Archivo | Qué escribir |
|---|---|
| `INDICE.md` | Qué es el proyecto en dos renglones, objetivo actual, qué no se negocia y dónde vive cada cosa |
| `PROJECT-MANAGER.md` | Cambiar el nombre del proyecto y del dueño; revisar qué puede decidir solo y si puede unir PR |
| `PLAN.md` | Fases: qué se hace, quién es dueña y cuándo termina |
| `TABLERO.md` | Las sesiones que existen y lo que está abierto |
| `DECISIONES.md` | Lo ya decidido, con fecha |
| `ARRANQUE.md` | Cambiar nombres en los dos textos |

## Pasos

1. Haz la lista de módulos. Una sesión por módulo que tenga archivos propios; si dos tocarían los mismos archivos, es una sola.
2. Nombra una dueña de lo común.
3. Copia y llena los archivos, y crea la rama `mando`.
4. Comprueba que las sesiones nuevas nazcan en la rama que trae las reglas.
5. El candado del PM se enciende solo cuando su sesión está en la rama `mando`.
6. Crea el PM con su texto de arranque y haz el ensayo.
7. Abre solo las sesiones que pida la primera fase.

Con una o dos sesiones no hace falta el método: basta con el índice y el estado del módulo.
