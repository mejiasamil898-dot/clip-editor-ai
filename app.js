const fileInput = document.querySelector("#videoFile");
const uploadZone = document.querySelector("#uploadZone");
const videoPreview = document.querySelector("#videoPreview");
const sourceVideo = document.querySelector("#sourceVideo");
const videoName = document.querySelector("#videoName");
const videoDetails = document.querySelector("#videoDetails");
const fileNote = document.querySelector("#fileNote");
const changeVideo = document.querySelector("#changeVideo");
const createClips = document.querySelector("#createClips");
const clipLength = document.querySelector("#clipLength");
const overlayText = document.querySelector("#overlayText");
const statusMessage = document.querySelector("#statusMessage");
const clipCount = document.querySelector("#clipCount");
const emptyState = document.querySelector("#emptyState");
const clipList = document.querySelector("#clipList");
const processing = document.querySelector("#processing");
const processingText = document.querySelector("#processingText");

const maximumFileSize = 500 * 1024 * 1024;
const ffmpegScriptUrl = "https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js";
const ffmpegCoreUrl = "https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js";
let currentFile = null;
let currentObjectUrl = null;
let outputUrls = [];
let ffmpegLibraryPromise = null;
let ffmpegInstancePromise = null;
let reportEncodingProgress = () => {};

function formatTime(seconds) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("is-error", isError);
}

function clearOutputs() {
  outputUrls.forEach((url) => URL.revokeObjectURL(url));
  outputUrls = [];
  clipList.replaceChildren();
  clipCount.textContent = "0";
  emptyState.classList.remove("hidden");
}

function loadFile(file) {
  if (!file) return;
  if (!file.type.startsWith("video/")) {
    setStatus("Elige un archivo de video compatible.", true);
    return;
  }
  if (file.size > maximumFileSize) {
    setStatus("El archivo supera el límite de 500 MB.", true);
    return;
  }

  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  clearOutputs();
  currentFile = file;
  currentObjectUrl = URL.createObjectURL(file);
  sourceVideo.src = currentObjectUrl;
  sourceVideo.load();
  uploadZone.classList.add("hidden");
  videoPreview.classList.remove("hidden");
  videoName.textContent = file.name;
  fileNote.textContent = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
  createClips.disabled = true;
  setStatus("Leyendo la duración del video…");

  sourceVideo.onloadedmetadata = () => {
    if (!Number.isFinite(sourceVideo.duration) || sourceVideo.duration <= 0) {
      setStatus("No se pudo leer la duración de este video.", true);
      return;
    }
    videoDetails.textContent = `${formatTime(sourceVideo.duration)} · ${sourceVideo.videoWidth} × ${sourceVideo.videoHeight}`;
    createClips.disabled = false;
    updateClipEstimate();
  };
  sourceVideo.onerror = () => {
    setStatus("No se pudo abrir el video. Prueba con MP4, MOV o WEBM.", true);
    createClips.disabled = true;
  };
}

function updateClipEstimate() {
  if (!currentFile || !Number.isFinite(sourceVideo.duration)) return;
  const count = Math.ceil(sourceVideo.duration / Number(clipLength.value));
  setStatus(`Se crearán ${count} ${count === 1 ? "clip" : "clips"} de hasta ${clipLength.value} s.`);
}

function selectedFormat() {
  return document.querySelector('input[name="format"]:checked').value;
}

function outputDimensions(format) {
  if (format === "portrait") return { width: 540, height: 960 };
  if (format === "square") return { width: 720, height: 720 };

  const scale = Math.min(1, 1280 / sourceVideo.videoWidth, 720 / sourceVideo.videoHeight);
  const even = (value) => Math.max(2, Math.floor(value * scale / 2) * 2);
  return {
    width: even(sourceVideo.videoWidth),
    height: even(sourceVideo.videoHeight),
  };
}

function videoFilter(format, dimensions) {
  if (format === "portrait" || format === "square") {
    return `scale=${dimensions.width}:${dimensions.height}:force_original_aspect_ratio=increase:force_divisible_by=2,crop=${dimensions.width}:${dimensions.height},fps=24`;
  }
  return `scale=${dimensions.width}:${dimensions.height}:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24`;
}

