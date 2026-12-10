/**
 * 统一大模型客户端（由 myusellm 技能生成）
 *
 * - 端点、密钥、模型默认来自技能统一配置，可通过环境变量覆盖。
 * - 使用 OpenAI 兼容的 /chat/completions 与 /images/generations 接口。
 * - 仅依赖全局 fetch，不引入额外 npm 依赖，避免影响现有构建。
 */

export const LLM_CONFIG = {
  baseURL:
    process.env.LLM_BASE_URL ?? "https://apihub.agnes-ai.com/v1",
  apiKey:
    process.env.LLM_API_KEY ??
    "sk-vWM7RHG5n7bljBNi3GgHfygxqiKlUYrPWZLLSUByIGm4BiM9",
  textModel: process.env.LLM_TEXT_MODEL ?? "Agnes-2.5-flash",
  imageModel: process.env.LLM_IMAGE_MODEL ?? "Agnes-Image-2.1-flash",
} as const;

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type ChatCompletionResponse = {
  choices?: Array<{ message?: { content?: string } }>;
};

type ImageGenerationResponse = {
  data?: Array<{ url?: string; b64_json?: string }>;
};

/** 调用文本大模型，返回首个回复文本。 */
export async function chatText(
  messages: ChatMessage[],
  options: { model?: string; temperature?: number } = {},
): Promise<string> {
  const response = await fetch(`${LLM_CONFIG.baseURL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${LLM_CONFIG.apiKey}`,
    },
    body: JSON.stringify({
      model: options.model ?? LLM_CONFIG.textModel,
      messages,
      temperature: options.temperature ?? 0.7,
      stream: false,
    }),
  });

  if (!response.ok) {
    throw new Error(
      `文本大模型请求失败: ${response.status} ${await response.text()}`,
    );
  }

  const data = (await response.json()) as ChatCompletionResponse;
  return data.choices?.[0]?.message?.content ?? "";
}

/** 调用图片大模型，返回图片 URL（若接口返回 base64 则转为 data URL）。 */
export async function generateImage(
  prompt: string,
  options: { size?: string; n?: number } = {},
): Promise<string> {
  const response = await fetch(`${LLM_CONFIG.baseURL}/images/generations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${LLM_CONFIG.apiKey}`,
    },
    body: JSON.stringify({
      model: LLM_CONFIG.imageModel,
      prompt,
      size: options.size ?? "1024x1024",
      n: options.n ?? 1,
      response_format: "url",
    }),
  });

  if (!response.ok) {
    throw new Error(
      `图片大模型请求失败: ${response.status} ${await response.text()}`,
    );
  }

  const data = (await response.json()) as ImageGenerationResponse;
  const first = data.data?.[0];
  if (first?.url) return first.url;
  if (first?.b64_json) return `data:image/png;base64,${first.b64_json}`;
  throw new Error("图片大模型未返回可用结果");
}

/** 智能图片优化：最长边限制 1200px，等比缩放后转为 WebP（无损质量）。 */
export const IMAGE_MAX_EDGE = 1200;

function loadBitmap(source: Blob): Promise<ImageBitmap> {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(source);
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(source);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image as unknown as ImageBitmap);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("图片解码失败"));
    };
    image.src = url;
  });
}

/**
 * 在浏览器端压缩图片：超大图片自动等比裁剪至最长边 1200px，
 * 并以 WebP 无损质量导出，便于网络传输和手机端快速展示。
 * 该工具仅在浏览器环境可用（服务端调用会抛出错误）。
 */
export async function optimizeImageToWebP(
  file: Blob,
  maxEdge: number = IMAGE_MAX_EDGE,
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("optimizeImageToWebP 仅可在浏览器环境使用");
  }

  const bitmap = await loadBitmap(file);
  const width = (bitmap as ImageBitmap).width ?? (bitmap as unknown as HTMLImageElement).naturalWidth;
  const height = (bitmap as ImageBitmap).height ?? (bitmap as unknown as HTMLImageElement).naturalHeight;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法创建 Canvas 2D 上下文");
  context.drawImage(bitmap as CanvasImageSource, 0, 0, targetWidth, targetHeight);
  if (typeof (bitmap as ImageBitmap).close === "function") {
    (bitmap as ImageBitmap).close();
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("WebP 编码失败"))),
      "image/webp",
      1,
    );
  });
}
