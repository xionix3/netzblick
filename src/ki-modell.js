// Sprachmodell für den KI-Chat: Gemma 3 4B (Google), quantisierungsbewusst trainiert, 4 Bit (Q4_0), GGUF.
// Fest auf eine Version (Commit) gepinnt und per SHA-256 geprüft, damit sich die Datei nie unbemerkt ändert.
// Verglichen mit Qwen2.5 1.5B/Qwen3 1.7B/4B, Gemma 3 1B/4B Q4_K_M und SmolLM3 3B (Workflow „KI prüfen“):
// bestes Deutsch, übernimmt die Zahlen der App zuverlässig.
export const MODEL = {
  // Kennung der Modellversion: eigener Dateiname; ein neues Modell ersetzt das alte erst, wenn es fertig geladen ist
  id: 'gemma-3-4b-it-qat-q4_0-165f274',
  name: 'Gemma 3 4B von Google',
  license: 'Gemma-Nutzungsbedingungen',
  terms: 'https://ai.google.dev/gemma/terms',
  prohibited: 'https://ai.google.dev/gemma/prohibited_use_policy',
  url: 'https://huggingface.co/unsloth/gemma-3-4b-it-qat-GGUF/resolve/165f274ab15d1c7c8fa8ba7336e64666f4d4151c/gemma-3-4b-it-qat-Q4_0.gguf',
  size: 2370065536,
  sha256: 'b4987b5c1da6e1443290cb16b046dc63cd38988a3db509841a7eed32e4d743d4',
};
