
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

// GET: All pending staff verification requests
router.get("/", async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const requests = await User.find({
      role: "bank_staff",
      "staffVerification.status": "pending",
    })
      .select(
        [
          "fullName",
          "email",
          "phone",
          "isIdentityVerified",
          "staffVerification.status",
          "staffVerification.employeeId",
          "staffVerification.dateOfBirth",
          "staffVerification.address",
          "staffVerification.rejectionReason",
          "staffVerification.submittedAt",
          "staffVerification.reviewedAt",
          "staffVerification.reviewedBy",
        ].join(" ")
      )
      .select("+staffVerification.nidNumber")
      .sort({ "staffVerification.submittedAt": -1 })
      .lean();

    const formattedRequests = requests.map((staff) => ({
      _id: staff._id.toString(),
      fullName: staff.fullName,
      email: staff.email,
      phone: staff.phone,
      isIdentityVerified: staff.isIdentityVerified,
      staffVerification: {
        status: staff.staffVerification?.status ?? "pending",
        employeeId: staff.staffVerification?.employeeId ?? "",
        nidNumber: staff.staffVerification?.nidNumber ?? "",
        dateOfBirth: staff.staffVerification?.dateOfBirth ?? null,
        address: staff.staffVerification?.address ?? "",
        rejectionReason:
          staff.staffVerification?.rejectionReason ?? "",
        submittedAt: staff.staffVerification?.submittedAt ?? null,
        reviewedAt: staff.staffVerification?.reviewedAt ?? null,
        reviewedBy:
          staff.staffVerification?.reviewedBy?.toString() ?? null,
      },
    }));

    return res.status(200).json({
      success: true,
      data: formattedRequests,
    });
  } catch (error) {
    console.error("Admin verification requests error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch verification requests.",
    });
  }
});

// PATCH: Approve or reject staff verification
router.patch(
  "/:id/review",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const idParam = req.params.id;
      const staffId = Array.isArray(idParam) ? idParam[0] : idParam;

      if (!mongoose.Types.ObjectId.isValid(staffId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid staff ID.",
        });
      }

      const { decision, rejectionReason } = req.body;

      if (!["approved", "rejected"].includes(decision)) {
        return res.status(400).json({
          success: false,
          message: "Invalid review decision.",
        });
      }

      let reason = "";

      if (decision === "rejected") {
        reason =
          typeof rejectionReason === "string"
            ? rejectionReason.trim()
            : "";

        if (!reason || reason.length > 500) {
          return res.status(400).json({
            success: false,
            message:
              "A rejection reason is required (maximum 500 characters).",
          });
        }
      }

      const staff = await User.findOne({
        _id: staffId,
        role: "bank_staff",
        "staffVerification.status": "pending",
      });

      if (!staff || !staff.staffVerification) {
        return res.status(404).json({
          success: false,
          message: "Pending verification request not found.",
        });
      }

      const reviewedAt = new Date();

      staff.isIdentityVerified = decision === "approved";

      staff.staffVerification.status =
        decision === "approved" ? "verified" : "rejected";

      staff.staffVerification.rejectionReason = reason;
      staff.staffVerification.reviewedAt = reviewedAt;
      staff.staffVerification.reviewedBy =
        new mongoose.Types.ObjectId(req.authUser!.userId);

      await staff.save();

      return res.status(200).json({
        success: true,
        message:
          decision === "approved"
            ? "Staff identity verified successfully."
            : "Staff verification request rejected.",
        data: {
          _id: staff._id.toString(),
          fullName: staff.fullName,
          isIdentityVerified: staff.isIdentityVerified,
          verificationStatus: staff.staffVerification.status,
          rejectionReason: staff.staffVerification.rejectionReason,
          reviewedAt,
        },
      });
    } catch (error) {
      console.error("Admin verification review error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to review verification request.",
      });
    }
  }
);

export default router;
