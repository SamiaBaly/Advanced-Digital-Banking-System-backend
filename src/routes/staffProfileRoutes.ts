
import { Router, type Response } from "express";
import mongoose from "mongoose";

import User from "../models/User";
import {
  authenticateToken,
  requireStaff,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken, requireStaff);

// GET: Staff Profile
router.get(
  "/",
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const staffId = req.authUser?.userId;

      if (!staffId) {
        res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
        return;
      }

      const staff = await User.findOne({
        _id: staffId,
        role: "bank_staff",
      }).select(
        "fullName email phone role userStatus isIdentityVerified lastLoginAt createdAt updatedAt"
      );

      if (!staff) {
        res.status(404).json({
          success: false,
          message: "Staff profile not found.",
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Staff profile fetched successfully.",
        data: staff,
      });
    } catch (error) {
      console.error("Staff profile fetch error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to fetch staff profile.",
      });
    }
  }
);

// PATCH: Update Staff Profile
router.patch(
  "/",
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const staffId = req.authUser?.userId;

      if (!staffId) {
        res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
        return;
      }

      const { fullName, phone } = req.body;

      if (
        typeof fullName !== "string" ||
        typeof phone !== "string"
      ) {
        res.status(400).json({
          success: false,
          message: "Full name and phone number are required.",
        });
        return;
      }

      const trimmedName = fullName.trim();
      const trimmedPhone = phone.trim();

      if (!trimmedName || trimmedName.length > 100) {
        res.status(400).json({
          success: false,
          message: "Full name must be between 1 and 100 characters.",
        });
        return;
      }

      if (!trimmedPhone || trimmedPhone.length > 20) {
        res.status(400).json({
          success: false,
          message: "Please provide a valid phone number.",
        });
        return;
      }

      const staff = await User.findOne({
        _id: staffId,
        role: "bank_staff",
      });

      if (!staff) {
        res.status(404).json({
          success: false,
          message: "Staff profile not found.",
        });
        return;
      }

      const existingPhone = await User.findOne({
        phone: trimmedPhone,
        _id: { $ne: new mongoose.Types.ObjectId(staffId) },
      });

      if (existingPhone) {
        res.status(409).json({
          success: false,
          message: "This phone number is already registered.",
        });
        return;
      }

      staff.fullName = trimmedName;
      staff.phone = trimmedPhone;

      await staff.save();

      const updatedStaff = await User.findById(staffId).select(
        "fullName email phone role userStatus isIdentityVerified lastLoginAt createdAt updatedAt"
      );

      res.status(200).json({
        success: true,
        message: "Profile updated successfully.",
        data: updatedStaff,
      });
    } catch (error) {
      console.error("Staff profile update error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to update staff profile.",
      });
    }
  }
);

export default router;
