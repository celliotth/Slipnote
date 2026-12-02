/** Voice capture — transcription + LLM structuring (all env-driven). */
export const voiceConfig = {
  transcribe: {
    // With only an API key set, use OpenAI itself.
    baseUrl:
      process.env.SLIPNOTE_TRANSCRIBE_URL ||
      process.env.OPENAI_API_BASE ||
      (process.env.SLIPNOTE_TRANSCRIBE_API_KEY || process.env.OPENAI_API_KEY ? "https://api.openai.com/v1" : ""),
    apiKey:
      process.env.SLIPNOTE_TRANSCRIBE_API_KEY ?? process.env.OPENAI_API_KEY ?? "",
    model: process.env.SLIPNOTE_TRANSCRIBE_MODEL ?? "whisper-1",
    enabled: Boolean(
      process.env.SLIPNOTE_TRANSCRIBE_URL ||
        process.env.SLIPNOTE_TRANSCRIBE_API_KEY ||
        process.env.OPENAI_API_KEY,
    ),
  },
  llm: {
    baseUrl: (
      process.env.SLIPNOTE_LLM_BASE_URL ||
      process.env.OLLAMA_BASE_URL ||
      (process.env.SLIPNOTE_LLM_API_KEY || process.env.OPENAI_API_KEY ? "https://api.openai.com/v1" : "http://ollama:11434/v1")
    ).replace(/\/$/, ""),
    apiKey: process.env.SLIPNOTE_LLM_API_KEY ?? process.env.OPENAI_API_KEY ?? "",
    model: process.env.SLIPNOTE_LLM_MODEL ?? "llama3.2:3b",
    enabled:
      process.env.SLIPNOTE_LLM_ENABLED === "true" ||
      Boolean(
        process.env.SLIPNOTE_LLM_BASE_URL ||
          process.env.OLLAMA_BASE_URL ||
          process.env.SLIPNOTE_LLM_API_KEY,
      ),
  },
  rateLimit: {
    transcribeMax: Number(process.env.SLIPNOTE_VOICE_TRANSCRIBE_MAX ?? "20"),
    structureMax: Number(process.env.SLIPNOTE_VOICE_STRUCTURE_MAX ?? "30"),
    windowMs: Number(process.env.SLIPNOTE_VOICE_RATE_WINDOW_MS ?? "3600000"),
  },
  deleteAudioAfterTranscribe: process.env.SLIPNOTE_VOICE_DELETE_AUDIO !== "false",
} as const;