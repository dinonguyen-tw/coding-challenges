// Step 3 of the address pipeline: a local LLM (Ollama) for what the rules could not read.
// Off unless Ollama answers within a short probe; the quote engine never calls it.

export interface LlmClient {
  readonly model: string;
  /** Returns the raw JSON text the model produced under `schema`. */
  complete(system: string, user: string, schema: object): Promise<string>;
}

export interface OllamaOptions { host?: string; model?: string; probeMs?: number; timeoutMs?: number; keepAlive?: string }

interface TagList { models?: { name?: string; model?: string }[] }
interface ChatReply { message?: { content?: string } }

/** A client for a running Ollama with the model pulled, or null (with the reason) when that is not the case. */
export async function connectOllama(opts: OllamaOptions = {}): Promise<{ client: LlmClient | null; reason: string }> {
  const host = (opts.host ?? process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434").replace(/\/$/, "");
  const base = /^https?:\/\//.test(host) ? host : `http://${host}`;
  const model = opts.model ?? process.env.CC4_LLM_MODEL ?? "qwen2.5:7b";
  let tags: TagList;
  try {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(opts.probeMs ?? 800) });
    if (!res.ok) return { client: null, reason: `Ollama at ${base} answered ${res.status}` };
    tags = (await res.json()) as TagList;
  } catch {
    return { client: null, reason: `Ollama not reachable at ${base}` };
  }
  const names = (tags.models ?? []).flatMap((m) => [m.name, m.model]).filter((n): n is string => !!n);
  const withTag = model.includes(":") ? model : `${model}:latest`;
  if (!names.includes(model) && !names.includes(withTag)) return { client: null, reason: `model ${model} not pulled (ollama pull ${model})` };

  const client: LlmClient = {
    model,
    async complete(system, user, schema) {
      const res = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
        body: JSON.stringify({
          model,
          stream: false,
          format: schema,
          keep_alive: opts.keepAlive ?? "15m",
          options: { temperature: 0, seed: 7 },
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
        }),
      });
      if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
      return ((await res.json()) as ChatReply).message?.content ?? "";
    },
  };
  return { client, reason: `LLM fallback on: ${model} at ${base}` };
}
