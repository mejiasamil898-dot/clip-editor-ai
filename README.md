# Clipora

Clipora es una herramienta para crear clips de video en el navegador. Elige un
video, la duración y el formato para dividirlo en clips MP4 descargables. Los
archivos se procesan localmente y no se suben a un servidor.

## Uso

Abre el sitio en una versión reciente de Chrome o Edge. La primera exportación
carga FFmpeg WebAssembly desde un CDN; el motor se guarda en la caché del
navegador para volver a usarlo. Si el motor no se puede descargar, Clipora usa
un modo compatible más lento. Los videos permanecen en el dispositivo.

## Funciones actuales

- Divide un video en clips consecutivos de la duración elegida.
- Codifica clips MP4 con formato original, vertical (9:16) o cuadrado sin
  reproducir el video a tiempo real; usa un modo WebM compatible si es necesario.
- Permite añadir un texto breve sobre el video.
- La velocidad depende del dispositivo y del tamaño/resolución del archivo.
- El procesamiento ocurre en el navegador; no incluye detección de momentos
  destacados mediante IA ni codificación en un servidor.
