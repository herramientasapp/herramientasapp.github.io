# Crea tus apps con IA — contexto del proyecto

**Versión:** 1.2.0 (curso completo; pendiente de revisión por el autor) · **Carpeta prevista:** `herramientasapp.github.io/creaapps/` (provisional)

## Qué es
Una app-curso, autosuficiente y desde cero, para que personas sin conocimientos técnicos (un amigo y las hijas del autor) aprendan a crear sus propias apps con ayuda de la IA, siguiendo el método del autor. No enseña a programar: enseña lo necesario para pedir, probar, publicar y mantener apps.

## Decisiones
- Se hace como app y no como PDF; cada lección, nivel o el curso entero se puede imprimir o guardar en PDF.
- Para ordenador y móvil. Se recomienda Claude (y su plan de pago), pero se citan otras IAs y cada cual elige.
- El nivel avanzado es opcional y va al final: puente a Drive con Apps Script, Cloudflare Worker (caso del lector RSS), API y claves, apps nativas, dominio propio y sensores.
- No incluye ninguna dirección, clave ni dato personal del autor: solo plantillas.
- Cada lección tiene cuatro partes: qué es, por qué importa, hazlo y compruébalo (casillas). Además incluye notas personales por lección, términos del glosario que se abren al tocarlos, peticiones para copiar y buscador.

## Reglas de siempre aplicadas
Un solo `index.html` + `sw.js` + `manifest.json` + iconos. Datos solo en la IndexedDB propia `creaappsDB` (progreso, notas, ajustes e ideas). Caché del service worker con prefijo `creaapps-`; la página se pide primero a la red. Sin librerías externas. Página de ideas de mejora en Más. Aviso de copia al entrar (días y número de cambios, ambos configurables). Exportar e importar en JSON, con copia de rescate interna antes de restaurar. Tamaño de letra ajustable.

## Contenido
- **Hecho (fase 2):** Nivel 4 · PWA (5 lecciones), Nivel 5 · El método (7), Nivel 6 · Seguridad básica (5) y Nivel 7 · Problemas frecuentes (7). Peticiones: 21. Glosario: unos 45 términos.
- **Hecho (fase 1):**
  - Nivel 0 · Las bases (6 lecciones, incluye JSON y MD).
  - Nivel 1 · Tu primera app con IA (6).
  - Nivel 2 · Tus datos (5).
  - Nivel 3 · Publicar con GitHub (6).
  - 14 peticiones para copiar y un glosario de unos 40 términos.
- **Hecho (fase 3):** Nivel 8 · Proyecto final guiado (6 lecciones) y Nivel 9 · Avanzado opcional (7): puente a Drive con Apps Script, Cloudflare Workers, API y claves, herramientas (GitHub Desktop, VS Code, Claude Code), apps nativas, dominio propio y funciones del aparato. Total: 60 lecciones, 26 peticiones y unos 51 términos.
- **Pendiente:** la revisión del autor y los ajustes de tono y nivel según lo que digan los primeros lectores.

Los contenidos están en `index.html`, en las constantes `LEVELS`, `PROMPTS` y `GLOSS`. El campo `soon` (temario de niveles aún sin escribir) ya no se usa, pero la app lo sigue admitiendo.