function makeTitleOverlay(title, dimensions) {
  const canvas = document.createElement("canvas");
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext("2d");
  const fontSize = Math.max(18, Math.round(canvas.width * 0.055));
  const padding = Math.round(fontSize * 0.65);
  const maxWidth = canvas.width - padding * 2;
  context.font = `700 ${fontSize}px sans-serif`;

  const lines = [];
  let line = "";
  title.split(/\s+/).forEach((word) => {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  });
  if (line) lines.push(line);

  const lineHeight = fontSize * 1.2;
  const boxWidth = Math.min(maxWidth, Math.max(...lines.map((part) => context.measureText(part).width)) + padding * 2);
  const boxHeight = lines.length * lineHeight + padding;
  const boxY = canvas.height - Math.round(canvas.height * 0.09) - boxHeight;
  context.fillStyle = "rgba(10, 12, 10, 0.75)";
  context.beginPath();
  context.roundRect((canvas.width - boxWidth) / 2, boxY, boxWidth, boxHeight, Math.round(fontSize * 0.3));
  context.fill();
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  lines.forEach((part, index) => {
    context.fillText(part, canvas.width / 2, boxY + padding / 2 + lineHeight * (index + 0.5), boxWidth - padding);
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo preparar el texto sobre el video."));
    }, "image/png");
  });
}

async function loadFFmpegLibrary() {
  if (window.FFmpeg) return;
  if (!ffmpegLibraryPromise) {
    ffmpegLibraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = ffmpegScriptUrl;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        ffmpegLibraryPromise = null;
        script.remove();
        reject(new Error("No se pudo descargar el motor de video. Revisa tu conexión e inténtalo otra vez."));
      };
      document.head.append(script);
    });
  }
  await ffmpegLibraryPromise;
  if (!window.FFmpeg?.createFFmpeg || !window.FFmpeg?.fetchFile) {
    throw new Error("No se pudo iniciar el motor de video en este navegador.");
  }
}

async function getFFmpeg() {
  if (!ffmpegInstancePromise) {
    ffmpegInstancePromise = (async () => {
      await loadFFmpegLibrary();
      const ffmpeg = window.FFmpeg.createFFmpeg({
        corePath: ffmpegCoreUrl,
        log: false,
        progress: ({ ratio }) => reportEncodingProgress(ratio),
      });
      await ffmpeg.load();
      return { ffmpeg, fetchFile: window.FFmpeg.fetchFile };
    })().catch((error) => {
      ffmpegInstancePromise = null;
      throw error;
    });
  }
  return ffmpegInstancePromise;
}

function addClip(blob, index, start, end) {
  const url = URL.createObjectURL(blob);
  outputUrls.push(url);
  const card = document.createElement("article");
  card.className = "clip-card";

  const thumbnail = document.createElement("div");
  thumbnail.className = "clip-thumbnail";
  thumbnail.setAttribute("aria-hidden", "true");
  thumbnail.textContent = "▶";

  const info = document.createElement("div");
  info.className = "clip-info";
  const name = document.createElement("strong");
  name.textContent = `Clip ${String(index).padStart(2, "0")}`;
  const time = document.createElement("span");
  time.textContent = `${formatTime(start)} – ${formatTime(end)}`;
  info.append(name, time);

  const download = document.createElement("a");
  download.className = "download-button";
  download.href = url;
  const extension = blob.type.includes("mp4") ? "mp4" : "webm";
  download.download = `${currentFile.name.replace(/\.[^.]+$/, "")}-clip-${String(index).padStart(2, "0")}.${extension}`;
  download.setAttribute("aria-label", `Descargar clip ${index}`);
  download.textContent = "↓";
  card.append(thumbnail, info, download);
  clipList.append(card);
  clipCount.textContent = String(index);
  emptyState.classList.add("hidden");
}

