
import { Router, type Request, type Response } from "express";
import mongoose from "mongoose";
import { randomInt } from "crypto";

import Account from "../models/Account";
import User from "../models/User";

import {
  authenticateToken,
  requireAdmin,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireAdmin);

// Generate unique 12-digit account number
const generateAccountNumber = async (): Promise<string> => {
  for (let attempt = 0; attempt < 10; attempt++) {
    const accountNumber = String(
      randomInt(100000000000, 999999999999)
    );

    const existingAccount = await Account.exists({
      accountNumber,
    });

    if (!existingAccount) {
      return accountNumber;
    }
  }

  throw new Error("Could not generate a unique account number.");
};

// GET: Get all accounts
router.get("/", async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();
    const accountType = String(req.query.accountType || "").trim();

    const filter: Record<string, unknown> = {};

    if (search) {
      const matchingUsers = await User.find({
        role: "customer",
        $or: [
          { fullName: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
        ],
      }).select("_id");

      const ownerIds = matchingUsers.map((user) => user._id);

      filter.$or = [
        { accountNumber: { $regex: search, $options: "i" } },
        { owner: { $in: ownerIds } },
      ];
    }

    if (["active", "frozen", "blocked", "closed"].includes(status)) {
      filter.accountStatus = status;
    }

    if (["savings", "current", "business"].includes(accountType)) {
      filter.accountType = accountType;
    }

    const [accounts, total] = await Promise.all([
      Account.find(filter)
        .populate("owner", "fullName email phone")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Account.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      message: "Accounts retrieved successfully.",
      data: {
        accounts,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error("Get accounts error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve accounts.",
    });
  }
});

// POST: Create account for a customer
router.post("/", async (req: Request, res: Response) => {
  try {
    const { ownerId, accountType, branchName } = req.body;

    if (!ownerId || !mongoose.isValidObjectId(ownerId)) {
      res.status(400).json({
        success: false,
        message: "A valid customer ID is required.",
      });
      return;
    }

    if (!["savings", "current", "business"].includes(accountType)) {
      res.status(400).json({
        success: false,
        message: "Invalid account type.",
      });
      return;
    }

    if (
      branchName !== undefined &&
      typeof branchName !== "string"
    ) {
      res.status(400).json({
        success: false,
        message: "Branch name must be a string.",
      });
      return;
    }

    const customer = await User.findOne({
      _id: ownerId,
      role: "customer",
      userStatus: "active",
    }).select("_id fullName email");

    if (!customer) {
      res.status(404).json({
        success: false,
        message: "Active customer not found.",
      });
      return;
    }

    const existingAccountCount = await Account.countDocuments({
      owner: customer._id,
    });

    const accountNumber = await generateAccountNumber();

    const account = await Account.create({
      owner: customer._id,
      accountNumber,
      accountType,
      balancePaisa: 0,
      currency: "BDT",
      accountStatus: "active",
      isPrimary: existingAccountCount === 0,
      branchName: branchName?.trim() || null,
    });

    const populatedAccount = await Account.findById(account._id)
      .populate("owner", "fullName email phone");

    res.status(201).json({
      success: true,
      message: "Customer account created successfully.",
      data: populatedAccount,
    });
  } catch (error) {
    console.error("Create account error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create customer account.",
    });
  }
});

// PATCH: Update account status
router.patch("/:id/status", async (req: Request, res: Response) => {
  try {
    const { accountStatus } = req.body;

    if (!["active", "frozen", "blocked", "closed"].includes(accountStatus)) {
      res.status(400).json({
        success: false,
        message: "Invalid account status.",
      });
      return;
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid account ID.",
      });
      return;
    }

    const account = await Account.findByIdAndUpdate(
      req.params.id,
      { $set: { accountStatus } },
      { new: true, runValidators: true }
    ).populate("owner", "fullName email phone");

    if (!account) {
      res.status(404).json({
        success: false,
        message: "Account not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Account status updated successfully.",
      data: account,
    });
  } catch (error) {
    console.error("Update account status error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update account status.",
    });
  }
});

export default router;
