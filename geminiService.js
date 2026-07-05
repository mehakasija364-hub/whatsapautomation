// geminiService.js
// Gemini is used ONLY for answering general FAQ-style questions
// after the main question flow is complete.
// It is NOT used to manage the conversation flow.
//
// NOTE: This uses the current "@google/genai" SDK. The older
// "@google/generative-ai" package (and gemini-1.5-* models) are
// deprecated/shut down — do not revert to them.

const { GoogleGenAI } = require("@google/genai");

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const FALLBACK_REPLY =
  "Thanks for your message! Our team will get back to you shortly with more details.";

const SYSTEM_CONTEXT = `
You are a friendly customer support assistant for "C3 Studio", a company that creates
gifting hampers for occasions like weddings, baby showers, birthdays, corporate gifting,
and kids' return gifts.

Studio address: E-10 Sector 15, Noida
Website: https://www.c3studio.in

Hampers start from ₹350 and can be customised based on theme, occasion, and budget.
Eatable items in hampers can include things like Ragi Chips, Paan Gulkand, Jujubes,
Flavoured Popcorn, Garlic Toasties, Cookies, Lavash, Vegetable Chips, Corn Crunch, and French Hearts.

Answer the customer's question politely, briefly (2-4 sentences), and helpfully.
If you don't know the exact answer, politely say our team will get back to them with
more details, and suggest they can also visit the studio or arrange a video call.
Never mention that you are an AI model, and never discuss pricing you are unsure of.
`;

/**
 * Get an FAQ answer from Gemini for a free-text customer question.
 */
async function getFAQAnswer(question) {
  if (!ai) {
    return FALLBACK_REPLY;
  }

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `${SYSTEM_CONTEXT}\n\nCustomer question: "${question}"\n\nYour reply:`
    });

    const text = response?.text;
    return text && text.trim().length > 0 ? text.trim() : FALLBACK_REPLY;
  } catch (error) {
    console.error("Error calling Gemini API:", error.message);
    return FALLBACK_REPLY;
  }
}

module.exports = {
  getFAQAnswer
};
