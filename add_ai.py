import os

out = "/data/user/0/com.vscodroid/files/home/StudyOS/server.ts"

# Read the existing server.ts
with open(out, "r") as f:
    content = f.read()

# The new code to append - AI configuration
ai_code = """

// ===== AI CONFIGURATION =====
const SUPPORTED_MODELS = ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-pro"] as const;
type AiConfiguration = { provider: "google"; model: typeof SUPPORTED_MODELS[number]; apiKey: string };
const DEFAULT_MODEL: AiConfiguration["model"] = "gemini-3.8-flash";
const MAX_AI_INPUT_CHARS = 15000;
const AI_TIMEOUT_MS = 40000;
const AI_RETRY_LIMIT = 2;
const AI_RATE_WINDOW_MS = 60000;
const AI_RATE_LIMIT = 20;
let aiConfiguration: AiConfiguration | null = null;
let ai: GoogleGenAI | null = null;
let aiRequestCounts = new Map<string, { count: number; resetAt: number }>();

async function getEncryptionKey() {
  await mkdir(configDirectory, { recursive: true, mode: 0o700 });
  await chmod(configDirectory, 0o700);
  try {
    const key = await readFile(path.join(configDirectory, "ai-config.key"));
    await chmod(path.join(configDirectory, "ai-config.key"), 0o600);
    return key;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const key = randomBytes(32);
    try {
      await writeFile(path.join(configDirectory, "ai-config.key"), key, { flag: "wx", mode: 0o600 });
      return key;
    } catch (writeError) {
      if ((writeError as NodeJS.ErrnoException).code !== "EEXIST") throw writeError;
      return readFile(path.join(configDirectory, "ai-config.key"));
    }
  }
}

async function persistAiConfiguration(configuration) {
  await mkdir(configDirectory, { recursive: true, mode: 0o700 });
  await chmod(configDirectory, 0o700);
  if (!configuration) {
    try {
      await unlink(path.join(configDirectory, "ai-config.enc")).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
    } catch (e) {
      // ignore
    }
    return;
  }
  const key = await getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(configuration), "utf8"), cipher.final()]);
  const temporaryPath = `${path.join(configDirectory, "ai-config.enc")}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(temporaryPath, JSON.stringify({ iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex"), data: encrypted.toString("hex") }), { mode: 0o600 });
  await rename(temporaryPath, path.join(configDirectory, "ai-config.enc"));
}

async function loadAiConfiguration() {
  try {
    const [key, encryptedFile] = await Promise.all([getEncryptionKey(), readFile(path.join(configDirectory, "ai-config.enc"), "utf8")]);
    const encrypted = JSON.parse(encryptedFile) as { iv: string; tag: string; data: string };
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(encrypted.iv, "hex"));
    decipher.setAuthTag(Buffer.from(encrypted.tag, "hex"));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(encrypted.data, "hex")), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plaintext) as AiConfiguration;
    if (parsed.provider !== "google" || !SUPPORTED_MODELS.includes(parsed.model) || typeof parsed.apiKey !== "string" || !parsed.apiKey) {
      throw new Error("Stored AI configuration is invalid");
    }
    aiConfiguration = parsed;
    ai = new GoogleGenAI({ apiKey: parsed.apiKey });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("[StudyOS] AI configuration could not be loaded. Reconfigure AI in Settings.");
    }
  }
  if (!aiConfiguration && process.env.GEMINI_API_KEY?.trim()) {
    aiConfiguration = { provider: "google", model: DEFAULT_MODEL, apiKey: process.env.GEMINI_API_KEY.trim() };
    ai = new GoogleGenAI({ apiKey: aiConfiguration.apiKey });
  }
}

function getAiErrorStatus(error) {
  if (!error || typeof error !== "object") return 0;
  const status = "status" in error ? Number(error.status) : "statusCode" in error ? Number(error.statusCode) : 0;
  return Number.isFinite(status) ? status : 0;
}

function isRetryable(error) {
  if (!error || typeof error !== "object") return false;
  const status = getAiErrorStatus(error);
  const code = "code" in error ? String(error.code) : "";
  return status === 408 || status === 429 || status >= 500 || ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN"].includes(code);
}

async function generateAiContent(contents, generationConfig, requestSignal) {
  if (!ai || !aiConfiguration) throw new Error("AI is not configured");
  for (let attempt = 0; ; attempt += 1) {
    if (requestSignal?.aborted) throw new Error("AI request was cancelled");
    const controller = new AbortController();
    const abortRequest = () => controller.abort();
    requestSignal?.addEventListener("abort", abortRequest, { once: true });
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, AI_TIMEOUT_MS);
    try {
      return await ai.models.generateContent({
        model: aiConfiguration.model,
        contents,
        config: { ...generationConfig, abortSignal: controller.signal },
      });
    } catch (error) {
      if (requestSignal?.aborted) throw error;
      if (attempt >= AI_RETRY_LIMIT || (!timedOut && !isRetryable(error))) {
        if (timedOut) throw Object.assign(new Error("AI request timed out"), { code: "ETIMEDOUT" });
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    } finally {
      clearTimeout(timeout);
      requestSignal?.removeEventListener("abort", abortRequest);
    }
  }
}
"""

# Append the new code
with open(out, "w") as f:
    f.write(content + ai_code)

print("Added AI configuration code, new length:", len(content + ai_code))