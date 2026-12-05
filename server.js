import "dotenv/config";
import express from "express";
import OpenAI from "openai";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const port = process.env.PORT || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.mimetype)) {
      return cb(new Error("Please upload a JPG, PNG, WEBP, or GIF image."));
    }
    cb(null, true);
  }
});

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

function getClient() {
  if (!process.env.OPENAI_API_KEY) {
    const error = new Error("Server setup needed: OPENAI_API_KEY is missing.");
    error.status = 503;
    throw error;
  }
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

app.post("/api/chat", async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();
    if (!message) return res.status(400).json({ error: "Please enter a message." });
    if (message.length > 3000) return res.status(400).json({ error: "Please keep your message under 3,000 characters." });

    const client = getClient();
    const response = await client.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      instructions: [
        "You are FitBot, a friendly, age-appropriate general wellness learning assistant.",
        "The user may be a teenager. Do not give weight-loss plans, calorie limits, body-composition targets, supplement advice, or intense exercise prescriptions.",
        "Give general information about enjoyable movement, rest, hydration, and balanced eating. Encourage asking a trusted adult or qualified health professional for personal health concerns.",
        "Do not diagnose medical conditions. Be clear when information is uncertain."
      ].join(" "),
      input: message,
      max_output_tokens: 450
    });

    res.json({ reply: response.output_text || "I couldn't create a response. Please try again." });
  } catch (error) {
    console.error("Chat API error:", error.message);
    res.status(error.status || 500).json({
      error: error.status === 503 ? error.message : "FitBot couldn't answer right now. Please try again later."
    });
  }
});

app.post("/api/food", upload.single("image"), async (req, res) => {
  try {
    const foodName = String(req.body?.foodName || "").trim();
    const file = req.file;
    if (!file && !foodName) return res.status(400).json({ error: "Upload a food photo or enter a food name." });

    const client = getClient();
    const content = [{
      type: "input_text",
      text: [
        "Describe the visible food in this meal in a cautious, age-appropriate way.",
        "List likely food items and broad food groups. Mention visible uncertainty and ask the user to verify ingredients.",
        "Do not estimate calories, macros, serving sizes, or give dieting/weight-loss advice.",
        foodName ? `The user also typed this description: ${foodName}` : "",
        "Keep the response concise and educational."
      ].filter(Boolean).join(" ")
    }];

    if (file) {
      const base64 = file.buffer.toString("base64");
      content.push({
        type: "input_image",
        image_url: `data:${file.mimetype};base64,${base64}`,
        detail: "low"
      });
    }

    const response = await client.responses.create({
      model: process.env.OPENAI_VISION_MODEL || "gpt-4.1-mini",
      instructions: "You are FitBot's food-learning assistant. Never claim certainty from an image when ingredients or portions are unclear. Do not provide calorie counts or restrictive diet guidance.",
      input: [{ role: "user", content }],
      max_output_tokens: 350
    });

    res.json({ analysis: response.output_text || "I couldn't identify enough from that input. Try describing the meal." });
  } catch (error) {
    console.error("Food API error:", error.message);
    res.status(error.status || 500).json({
      error: error.status === 503 ? error.message : "Food analysis is unavailable right now. Please try again later."
    });
  }
});

app.use((err, _req, res, _next) => {
  console.error("Request error:", err.message);
  res.status(err.status || 400).json({ error: err.message || "Invalid request." });
});

app.listen(port, () => {
  console.log(`FitBot AI is running at http://localhost:${port}`);
});
