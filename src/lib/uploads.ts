// Tipos de fichero que la web sube a Storage (P3 de la auditoría de diciembre de 2026).
//
// El contentType de una subida lo fija el navegador y Storage lo sirve tal cual: un
// .html o un .svg subido como adjunto se abría como página en el dominio de Storage. Los
// buckets llevan su propia lista blanca de MIME (allowed_mime_types, en una migración);
// estas listas son su espejo en el cliente, para rechazar antes y con un mensaje claro
// en vez de dejar que la subida falle en Storage. Si cambia una, cambia la otra.
//
// Puro, sin dependencias: lo prueba scripts/test-uploads.mjs.

// Bucket «fotos-progreso».
export const PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/gif",
] as const;

// Bucket «adjuntos-chat»: fotos, PDF, audio (las notas de voz: webm en Chrome, ogg en
// Firefox, mp4 en Safari) y vídeo corto.
export const CHAT_ATTACHMENT_TYPES = [
  ...PHOTO_TYPES,
  "application/pdf",
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/aac",
  "audio/wav",
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;

// Lo que se le dice a quien elige otro tipo de fichero.
export const PHOTO_FORMAT_ERROR =
  "Ese formato no se admite. Sube una foto en JPG, PNG, WebP, HEIC o GIF.";
export const CHAT_FORMAT_ERROR =
  "Ese formato no se admite. Puedes adjuntar fotos (JPG, PNG, WebP, HEIC, GIF), PDF, audio o vídeo (MP4, MOV, WebM).";

// Para el `accept` del input: ni SVG ni HTML, que `image/*` o ningún accept sí ofrecían.
// HEIC/HEIF no van en el accept a propósito: si el accept no los lista, Safari en iOS
// convierte la foto a JPEG al subirla, y un JPEG lo ve el coach en cualquier navegador
// (un HEIC, solo en Safari). Si alguien elige un .heic igualmente, se admite.
const NOT_IN_ACCEPT = new Set<string>(["image/heic", "image/heif"]);
export function acceptFor(types: readonly string[]): string {
  return types.filter((t) => !NOT_IN_ACCEPT.has(t)).join(",");
}

// Nombres distintos para el mismo tipo según navegador y sistema.
const ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/heic-sequence": "image/heic",
  "image/heif-sequence": "image/heif",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/mp3": "audio/mpeg",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/x-aac": "audio/aac",
};

// Cuando el navegador no da tipo (HEIC en Chrome de escritorio, por ejemplo).
const BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  gif: "image/gif",
  pdf: "application/pdf",
  weba: "audio/webm",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  aac: "audio/aac",
  wav: "audio/wav",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

// Extensión con la que guardar un fichero sin nombre propio (la nota de voz).
const EXTENSION_FOR: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
};
export function extensionFor(type: string): string {
  return EXTENSION_FOR[type] ?? "bin";
}

// "Audio/WebM; codecs=opus" -> "audio/webm"; "" y octet-stream cuentan como sin tipo.
function normalize(type: string | null | undefined): string {
  const base = (type ?? "").split(";")[0].trim().toLowerCase();
  if (!base || base === "application/octet-stream") return "";
  return ALIASES[base] ?? base;
}

function fromExtension(name: string | null | undefined): string {
  const m = /\.([a-z0-9]+)$/i.exec(name ?? "");
  return m ? (BY_EXTENSION[m[1].toLowerCase()] ?? "") : "";
}

// El contentType con el que subir el fichero, o null si no está permitido. Manda el tipo
// que dice el navegador; solo si no dice nada se deduce de la extensión.
export function uploadContentType(
  file: { name?: string | null; type?: string | null },
  allowed: readonly string[]
): string | null {
  const type = normalize(file.type) || fromExtension(file.name);
  return type && allowed.includes(type) ? type : null;
}
