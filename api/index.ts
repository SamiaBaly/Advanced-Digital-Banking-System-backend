
import type { VercelRequest, VercelResponse } from "@vercel/node";
import app from "../src/app";
import connectDB from "../src/config/db";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  try {
    await connectDB();
    return app(req, res);
  } catch (error) {
    console.error("Vercel API startup error:", error);

    return res.status(503).json({
      success: false,
      message: "Database connection unavailable.",
    });
  }
}
