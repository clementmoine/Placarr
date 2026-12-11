/**
 * Interrupteur de diagnostic : `localStorage["placarr.scan.serverIdentify"] =
 * "1"` confie toute l'identification visuelle au serveur. Le téléphone ne
 * charge alors ni les modèles (empreinte, lecture du texte) ni les index de
 * cartes ; la caméra en direct et le code-barres ne changent pas. Sert à
 * savoir si la reconnaissance faite sur l'appareil fait tuer la page par iOS
 * (mémoire). À poser depuis la console de l'inspecteur web.
 */
export const SCAN_SERVER_IDENTIFY_FLAG = "placarr.scan.serverIdentify";

export function serverIdentifyOnly(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      window.localStorage.getItem(SCAN_SERVER_IDENTIFY_FLAG) === "1"
    );
  } catch {
    return false;
  }
}
