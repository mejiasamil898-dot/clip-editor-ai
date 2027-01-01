# Clipora

Clipora es una herramienta para crear clips de video en el navegador. Elige un
video, la duración y el formato para dividirlo en clips WebM descargables. Los
archivos se procesan localmente y no se suben a un servidor.

## Uso

Abre `index.html` en una versión reciente de Chrome o Edge. Para exportar clips,
el navegador debe admitir `MediaRecorder` y la captura de video en streaming.

## Funciones actuales

- Divide un video en clips consecutivos de la duración elegida.
- Exporta en WebM con formato original, vertical (9:16) o cuadrado.
- Permite añadir un texto breve sobre el video.
- El procesamiento ocurre en el navegador; no incluye detección de momentos
  destacados mediante IA ni codificación en un servidor.
