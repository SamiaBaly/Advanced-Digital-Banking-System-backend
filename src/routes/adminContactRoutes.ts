
import { Router, Response } from "express";
import mongoose from "mongoose";
import ContactMessage from "../models/ContactMessage";
import {
  authenticateToken,
  requireAdmin,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

// Protect all routes: Admin only
router.use(authenticateToken, requireAdmin);

// GET: Get all contact messages
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const status = String(req.query.status || "");
    const search = String(req.query.search || "").trim();

    const filter: Record<string, unknown> = {};

    if (status) {
      if (!["pending", "in_progress", "resolved"].includes(status)) {
        res.status(400).json({
          success: false,
          message: "Invalid status filter.",
        });
        return;
      }

      filter.status = status;
    }

    if (search) {
      const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      filter.$or = [
        { name: { $regex: safeSearch, $options: "i" } },
        { email: { $regex: safeSearch, $options: "i" } },
        { message: { $regex: safeSearch, $options: "i" } },
      ];
    }

    const [messages, total] = await Promise.all([
      ContactMessage.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      ContactMessage.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      message: "Contact messages retrieved successfully.",
      data: messages,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get contact messages error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve contact messages.",
    });
  }
});

// PATCH: Update contact message status
router.patch(
  "/:id/status",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const messageId = String(req.params.id);
      const { status } = req.body;

      if (!mongoose.isValidObjectId(messageId)) {
        res.status(400).json({
          success: false,
          message: "Invalid message ID.",
        });
        return;
      }

      if (!["pending", "in_progress", "resolved"].includes(status)) {
        res.status(400).json({
          success: false,
          message: "Invalid status value.",
        });
        return;
      }

      const message = await ContactMessage.findByIdAndUpdate(
        messageId,
        { status },
        { new: true, runValidators: true }
      );

      if (!message) {
        res.status(404).json({
          success: false,
          message: "Contact message not found.",
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Contact message status updated successfully.",
        data: message,
      });
    } catch (error) {
      console.error("Update contact status error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to update contact message status.",
      });
    }
  }
);

// PATCH: Save admin reply
router.patch(
  "/:id/reply",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const messageId = String(req.params.id);
      const { adminReply } = req.body;

      if (!mongoose.isValidObjectId(messageId)) {
        res.status(400).json({
          success: false,
          message: "Invalid message ID.",
        });
        return;
      }

      if (
        typeof adminReply !== "string" ||
        adminReply.trim().length < 1 ||
        adminReply.trim().length > 2000
      ) {
        res.status(400).json({
          success: false,
          message: "Reply must be between 1 and 2000 characters.",
        });
        return;
      }

      const message = await ContactMessage.findByIdAndUpdate(
        messageId,
        {
          adminReply: adminReply.trim(),
          repliedAt: new Date(),
        },
        { new: true, runValidators: true }
      );

      if (!message) {
        res.status(404).json({
          success: false,
          message: "Contact message not found.",
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Admin reply saved successfully.",
        data: message,
      });
    } catch (error) {
      console.error("Save admin reply error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to save admin reply.",
      });
    }
  }
);

export default router;