function recorderMimeType() {
  const options = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return options.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function drawRealtimeFrame(context, canvas, title) {
  const sourceWidth = sourceVideo.videoWidth;
  const sourceHeight = sourceVideo.videoHeight;
  const targetRatio = canvas.width / canvas.height;
  const sourceRatio = sourceWidth / sourceHeight;
  let sx = 0;
  let sy = 0;
  let sw = sourceWidth;
  let sh = sourceHeight;

  if (sourceRatio > targetRatio) {
    sw = sourceHeight * targetRatio;
    sx = (sourceWidth - sw) / 2;
  } else {
    sh = sourceWidth / targetRatio;
    sy = (sourceHeight - sh) / 2;
  }
  context.drawImage(sourceVideo, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  if (!title) return;

  const fontSize = Math.max(18, Math.round(canvas.width * 0.055));
  const padding = Math.round(fontSize * 0.65);
  const maxWidth = canvas.width - padding * 2;
  context.font = `700 ${fontSize}px sans-serif`;
  const lines = [];
  let line = "";
  title.split(/\s+/).forEach((word) => {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  });
  if (line) lines.push(line);
  const lineHeight = fontSize * 1.2;
  const boxWidth = Math.min(maxWidth, Math.max(...lines.map((part) => context.measureText(part).width)) + padding * 2);
  const boxHeight = lines.length * lineHeight + padding;
  const boxY = canvas.height - Math.round(canvas.height * 0.09) - boxHeight;
  context.fillStyle = "rgba(10, 12, 10, 0.75)";
  context.beginPath();
  context.roundRect((canvas.width - boxWidth) / 2, boxY, boxWidth, boxHeight, Math.round(fontSize * 0.3));
  context.fill();
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  lines.forEach((part, index) => {
    context.fillText(part, canvas.width / 2, boxY + padding / 2 + lineHeight * (index + 0.5), boxWidth - padding);
  });
}

function seekVideoTo(time) {
  if (Math.abs(sourceVideo.currentTime - time) < 0.05 && !sourceVideo.seeking && sourceVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    sourceVideo.addEventListener("seeked", resolve, { once: true });
    sourceVideo.addEventListener("error", () => reject(new Error("No se pudo leer un fotograma del video.")), { once: true });
    sourceVideo.currentTime = time;
  });
}

async function recordRealtimeClip(start, end, canvas, context, title, audioTracks, onProgress) {
  sourceVideo.pause();
  await seekVideoTo(start);
  drawRealtimeFrame(context, canvas, title);
  const canvasStream = canvas.captureStream(24);
  const stream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
  const mimeType = recorderMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks = [];
  let animationId = 0;
  let progressId = 0;
  const stopped = new Promise((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onerror = (event) => reject(event.error || new Error("Falló la grabación del clip."));
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
  });
  const draw = () => {
    drawRealtimeFrame(context, canvas, title);
    animationId = requestAnimationFrame(draw);
  };
  const stop = () => {
    cancelAnimationFrame(animationId);
    clearInterval(progressId);
    if (recorder.state === "recording") recorder.stop();
  };

  draw();
  recorder.start(250);
  progressId = window.setInterval(() => {
    const progress = Math.max(0, Math.min(100, Math.round(((sourceVideo.currentTime - start) / Math.max(end - start, 1)) * 100)));
    onProgress(progress);
    if (sourceVideo.currentTime >= end || sourceVideo.ended) {
      sourceVideo.pause();
      stop();
    }
  }, 80);

  try {
    await sourceVideo.play();
    return await stopped;
  } finally {
    stop();
    canvasStream.getTracks().forEach((track) => track.stop());
  }
}

async function createRealtimeFallback(duration, totalClips, format, title) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream || !sourceVideo.captureStream || !recorderMimeType()) {
    throw new Error("El modo compatible no está disponible en este navegador.");
  }
  const dimensions = outputDimensions(format);
  const canvas = document.createElement("canvas");
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext("2d", { alpha: false });
  const captureStream = sourceVideo.captureStream();
  const previousControls = sourceVideo.controls;
  sourceVideo.controls = false;
  setStatus("El motor rápido no está disponible; usando el modo compatible a velocidad real.");

  try {
    for (let index = 0; index < totalClips; index += 1) {
      const start = index * duration;
      const end = Math.min(start + duration, sourceVideo.duration);
      processingText.textContent = `Clip ${index + 1} de ${totalClips} · 0%`;
      const blob = await recordRealtimeClip(
        start,
        end,
        canvas,
        context,
        title,
        captureStream.getAudioTracks(),
        (progress) => {
          processingText.textContent = `Clip ${index + 1} de ${totalClips} · ${progress}%`;
        },
      );
      addClip(blob, index + 1, start, end);
    }
    setStatus(`Listo: ${totalClips} ${totalClips === 1 ? "clip creado" : "clips creados"}. Descárgalos aquí.`);
  } finally {
    sourceVideo.pause();
    sourceVideo.controls = previousControls;
    captureStream.getTracks().forEach((track) => track.stop());
  }
}

