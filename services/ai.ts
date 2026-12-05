// src/services/ai.ts
// Frontend AI client: calls your backend (NOT Gemini directly)

type StoryResult = { title: string; content: string };
type ChallengeJudgeResult = {
  matchedPrompt: boolean;
  creativityScore: number;
  missionScore: number;
  feedback: string;
  highlights: string[];
};

import { apiUrl, postJson } from './api';

const IMAGE_API_BASE =
  (import.meta as any).env?.VITE_IMAGE_API_BASE_URL?.toString()?.trim() || undefined;

/**
 * Optional: shrink big drawings before upload (keeps your app snappy + avoids 413 errors).
 * Accepts data URLs like "data:image/png;base64,..."
 */
const optimizeImage = (dataUrl: string): Promise<string> =>
  new Promise((resolve) => {
    const img = new Image();
    img.src = dataUrl;
    img.onload = () => {
      const MAX_WIDTH = 768; // safer than 512 for sketches, still lightweight
      const scale = MAX_WIDTH / img.width;

      if (scale >= 1) return resolve(dataUrl);

      const canvas = document.createElement("canvas");
      canvas.width = MAX_WIDTH;
      canvas.height = Math.round(img.height * scale);

      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(dataUrl);

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      // jpeg is much smaller than png for transport
      const out = canvas.toDataURL("image/jpeg", 0.9);
      resolve(out);
    };
    img.onerror = () => resolve(dataUrl);
  });

/**
 * Prepare a drawing for the image model: fit inside 512x512 (the FLUX.2 limit)
 * and flatten onto white. The drawing canvas is transparent, and models read
 * transparent pixels as black, which turned sketches into dark blobs.
 */
const prepareForImageModel = (dataUrl: string, maxSide = 512): Promise<string> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(dataUrl);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.92));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

type ImageMode = "transform" | "cleanup" | "coloring";

async function requestImage(mode: ImageMode, payload: Record<string, unknown>): Promise<string> {
  const data = await postJson<{ imageDataUrl: string }>(
    "/api/ai/transform-sketch",
    { mode, ...payload },
    IMAGE_API_BASE
  );
  if (!data?.imageDataUrl) throw new Error("The AI returned no image.");
  return data.imageDataUrl;
}

export const AIService = {
  /** Throws on failure so the caller can explain what went wrong. */
  async generateColoringPage(topic: string): Promise<string> {
    return requestImage("coloring", { topic });
  },

  /** Throws on failure so the caller can explain what went wrong. */
  async transformSketch(imageBase64: string): Promise<string> {
    return requestImage("transform", { imageDataUrl: await prepareForImageModel(imageBase64) });
  },

  /** Throws on failure so the caller can explain what went wrong. */
  async cleanupDrawing(imageBase64: string): Promise<string> {
    return requestImage("cleanup", { imageDataUrl: await prepareForImageModel(imageBase64) });
  },

  async generateStoryFromAssets(drawings: string[]): Promise<StoryResult | null> {
    try {
      const optimized = await Promise.all(drawings.map(optimizeImage));
      const data = await postJson<StoryResult>("/api/ai/story-from-assets", {
        drawings: optimized,
      });
      if (!data?.title || !data?.content) return null;
      return data;
    } catch (e) {
      console.error("generateStoryFromAssets error", e);
      return null;
    }
  },

  async generateQuiz(
    category: string,
    level: number,
    world?: string,
    age: number = 6
  ): Promise<any[]> {
    try {
      const data = await postJson<{ questions: any[] }>("/api/ai/quiz", {
        category,
        level,
        world,
        age,
      });
      return Array.isArray(data.questions) ? data.questions : [];
    } catch (e) {
      console.error("generateQuiz error", e);
      return [];
    }
  },

  async generateStoryFromPrompt(topic: string, age: number = 6): Promise<StoryResult | null> {
    try {
      const data = await postJson<StoryResult>("/api/ai/story-from-prompt", {
        topic,
        age,
      });
      if (!data?.title || !data?.content) throw new Error("Empty response");
      return data;
    } catch (e) {
      console.error("generateStoryFromPrompt error", e);
      return {
        title: `The Magic of ${topic.substring(0, 20)}`,
        content: `Once upon a time, there was a wonderful adventure involving ${topic}. The stars twinkled and magic filled the air as the journey unfolded. Remember, the true magic is the imagination you bring to it! Keep dreaming big, little explorer.`
      };
    }
  },

  async generateQuizForStory(title: string, content: string, age: number = 6): Promise<any[]> {
    try {
      const data = await postJson<{ questions: any[] }>("/api/ai/story-quiz", {
        title,
        content,
        age,
      });
      if (!data?.questions || data.questions.length === 0) throw new Error("Empty quiz");
      return Array.isArray(data.questions) ? data.questions : [];
    } catch (e) {
      console.error("generateQuizForStory error", e);
      return [
        {
          question: `Did you discover the magic in ${title}?`,
          options: ["Yes!", "Absolutely!", "Of course!", "It was wonderful!"],
          correctIndex: 0
        }
      ];
    }
  },

  async judgeChallengeDrawing(
    imageBase64: string,
    challenge: { title: string; prompt: string; setup: string; goals: string[] }
  ): Promise<ChallengeJudgeResult | null> {
    try {
      const optimized = await optimizeImage(imageBase64);
      const data = await postJson<ChallengeJudgeResult>("/api/ai/judge-challenge", {
        imageDataUrl: optimized,
        challenge,
      });

      if (!data?.feedback) return null;

      return {
        matchedPrompt: Boolean(data.matchedPrompt),
        creativityScore: Number(data.creativityScore || 0),
        missionScore: Number(data.missionScore || 0),
        feedback: String(data.feedback || ''),
        highlights: Array.isArray(data.highlights) ? data.highlights.map(String) : [],
      };
    } catch (e) {
      console.error("judgeChallengeDrawing error", e);
      return null;
    }
  },
};
