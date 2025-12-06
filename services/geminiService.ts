import { GoogleGenAI } from "@google/genai";

// Support both Vite (import.meta.env) and Node/Process (process.env) environments
// @ts-ignore - Ignore TS error for import.meta if types aren't set locally
const apiKey = (import.meta as any).env?.VITE_API_KEY || process.env.API_KEY || '';

// Initialize the client
const ai = new GoogleGenAI({ apiKey });

/**
 * Sends the image (with the mask composited on top in red) to Gemini
 * and asks it to remove the red-marked areas.
 */
export const removeBlemish = async (base64Image: string): Promise<string> => {
  if (!apiKey) {
    throw new Error("API Key is missing. Please set VITE_API_KEY in your .env file.");
  }

  // We use gemini-2.5-flash-image for general image editing tasks as per guidelines
  // However, for high fidelity editing, gemini-3-pro-image-preview is often better.
  // Given the "Content Recognition" requirement, let's try the Pro model for quality if allowed,
  // otherwise fallback to flash. The instructions say use 'gemini-2.5-flash-image' for general editing.
  const model = 'gemini-2.5-flash-image';

  try {
    // Remove the data URL prefix if present for the API call
    const cleanBase64 = base64Image.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');

    const response = await ai.models.generateContent({
      model: model,
      contents: {
        parts: [
          {
            inlineData: {
              data: cleanBase64,
              mimeType: 'image/png', // We send the composite as PNG
            },
          },
          {
            text: "The image contains areas marked with bright red highlighter. Remove these red marked areas and the objects/blemishes beneath them. Fill the removed areas to blend seamlessly with the surrounding background context. Output only the final clean image."
          },
        ],
      },
    });

    // Extract the image from the response
    const candidates = response.candidates;
    if (!candidates || candidates.length === 0) {
      throw new Error("No candidates returned from Gemini.");
    }

    const parts = candidates[0].content.parts;
    let resultImage = '';

    for (const part of parts) {
      if (part.inlineData && part.inlineData.data) {
        resultImage = `data:image/png;base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!resultImage) {
      throw new Error("No image data found in response.");
    }

    return resultImage;

  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
};