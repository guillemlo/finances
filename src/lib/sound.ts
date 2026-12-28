/** So curt en desar un moviment: dues notes suaus fetes amb Web Audio (cap fitxer). Es pot apagar a Ajustos. */
const KEY = "so-desar";
let context: AudioContext | null = null;

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Sense emmagatzematge (navegació privada): no es pot recordar.
  }
}

/** L'iPhone només deixa sonar si l'àudio s'activa durant el toc: cal cridar-ho abans d'esperar la resposta del servidor. */
export function prepareSound() {
  if (!soundEnabled() || typeof AudioContext === "undefined") return;
  context ??= new AudioContext();
  void context.resume().catch(() => {});
}

export function playSaved() {
  if (!soundEnabled() || !context || context.state !== "running") return;
  const now = context.currentTime;
  for (const [i, frequency] of [659.25, 987.77].entries()) {
    const start = now + i * 0.09;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.12, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
    osc.connect(gain).connect(context.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  }
}
