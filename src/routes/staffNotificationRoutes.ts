
import { Router, type Response } from "express";
import mongoose from "mongoose";

import Notification from "../models/Notification";

import {
  authenticateToken,
  requireStaff,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireStaff);

// GET STAFF NOTIFICATIONS
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staffId = req.authUser?.userId;

    if (!staffId || !mongoose.Types.ObjectId.isValid(staffId)) {
      return res.status(401).json({
        success: false,
        message: "Staff authentication required.",
      });
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const search = String(req.query.search || "").trim();
    const category = String(req.query.category || "").trim();
    const readStatus = String(req.query.readStatus || "all").trim();

    const filter: Record<string, unknown> = {
      recipient: staffId,
    };

    if (readStatus === "read") {
      filter.isRead = true;
    } else if (readStatus === "unread") {
      filter.isRead = false;
    }

    const allowedCategories = [
      "transaction",
      "deposit",
      "withdrawal",
      "loan",
      "security",
      "system",
    ];

    if (category && category !== "all") {
      if (!allowedCategories.includes(category)) {
        return res.status(400).json({
          success: false,
          message: "Invalid notification category.",
        });
      }

      filter.category = category;
    }

    if (search) {
      const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(safeSearch, "i");

      filter.$or = [
        { title: regex },
        { message: regex },
      ];
    }

    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Notification.countDocuments(filter),

      Notification.countDocuments({
        recipient: staffId,
        isRead: false,
      }),
    ]);

    return res.status(200).json({
      success: true,
      message: "Notifications fetched successfully.",
      data: notifications,
      unreadCount,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Staff Get Notifications Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch notifications.",
    });
  }
});

// MARK SINGLE NOTIFICATION AS READ
router.patch("/:id/read", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staffId = req.authUser?.userId;
    const id = String(req.params.id);

    if (!staffId || !mongoose.Types.ObjectId.isValid(staffId)) {
      return res.status(401).json({
        success: false,
        message: "Staff authentication required.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
    }

    const notification = await Notification.findOneAndUpdate(
      {
        _id: id,
        recipient: staffId,
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Notification marked as read.",
      data: notification,
    });
  } catch (error) {
    console.error("Staff Mark Notification Read Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update notification.",
    });
  }
});

// MARK ALL NOTIFICATIONS AS READ
router.patch("/read-all", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staffId = req.authUser?.userId;

    if (!staffId || !mongoose.Types.ObjectId.isValid(staffId)) {
      return res.status(401).json({
        success: false,
        message: "Staff authentication required.",
      });
    }

    const result = await Notification.updateMany(
      {
        recipient: staffId,
        isRead: false,
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: "All notifications marked as read.",
      updatedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("Staff Mark All Notifications Read Error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to mark all notifications as read.",
    });
  }
});

export default router;
