# Edna Moda

App instalable (PWA) para Android e iPhone para organizar tu armario. Blanco y negro.

## Qué hace
- **Armario**: foto de la prenda → la IA quita el fondo en el propio móvil y detecta el color. Tipo, época del año, ocasión, nivel de abrigo, comodidad, apta para lluvia, favorita, «en la lavadora», marca/talla y notas. Búsqueda y filtros.
- **Hoy → Día**: el tiempo real de tu ciudad (Open-Meteo) para 7 días, consejos y 3 propuestas de outfit según la temperatura, la lluvia, el viento, la estación, la ocasión, la combinación de colores y lo que te pusiste hace poco. Se ajusta a si eres friolera o calurosa.
- **Hoy → Semana**: planificador de los próximos 7 días, automático o a mano.
- **Hoy → Viaje**: maleta de viaje con el tiempo del destino, un look por día y lista para marcar lo que ya has metido.
- **Combinar**: desde la ficha de una prenda, 4 ideas de looks con ella.
- **Probador**: sube una foto tuya de cuerpo entero; detecta tu postura y coloca cada prenda sobre tu cuerpo. Aplica las sombras y arrugas de tu foto para que se vea natural. Mueve, escala y gira con los dedos. Guarda o comparte la imagen.
- **Looks**: looks preparados para cada ocasión (trabajo, elegante, fiesta…), looks guardados, «Me lo pongo» (historial de lo que llevaste cada día), las prendas que más usas y las olvidadas.
- **Ajustes**: ciudad, sensibilidad al frío, copia de seguridad (exportar/importar).

Todo se guarda **solo en tu móvil**. Haz una copia de vez en cuando desde Ajustes.

## Probar en el ordenador
```
npx http-server -p 5181
```
Abre http://localhost:5181

## Ponerla en el móvil
La app está en **https://edna-moda.netlify.app**. Netlify está conectado al repositorio de GitHub: cada cambio que se sube se publica solo en 1-2 minutos, y la app del móvil se actualiza al abrirla con conexión.

(No se usa GitHub Pages porque en carmen497.github.io está la app Rincón, que se queda con todos los enlaces de esa dirección.)

Abre el enlace en el móvil:
- **Android** (Chrome): menú ⋮ → «Instalar aplicación» (o «Añadir a pantalla de inicio»).
- **iPhone** (Safari): Compartir → «Añadir a pantalla de inicio».

Al publicar una versión nueva, sube el número de `VERSION` en `sw.js`.

## Notas
- La primera vez que quitas un fondo se descarga el modelo de IA (~40 MB); después funciona sin conexión.
- El probador coloca la prenda real sobre tu foto. Si quieres que la IA "redibuje" la ropa adaptándola a tu cuerpo (estilo probador virtual profesional), hace falta un servicio de pago externo; se puede añadir más adelante.
