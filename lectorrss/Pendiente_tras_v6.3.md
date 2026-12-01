# Mi Lector RSS · Pendiente tras la versión 6.3

Sustituye a «Pendiente_tras_v6.2.md». Este documento recoge qué cambió en la 6.3, qué falta comprobar en el móvil y las ideas que quedan.

---

## 1. Qué cambió en la 6.3

### Pantalla encendida mientras lee (corrige el corte de la voz)
- Mientras la voz está leyendo, la pantalla no se apaga (`navigator.wakeLock`). En pausa o al parar, el móvil vuelve a apagarse como siempre.
- Si sales de la app y vuelves, la pantalla se vuelve a mantener encendida sola.
- También funciona en la lectura rápida mientras avanza.
- **Límite:** si apagas tú la pantalla con el botón, Android puede cortar la voz; eso no se puede evitar desde una web.

### Modo radio (idea 4)
- Al terminar un artículo, lee el siguiente de la lista desde la que lo abriste.
- Se salta los ya leídos y las noticias repetidas (en Archivados los lee todos). Al acabar la lista avisa y para.
- Se activa en Ajustes → Lectura en voz alta, o con 📻 en la barra de lectura. El botón ⏭ salta al siguiente artículo en cualquier momento.
- La barra de lectura tiene ahora dos filas: idioma, ⏸, ⏹, ⏭ y 📻 arriba, y la velocidad abajo.

### Elegir la voz (idea 6)
- Ajustes → «Voz en castellano» y «Voz en inglés»: lista de las voces del móvil (es-ES y en-US primero). Por defecto, «Automática».
- Si una copia trae una voz de otro móvil que este no tiene, aparece como «no está en este dispositivo» y se usa la automática.

### Idioma por fuente (idea 7)
- Cada fuente tiene un idioma: **Castellano (España)** por defecto, **Inglés (EE. UU.)** o **Detectar**. Se cambia en ⚙️ al editar la fuente.
- En el menú, las fuentes en inglés llevan 🇺🇸 (y 🌐 las de «Detectar»).
- Ajustes → «Idioma de la voz» ahora es «Según el idioma de cada fuente» por defecto. Siguen existiendo «Detectar en cada artículo», «Siempre castellano» y «Siempre inglés».
- Editor de feeds: `URL | Título | Categoría | Idioma` (el 4.º campo es opcional: `en` o `auto`). El OPML exporta e importa el inglés.

### Lectura rápida (nueva)
- Botón ⏩ en el artículo. Empieza sola a los 0,7 s.
- **1 palabra:** la letra de enfoque va en rojo y siempre en el mismo punto, marcado con dos rayitas. Es el método habitual (Spritz): se resalta una letra algo a la izquierda del centro, no una sílaba.
- **2, 3 o 4 palabras:** grupos centrados que no cruzan de una frase a otra y se acortan si no caben en la pantalla.
- Velocidad de 100 a 1000 ppm (por defecto 300). Opción de pausar un poco más en comas, puntos y párrafos.
- Tocar la palabra = pausa / seguir. En pausa se ve el párrafo con la palabra actual marcada; tocando una palabra sigues desde ahí. ⏮ / ⏭ = frase anterior / siguiente. En ordenador: espacio, ← y →.
- Al terminar muestra las palabras, el tiempo y las ppm reales, con «Otra vez» y «Siguiente artículo».
- Si cambias de app, se pone en pausa.
- Los cambios de velocidad o de palabras desde la pantalla de lectura no cuentan como «cambio sin copia»; los de Ajustes sí.

### Copias
- Las copias guardan el idioma de cada fuente y los ajustes nuevos. Las copias de la 6.2 y anteriores se restauran sin problema: todas las fuentes quedan en castellano.
- `sw.js`: caché `milector-v6-3`.
- Sin librerías nuevas ni cambios en la CSP, el puente de Drive o la descarga de feeds.

---

## 2. Pendiente: comprobar en tu móvil

Probado en Chrome con pantalla de móvil y voz simulada. Falta lo que solo se ve en un dispositivo real:

1. **Actualización:** sube `index.html` y `sw.js`, cierra la app del todo y ábrela; abajo a la derecha debe poner **v6.3**.
2. **Pantalla encendida:** lee un artículo largo sin tocar nada y comprueba que la pantalla no se apaga y la voz llega al final.
3. **Modo radio:** activa 📻 y deja que pase al siguiente artículo sin tocar el móvil.
4. **Voces:** en Ajustes mira la lista de voces, elige una y pulsa «Probar». Si la lista sale vacía, cierra y abre Ajustes (algunos móviles tardan en cargarla).
5. **Fuentes en inglés:** marca como «Inglés» las que lo sean (⚙️ en cada fuente).
6. **Lectura rápida:** prueba 1 palabra y grupos de 3, y busca una velocidad cómoda. Comprueba que las palabras largas caben.

---

## 3. Ideas para más adelante (no incluidas)

1. **Resaltar la frase que se está leyendo en voz alta** y desplazar el texto con ella (leer y oír a la vez; útil para el inglés).
2. **Tocar una frase para que la voz empiece desde ahí**, o repetir la última (práctica de escucha).
3. **Detección por párrafo** para noticias mezcladas (citas en inglés dentro de un texto en castellano).
4. **Lectura rápida con voz a la vez** (las palabras avanzan al ritmo de la voz).
5. **Historial de lectura rápida**: ppm de cada sesión para ver tu progreso. Podría ir en la futura app de lectura rápida.

---

## 4. Archivos de esta versión

| Archivo | Cambio |
|---|---|
| `index.html` | v6.3.0, todo lo del punto 1 |
| `sw.js` | versión de caché `milector-v6-3` |
| `manifest.json`, iconos, `Readability.js` | sin cambios (sube solo index.html y sw.js) |