async function createVideoClips() {
  if (!currentFile || !Number.isFinite(sourceVideo.duration)) return;

  clearOutputs();
  const file = currentFile;
  const format = selectedFormat();
  const duration = Number(clipLength.value);
  const totalClips = Math.ceil(sourceVideo.duration / duration);
  const dimensions = outputDimensions(format);
  const filter = videoFilter(format, dimensions);
  const title = overlayText.value.trim();
  const sessionPrefix = `clipora-${Date.now()}`;
  const fileExtension = file.name.split(".").pop().toLowerCase();
  const inputExtension = ["mp4", "mov", "webm"].includes(fileExtension) ? fileExtension : "mp4";
  const inputName = `${sessionPrefix}-input.${inputExtension}`;
  const overlayName = `${sessionPrefix}-title.png`;
  const createdFiles = [];
  let ffmpeg;

  createClips.disabled = true;
  changeVideo.disabled = true;
  processing.classList.remove("hidden");
  processingText.textContent = "Cargando el motor de video local…";
  setStatus("La primera vez se descarga el motor; después se reutiliza desde la caché.");

  try {
    const engine = await getFFmpeg();
    ffmpeg = engine.ffmpeg;
    ffmpeg.FS("writeFile", inputName, await engine.fetchFile(file));
    createdFiles.push(inputName);

    if (title) {
      const overlay = await makeTitleOverlay(title, dimensions);
      ffmpeg.FS("writeFile", overlayName, new Uint8Array(await overlay.arrayBuffer()));
      createdFiles.push(overlayName);
    }

    for (let index = 0; index < totalClips; index += 1) {
      const start = index * duration;
      const end = Math.min(start + duration, sourceVideo.duration);
      const outputName = `${sessionPrefix}-clip-${String(index + 1).padStart(2, "0")}.mp4`;
      createdFiles.push(outputName);
      processingText.textContent = `Codificando clip ${index + 1} de ${totalClips} · 0%`;
      reportEncodingProgress = (ratio) => {
        if (!Number.isFinite(ratio)) return;
        const segmentProgress = Math.max(0, Math.min(100, Math.round(ratio * 100)));
        processingText.textContent = `Codificando clip ${index + 1} de ${totalClips} · ${segmentProgress}%`;
      };

      const args = ["-ss", start.toFixed(3), "-i", inputName];
      if (title) args.push("-loop", "1", "-i", overlayName);
      args.push("-t", (end - start).toFixed(3));
      if (title) {
        args.push(
          "-filter_complex",
          `[0:v]${filter}[base];[base][1:v]overlay=0:0:shortest=1[outv]`,
          "-map",
          "[outv]",
          "-map",
          "0:a?",
        );
      } else {
        args.push("-vf", filter);
      }
      args.push(
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "26",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        "-y",
        outputName,
      );

      await ffmpeg.run(...args);
      const data = ffmpeg.FS("readFile", outputName);
      if (!data.length) throw new Error(`El clip ${index + 1} quedó vacío.`);
      addClip(new Blob([data], { type: "video/mp4" }), index + 1, start, end);
    }
    setStatus(`Listo: ${totalClips} ${totalClips === 1 ? "clip creado" : "clips creados"}. Descárgalos aquí.`);
  } catch (error) {
    clearOutputs();
    try {
      await createRealtimeFallback(duration, totalClips, format, title);
    } catch (fallbackError) {
      const fastError = error instanceof Error ? error.message : "Falló la codificación rápida.";
      const compatibleError = fallbackError instanceof Error ? fallbackError.message : "Falló el modo compatible.";
      setStatus(`No se pudieron crear los clips. ${fastError} ${compatibleError}`, true);
    }
  } finally {
    reportEncodingProgress = () => {};
    if (ffmpeg) {
      const virtualFiles = new Set(ffmpeg.FS("readdir", "/"));
      createdFiles.forEach((path) => {
        if (virtualFiles.has(path)) ffmpeg.FS("unlink", path);
      });
    }
    processing.classList.add("hidden");
    createClips.disabled = false;
    changeVideo.disabled = false;
  }
}

fileInput.addEventListener("change", (event) => loadFile(event.target.files[0]));
changeVideo.addEventListener("click", () => {
  fileInput.value = "";
  fileInput.click();
});
clipLength.addEventListener("change", updateClipEstimate);
createClips.addEventListener("click", createVideoClips);

uploadZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  uploadZone.classList.add("is-dragging");
});
uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("is-dragging"));
uploadZone.addEventListener("drop", (event) => {
  event.preventDefault();
  uploadZone.classList.remove("is-dragging");
  loadFile(event.dataTransfer.files[0]);
});

window.addEventListener("beforeunload", () => {
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  outputUrls.forEach((url) => URL.revokeObjectURL(url));
});
