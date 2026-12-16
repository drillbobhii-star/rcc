type WorkersAiBinding = {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
};

type ProviderPayload = {
  choices?: Array<{ message?: { role?: string; content?: unknown; tool_calls?: unknown } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

export type WorkersAiResult = { payload: ProviderPayload | null; status: number };

function normalizeToolCalls(value: unknown): Array<Record<string, unknown>> | null {
  if (!Array.isArray(value) || value.length > 3) return null;
  const calls: Array<Record<string, unknown>> = [];
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const call = item as Record<string, unknown>;
    const fn = call.function && typeof call.function === "object"
      ? call.function as Record<string, unknown>
      : call;
    const name = typeof fn.name === "string" ? fn.name : "";
    const rawArguments = fn.arguments;
    let args: string;
    if (typeof rawArguments === "string") {
      try {
        const parsed = JSON.parse(rawArguments);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
        args = JSON.stringify(parsed);
      } catch {
        return null;
      }
    } else if (rawArguments && typeof rawArguments === "object" && !Array.isArray(rawArguments)) {
      args = JSON.stringify(rawArguments);
    } else {
      return null;
    }
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(name) || args.length > 6000) return null;
    calls.push({
      id: typeof call.id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(call.id)
        ? call.id
        : "rcc-ai-" + (index + 1),
      type: "function",
      function: { name, arguments: args }
    });
  }
  return calls;
}

/**
 * Native Cloudflare Workers AI adapter.
 * The AI binding is supplied by the Pages dashboard; it needs no API key.
 * Tool definitions are converted from OpenAI's nested format to Workers AI's
 * native { name, description, parameters } format.
 */
export async function requestRccAiWorkersAi(
  binding: WorkersAiBinding,
  model: string,
  requestBody: Record<string, unknown>
): Promise<WorkersAiResult> {
  if (!binding || typeof binding.run !== "function" ||
      !/^@(?:cf|hf)\/[a-z0-9][a-z0-9._/-]{1,180}$/i.test(model)) {
    return { payload: null, status: 503 };
  }

  const sourceTools = requestBody.tools;
  if (!Array.isArray(sourceTools) || sourceTools.length > 16) {
    return { payload: null, status: 400 };
  }
  const tools: Array<Record<string, unknown>> = [];
  for (const rawTool of sourceTools) {
    if (!rawTool || typeof rawTool !== "object" || Array.isArray(rawTool)) {
      return { payload: null, status: 400 };
    }
    const wrapper = rawTool as Record<string, unknown>;
    const fn = wrapper.function;
    if (!fn || typeof fn !== "object" || Array.isArray(fn)) return { payload: null, status: 400 };
    const definition = fn as Record<string, unknown>;
    if (wrapper.type !== "function" || typeof definition.name !== "string" ||
        typeof definition.description !== "string" || !definition.parameters ||
        typeof definition.parameters !== "object") return { payload: null, status: 400 };
    tools.push({
      name: definition.name,
      description: definition.description,
      parameters: definition.parameters
    });
  }

  try {
    const nativeInput = { ...requestBody };
    delete nativeInput.tool_choice;
    delete nativeInput.parallel_tool_calls;
    const raw = await binding.run(model, {
      ...nativeInput,
      tools,
      stream: false
    }) as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { payload: null, status: 502 };
    }

    const choices = Array.isArray(raw.choices) ? raw.choices as Array<Record<string, unknown>> : [];
    const first = choices[0];
    const message = first?.message && typeof first.message === "object"
      ? first.message as Record<string, unknown>
      : null;
    const responseText = typeof raw.response === "string" ? raw.response : null;
    const rawToolCalls = message?.tool_calls ?? raw.tool_calls;
    const toolCalls = rawToolCalls === undefined ? undefined : normalizeToolCalls(rawToolCalls);
    if (rawToolCalls !== undefined && toolCalls === null) return { payload: null, status: 502 };

    const content = message
      ? (message.content ?? null)
      : responseText;
    if (content !== null && typeof content !== "string") return { payload: null, status: 502 };
    if (content === null && (!toolCalls || toolCalls.length === 0)) {
      return { payload: null, status: 502 };
    }

    const usage = raw.usage && typeof raw.usage === "object"
      ? raw.usage as ProviderPayload["usage"]
      : undefined;
    return {
      status: 200,
      payload: {
        choices: [{
          message: {
            role: "assistant",
            content,
            ...(toolCalls?.length ? { tool_calls: toolCalls } : {})
          }
        }],
        ...(usage ? { usage } : {})
      }
    };
  } catch {
    // Do not expose binding errors, account details, prompts or model internals.
    return { payload: null, status: 503 };
  }
}
