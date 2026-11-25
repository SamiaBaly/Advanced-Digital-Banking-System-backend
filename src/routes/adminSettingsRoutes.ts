
import { Router, Response } from "express";
import mongoose from "mongoose";

import BankSettings from "../models/BankSettings";

import {
  authenticateToken,
  requireAdmin,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireAdmin);

// GET: Retrieve Bank Settings
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    let settings = await BankSettings.findOne({
      settingsKey: "global",
    });

    if (!settings) {
      settings = await BankSettings.create({
        settingsKey: "global",
      });
    }

    res.status(200).json({
      success: true,
      message: "Bank settings retrieved successfully.",
      data: settings,
    });
  } catch (error) {
    console.error("Admin settings retrieval error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve bank settings.",
    });
  }
});

// PATCH: Update Bank Settings
router.patch("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      dailyTransferLimitPaisa,
      maxSingleTransactionPaisa,
      minimumAccountBalancePaisa,
      transferFeePaisa,
      allowTransfers,
      allowNewAccounts,
    } = req.body;

    const numericFields = {
      dailyTransferLimitPaisa,
      maxSingleTransactionPaisa,
      minimumAccountBalancePaisa,
      transferFeePaisa,
    };

    for (const [field, value] of Object.entries(numericFields)) {
      if (
        value !== undefined &&
        (!Number.isSafeInteger(value) || value < 0)
      ) {
        res.status(400).json({
          success: false,
          message: `${field} must be a non-negative safe integer.`,
        });
        return;
      }
    }

    if (
      allowTransfers !== undefined &&
      typeof allowTransfers !== "boolean"
    ) {
      res.status(400).json({
        success: false,
        message: "allowTransfers must be a boolean.",
      });
      return;
    }

    if (
      allowNewAccounts !== undefined &&
      typeof allowNewAccounts !== "boolean"
    ) {
      res.status(400).json({
        success: false,
        message: "allowNewAccounts must be a boolean.",
      });
      return;
    }

    const updateData: Record<string, unknown> = {};

    for (const [field, value] of Object.entries(numericFields)) {
      if (value !== undefined) {
        updateData[field] = value;
      }
    }

    if (allowTransfers !== undefined) {
      updateData.allowTransfers = allowTransfers;
    }

    if (allowNewAccounts !== undefined) {
      updateData.allowNewAccounts = allowNewAccounts;
    }

    const userId = req.authUser?.userId;

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      res.status(401).json({
        success: false,
        message: "Invalid authenticated user.",
      });
      return;
    }

    updateData.updatedBy = userId;

    const settings = await BankSettings.findOneAndUpdate(
      { settingsKey: "global" },
      {
        $set: updateData,
        $setOnInsert: { settingsKey: "global" },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    res.status(200).json({
      success: true,
      message: "Bank settings updated successfully.",
      data: settings,
    });
  } catch (error) {
    console.error("Admin settings update error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update bank settings.",
    });
  }
});

export default router;
