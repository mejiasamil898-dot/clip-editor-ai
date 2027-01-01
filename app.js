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

const maximumFileSize = 2 * 1024 * 1024 * 1024;
let currentFile = null;
let currentObjectUrl = null;
let outputUrls = [];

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
    setStatus("El archivo supera el límite de 2 GB.", true);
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

function makeCanvas() {
  const canvas = document.createElement("canvas");
  const width = sourceVideo.videoWidth;
  const height = sourceVideo.videoHeight;

  if (selectedFormat() === "portrait") {
    canvas.width = 720;
    canvas.height = 1280;
  } else if (selectedFormat() === "square") {
    canvas.width = 1080;
    canvas.height = 1080;
  } else {
    const scale = Math.min(1, 1920 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
  }
  return canvas;
}

function drawVideoFrame(context, canvas, title) {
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

  const fontSize = Math.round(canvas.width * 0.055);
  const padding = Math.round(fontSize * 0.65);
  context.font = `700 ${fontSize}px "DM Sans", sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const lines = title.match(/.{1,24}(?:\s|$)|\S+/g) || [title];
  const lineHeight = fontSize * 1.2;
  const boxWidth = Math.min(canvas.width - padding * 2, Math.max(...lines.map((line) => context.measureText(line.trim()).width)) + padding * 2);
  const boxHeight = lines.length * lineHeight + padding;
  const boxY = canvas.height - Math.round(canvas.height * 0.09) - boxHeight;

  context.fillStyle = "rgba(10, 12, 10, 0.68)";
  context.beginPath();
  context.roundRect((canvas.width - boxWidth) / 2, boxY, boxWidth, boxHeight, Math.round(fontSize * 0.3));
  context.fill();
  context.fillStyle = "#ffffff";
  lines.forEach((line, index) => {
    context.fillText(line.trim(), canvas.width / 2, boxY + padding / 2 + lineHeight * (index + 0.5), boxWidth - padding);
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

function mimeTypeForRecording() {
  const options = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return options.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

async function recordClip(start, end, canvas, context, title, audioTracks, onProgress) {
  sourceVideo.pause();
  await seekVideoTo(start);
  drawVideoFrame(context, canvas, title);

  const canvasStream = canvas.captureStream(30);
  const tracks = [...canvasStream.getVideoTracks(), ...audioTracks];
  const stream = new MediaStream(tracks);
  const mimeType = mimeTypeForRecording();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks = [];
  let animationId = 0;
  let progressId = 0;
  let resolveStop;
  let rejectStop;
  const stopped = new Promise((resolve, reject) => {
    resolveStop = resolve;
    rejectStop = reject;
  });

  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.onerror = (event) => {
    rejectStop(event.error || new Error("Falló la grabación del clip."));
  };
  recorder.onstop = () => resolveStop(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));

  const draw = () => {
    drawVideoFrame(context, canvas, title);
    animationId = requestAnimationFrame(draw);
  };

  const stopRecording = () => {
    cancelAnimationFrame(animationId);
    clearInterval(progressId);
    if (recorder.state === "recording") recorder.stop();
  };

  draw();
  recorder.start(250);
  progressId = window.setInterval(() => {
    onProgress(sourceVideo.currentTime, end);
    if (sourceVideo.currentTime >= end || sourceVideo.ended) {
      sourceVideo.pause();
      stopRecording();
    }
  }, 80);

  try {
    await sourceVideo.play();
    const blob = await stopped;
    canvasStream.getTracks().forEach((track) => track.stop());
    return blob;
  } catch (error) {
    stopRecording();
    canvasStream.getTracks().forEach((track) => track.stop());
    throw error;
  }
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
  download.download = `${currentFile.name.replace(/\.[^.]+$/, "")}-clip-${String(index).padStart(2, "0")}.webm`;
  download.setAttribute("aria-label", `Descargar clip ${index}`);
  download.textContent = "↓";
  card.append(thumbnail, info, download);
  clipList.append(card);
  clipCount.textContent = String(index);
  emptyState.classList.add("hidden");
}

async function createVideoClips() {
  if (!currentFile || !Number.isFinite(sourceVideo.duration)) return;
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream || !sourceVideo.captureStream) {
    setStatus("Tu navegador no admite la exportación de clips. Prueba con Chrome o Edge actualizado.", true);
    return;
  }
  if (!mimeTypeForRecording()) {
    setStatus("Tu navegador no admite exportar clips WebM.", true);
    return;
  }

  clearOutputs();
  const duration = Number(clipLength.value);
  const totalClips = Math.ceil(sourceVideo.duration / duration);
  const title = overlayText.value.trim();
  const canvas = makeCanvas();
  const context = canvas.getContext("2d", { alpha: false });
  const captureStream = sourceVideo.captureStream();
  const audioTracks = captureStream.getAudioTracks();
  const previousControls = sourceVideo.controls;
  sourceVideo.controls = false;
  createClips.disabled = true;
  processing.classList.remove("hidden");
  setStatus("Los clips se están procesando en este dispositivo.");

  try {
    for (let index = 0; index < totalClips; index += 1) {
      const start = index * duration;
      const end = Math.min(start + duration, sourceVideo.duration);
      processingText.textContent = `Clip ${index + 1} de ${totalClips}`;
      const blob = await recordClip(start, end, canvas, context, title, audioTracks, (time, clipEnd) => {
        const withinClip = Math.max(0, time - start);
        const clipProgress = Math.min(100, Math.round((withinClip / Math.max(clipEnd - start, 1)) * 100));
        processingText.textContent = `Clip ${index + 1} de ${totalClips} · ${clipProgress}%`;
      });
      addClip(blob, index + 1, start, end);
    }
    setStatus(`Listo: ${totalClips} ${totalClips === 1 ? "clip creado" : "clips creados"}. Descárgalos aquí.`);
  } catch (error) {
    setStatus(error instanceof Error ? `No se pudieron crear los clips: ${error.message}` : "No se pudieron crear los clips.", true);
  } finally {
    sourceVideo.pause();
    sourceVideo.controls = previousControls;
    captureStream.getTracks().forEach((track) => track.stop());
    processing.classList.add("hidden");
    createClips.disabled = false;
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
