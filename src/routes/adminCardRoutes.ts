
import { Router, Response } from "express";
import mongoose from "mongoose";
import Card from "../models/Card";
import User from "../models/User";
import {
  authenticateToken,
  requireAdmin,
  AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireAdmin);

// GET: All Cards with Search, Filters and Pagination
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const status =
      typeof req.query.status === "string" ? req.query.status : "";

    const cardType =
      typeof req.query.cardType === "string" ? req.query.cardType : "";

    const filter: Record<string, any> = {};

    if (
      status &&
      ["pending", "active", "blocked", "expired", "cancelled"].includes(status)
    ) {
      filter.cardStatus = status;
    }

    if (cardType && ["debit", "credit"].includes(cardType)) {
      filter.cardType = cardType;
    }

    if (search) {
      const regex = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );

      const matchingUsers = await User.find({
        $or: [{ fullName: regex }, { email: regex }],
      }).select("_id");

      const ownerIds = matchingUsers.map((user) => user._id);

      filter.$or = [
        { cardHolderName: regex },
        { cardNumberLast4: regex },
        { owner: { $in: ownerIds } },
      ];
    }

    const [cards, total] = await Promise.all([
      Card.find(filter)
        .populate("owner", "fullName email phone")
        .populate("linkedAccount", "accountNumber accountType")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Card.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: cards,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Admin cards fetch error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch cards.",
    });
  }
});

// GET: Single Card Details
router.get("/:id", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const idParam = req.params.id;
    const id = Array.isArray(idParam) ? idParam[0] : idParam;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid card ID.",
      });
      return;
    }

    const card = await Card.findById(id)
      .populate("owner", "fullName email phone")
      .populate("linkedAccount", "accountNumber accountType accountStatus");

    if (!card) {
      res.status(404).json({
        success: false,
        message: "Card not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: card,
    });
  } catch (error) {
    console.error("Admin card details error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch card details.",
    });
  }
});

// PATCH: Update Card Status
router.patch("/:id/status", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const idParam = req.params.id;
    const id = Array.isArray(idParam) ? idParam[0] : idParam;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid card ID.",
      });
      return;
    }

    const { cardStatus } = req.body;

    const allowedStatuses = [
      "pending",
      "active",
      "blocked",
      "expired",
      "cancelled",
    ];

    if (!allowedStatuses.includes(cardStatus)) {
      res.status(400).json({
        success: false,
        message: "Invalid card status.",
      });
      return;
    }

    const card = await Card.findByIdAndUpdate(
      id,
      { $set: { cardStatus } },
      { new: true, runValidators: true }
    )
      .populate("owner", "fullName email phone")
      .populate("linkedAccount", "accountNumber accountType");

    if (!card) {
      res.status(404).json({
        success: false,
        message: "Card not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Card status updated successfully.",
      data: card,
    });
  } catch (error) {
    console.error("Admin card status update error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update card status.",
    });
  }
});

export default router;
