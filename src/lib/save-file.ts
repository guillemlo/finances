/**
 * Desa un fitxer al dispositiu. A l'iPhone i a l'iPad, amb l'app a la pantalla d'inici, un enllaç de baixada obre una
 * vista prèvia d'on costa sortir: s'hi fa servir el menú de compartir («Desa a Fitxers»).
 *
 * - `saved`: fet;
 * - `cancelled`: s'ha tancat el menú;
 * - `tap`: el fitxer ha trigat massa a arribar i el navegador demana un altre toc per obrir el menú.
 */
export async function saveFile(file: File): Promise<"saved" | "cancelled" | "tap"> {
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
  if (apple && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "saved";
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      if (name === "AbortError") return "cancelled";
      if (name === "NotAllowedError") return "tap";
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "saved";
}
