// Miniatura del vídeo de un ejercicio.
//
// Las fichas importadas ya traen la suya en thumbnail_url (Harbiz la daba incluso para
// los vídeos de Vimeo). Para las creadas a mano se deduce de la URL de YouTube; con
// Vimeo no se puede sin llamar a su API, así que ahí simplemente no hay miniatura.
const YOUTUBE =
  /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/;

export function videoThumbnail(videoUrl: string, stored = ""): string {
  if (stored) return stored;
  const m = (videoUrl ?? "").match(YOUTUBE);
  return m ? `https://img.youtube.com/vi/${m[1]}/mqdefault.jpg` : "";
}
