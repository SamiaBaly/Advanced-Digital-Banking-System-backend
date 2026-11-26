
import { Router, Response } from "express";
import User from "../models/User";
import {
  authenticateToken,
  AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticateToken);

// GET: Own verification information
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staff = await User.findOne({
      _id: req.authUser?.userId,
      role: "bank_staff",
    }).select("+staffVerification.nidNumber");

    if (!staff) {
      res.status(404).json({
        success: false,
        message: "Staff account not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        isIdentityVerified: staff.isIdentityVerified,
        verification: staff.staffVerification,
      },
    });
  } catch (error) {
    console.error("Staff verification fetch error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch verification information.",
    });
  }
});

// POST: Submit or resubmit verification request
router.post("/", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      employeeId,
      nidNumber,
      dateOfBirth,
      address,
    } = req.body;

    if (!employeeId || !nidNumber || !dateOfBirth || !address) {
      res.status(400).json({
        success: false,
        message: "All verification fields are required.",
      });
      return;
    }

    const cleanEmployeeId = String(employeeId).trim();
    const cleanNid = String(nidNumber).replace(/\s/g, "");
    const cleanAddress = String(address).trim();
    const birthDate = new Date(dateOfBirth);

    if (cleanEmployeeId.length < 2 || cleanEmployeeId.length > 50) {
      res.status(400).json({
        success: false,
        message: "Employee ID must be between 2 and 50 characters.",
      });
      return;
    }

    if (!/^\d{10}$|^\d{13}$|^\d{17}$/.test(cleanNid)) {
      res.status(400).json({
        success: false,
        message: "NID number must contain 10, 13 or 17 digits.",
      });
      return;
    }

    if (Number.isNaN(birthDate.getTime()) || birthDate >= new Date()) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid date of birth.",
      });
      return;
    }

    if (cleanAddress.length < 5 || cleanAddress.length > 300) {
      res.status(400).json({
        success: false,
        message: "Address must be between 5 and 300 characters.",
      });
      return;
    }

    const staff = await User.findOne({
      _id: req.authUser?.userId,
      role: "bank_staff",
    }).select("+staffVerification.nidNumber");

    if (!staff) {
      res.status(404).json({
        success: false,
        message: "Staff account not found.",
      });
      return;
    }

    const currentStatus = staff.staffVerification?.status;

    if (currentStatus === "pending" || currentStatus === "verified") {
      res.status(400).json({
        success: false,
        message:
          currentStatus === "pending"
            ? "Your verification request is already pending."
            : "Your identity is already verified.",
      });
      return;
    }

    staff.staffVerification = {
      status: "pending",
      employeeId: cleanEmployeeId,
      nidNumber: cleanNid,
      dateOfBirth: birthDate,
      address: cleanAddress,
      rejectionReason: "",
      submittedAt: new Date(),
      reviewedAt: null,
      reviewedBy: null,
    } as typeof staff.staffVerification;

    await staff.save();

    res.status(200).json({
      success: true,
      message: "Verification request submitted successfully.",
      data: {
        status: staff.staffVerification.status,
        submittedAt: staff.staffVerification.submittedAt,
      },
    });
  } catch (error) {
    console.error("Staff verification submission error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to submit verification request.",
    });
  }
});

export default router;
