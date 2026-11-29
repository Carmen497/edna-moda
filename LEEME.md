# Edna Moda

App instalable (PWA) para Android e iPhone para organizar tu armario. Blanco y negro.

## Qué hace
- **Armario**: foto de la prenda → la IA quita el fondo en el propio móvil y detecta el color. Tipo, época del año, ocasión, nivel de abrigo, comodidad, apta para lluvia, favorita, «en la lavadora», marca/talla y notas. Búsqueda y filtros.
- **Hoy**: el tiempo real de tu ciudad (Open-Meteo) para 7 días, consejos y 3 propuestas de outfit según la temperatura, la lluvia, el viento, la estación, la ocasión, la combinación de colores y lo que te pusiste hace poco. Se ajusta a si eres friolera o calurosa.
- **Probador**: sube una foto tuya de cuerpo entero; detecta tu postura y coloca cada prenda sobre tu cuerpo. Aplica las sombras y arrugas de tu foto para que se vea natural. Mueve, escala y gira con los dedos. Guarda o comparte la imagen.
- **Looks**: looks guardados, «Me lo pongo» (historial de lo que llevaste cada día), las prendas que más usas y las olvidadas.
- **Ajustes**: ciudad, sensibilidad al frío, copia de seguridad (exportar/importar).

Todo se guarda **solo en tu móvil**. Haz una copia de vez en cuando desde Ajustes.

## Probar en el ordenador
```
npx http-server -p 5181
```
Abre http://localhost:5181

## Ponerla en el móvil
El móvil necesita que la app esté en internet con **https**. La forma más fácil (gratis):
1. Entra en https://app.netlify.com/drop
2. Arrastra esta carpeta entera.
3. Abre el enlace que te da en el móvil:
   - **iPhone** (Safari): Compartir → «Añadir a pantalla de inicio».
   - **Android** (Chrome): menú ⋮ → «Instalar aplicación».

También vale GitHub Pages o Vercel.

## Notas
- La primera vez que quitas un fondo se descarga el modelo de IA (~40 MB); después funciona sin conexión.
- El probador coloca la prenda real sobre tu foto. Si quieres que la IA "redibuje" la ropa adaptándola a tu cuerpo (estilo probador virtual profesional), hace falta un servicio de pago externo; se puede añadir más adelante.
