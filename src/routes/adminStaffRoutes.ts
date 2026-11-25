
import { Router, Response } from "express";
import mongoose from "mongoose";
import User from "../models/User";
import {
  authenticateToken,
  requireAdmin,
  AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireAdmin);

// GET: All Bank Staff with Search, Filter and Pagination
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const status =
      typeof req.query.status === "string" ? req.query.status : "";

    const filter: Record<string, any> = {
      role: "bank_staff",
    };

    if (["active", "inactive", "blocked"].includes(status)) {
      filter.userStatus = status;
    }

    if (search) {
      const regex = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );

      filter.$or = [
        { fullName: regex },
        { email: regex },
        { phone: regex },
      ];
    }

    const [staff, total] = await Promise.all([
      User.find(filter)
        .select("-passwordHash -transactionPinHash")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      User.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: staff,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Admin staff fetch error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch staff.",
    });
  }
});

// GET: Single Staff Details
router.get("/:id", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const idParam = req.params.id;
    const id = Array.isArray(idParam) ? idParam[0] : idParam;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid staff ID.",
      });
      return;
    }

    const staff = await User.findOne({
      _id: id,
      role: "bank_staff",
    }).select("-passwordHash -transactionPinHash");

    if (!staff) {
      res.status(404).json({
        success: false,
        message: "Staff member not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: staff,
    });
  } catch (error) {
    console.error("Admin staff details error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch staff details.",
    });
  }
});

// PATCH: Update Staff Status
router.patch("/:id/status", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const idParam = req.params.id;
    const id = Array.isArray(idParam) ? idParam[0] : idParam;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid staff ID.",
      });
      return;
    }

    const { userStatus } = req.body;

    const allowedStatuses = ["active", "inactive", "blocked"];

    if (!allowedStatuses.includes(userStatus)) {
      res.status(400).json({
        success: false,
        message: "Invalid staff status.",
      });
      return;
    }

    const staff = await User.findOneAndUpdate(
      {
        _id: id,
        role: "bank_staff",
      },
      {
        $set: { userStatus },
      },
      {
        new: true,
        runValidators: true,
      }
    ).select("-passwordHash -transactionPinHash");

    if (!staff) {
      res.status(404).json({
        success: false,
        message: "Staff member not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Staff status updated successfully.",
      data: staff,
    });
  } catch (error) {
    console.error("Admin staff status update error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update staff status.",
    });
  }
});

export default router;
