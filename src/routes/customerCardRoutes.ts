
import { Router, Response } from "express";
import Card from "../models/Card";
import {
  authenticateToken,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken);

// GET: Customer's Own Cards
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.authUser?.userId || req.authUser.role !== "customer") {
      res.status(403).json({
        success: false,
        message: "Only customers can access their cards.",
      });
      return;
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const status =
      typeof req.query.status === "string" ? req.query.status : "";

    const cardType =
      typeof req.query.cardType === "string" ? req.query.cardType : "";

    const filter: Record<string, unknown> = {
      owner: req.authUser.userId,
    };

    const allowedStatuses = [
      "pending",
      "active",
      "blocked",
      "expired",
      "cancelled",
    ];

    if (status && allowedStatuses.includes(status)) {
      filter.cardStatus = status;
    }

    if (cardType && ["debit", "credit"].includes(cardType)) {
      filter.cardType = cardType;
    }

    const [cards, total] = await Promise.all([
      Card.find(filter)
        .select("-pinHash")
        .populate("owner", "fullName email phone")
        .populate(
          "linkedAccount",
          "accountNumber accountType accountStatus"
        )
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
    console.error("Customer cards fetch error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch your cards.",
    });
  }
});

export default router;
