
import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User";
import {
  authenticateToken,
  type AuthenticatedRequest,
} from "../middleware/authMiddleware";
import { createNotification } from "../services/notificationService";

const router = Router();

// ---------------- CUSTOMER REGISTRATION ----------------

router.post("/register", async (req: Request, res: Response): Promise<void> => {
  try {
    const { fullName, email, phone, password } = req.body;

    if (
      typeof fullName !== "string" ||
      typeof email !== "string" ||
      typeof phone !== "string" ||
      typeof password !== "string"
    ) {
      res.status(400).json({
        success: false,
        message: "All fields are required.",
      });
      return;
    }

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2 || cleanName.length > 100) {
      res.status(400).json({
        success: false,
        message: "Name must be between 2 and 100 characters.",
      });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
      return;
    }

    if (!/^\+?[0-9]{10,15}$/.test(cleanPhone)) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid phone number.",
      });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters.",
      });
      return;
    }

    const existingUser = await User.findOne({
      $or: [{ email: cleanEmail }, { phone: cleanPhone }],
    });

    if (existingUser) {
      res.status(409).json({
        success: false,
        message: "Email or phone number is already registered.",
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const newUser = await User.create({
      fullName: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      passwordHash,
      role: "customer",
      userStatus: "pending",
    });

    res.status(201).json({
      success: true,
      message:
        "Registration successful. Please wait for admin approval before logging in.",
      user: {
        id: newUser._id,
        fullName: newUser.fullName,
        email: newUser.email,
        phone: newUser.phone,
        role: newUser.role,
      },
    });
  } catch (error) {
    console.error("Customer registration error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create customer account.",
    });
  }
});

// ---------------- CUSTOMER AND ADMIN LOGIN ----------------

router.post("/login", async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
      return;
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("+passwordHash");

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
      return;
    }

    if (user.userStatus === "pending") {
      res.status(403).json({
        success: false,
        message: "Your account is awaiting admin approval.",
      });
      return;
    }

    if (user.userStatus === "blocked") {
      res.status(403).json({
        success: false,
        message: "Your account has been blocked.",
      });
      return;
    }

    if (user.userStatus === "inactive") {
      res.status(403).json({
        success: false,
        message: "Your account is inactive.",
      });
      return;
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      user.passwordHash
    );

    if (!isPasswordValid) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
      return;
    }

    const secret = process.env.JWT_SECRET;

    if (!secret) {
      res.status(500).json({
        success: false,
        message: "Authentication configuration error.",
      });
      return;
    }

    const token = jwt.sign(
      {
        userId: user._id.toString(),
        role: user.role,
      },
      secret,
      { expiresIn: "1d" }
    );

    user.lastLoginAt = new Date();
    await user.save();

    // Security notification for successful login
    try {
      await createNotification({
        recipient: user._id,
        title: "New Login Detected",
        message: `A successful login to your banking account was detected on ${new Date().toLocaleString("en-BD", {
          timeZone: "Asia/Dhaka",
        })}. If this was not you, please change your password immediately.`,
        category: "security",
      });
    } catch (notificationError) {
      console.error("Login notification error:", notificationError);
    }

    res.status(200).json({
      success: true,
      message: "Login successful.",
      token,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
      success: false,
      message: "Something went wrong during login.",
    });
  }
});

// ---------------- CHANGE PASSWORD ----------------

router.post(
  "/change-password",
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const customerId = req.authUser?.userId;

      if (!customerId) {
        res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
        return;
      }

      const { currentPassword, newPassword, confirmPassword } = req.body;

      if (
        typeof currentPassword !== "string" ||
        typeof newPassword !== "string" ||
        typeof confirmPassword !== "string"
      ) {
        res.status(400).json({
          success: false,
          message: "All password fields are required.",
        });
        return;
      }

      if (newPassword.length < 8) {
        res.status(400).json({
          success: false,
          message: "New password must be at least 8 characters.",
        });
        return;
      }

      if (newPassword.length > 128) {
        res.status(400).json({
          success: false,
          message: "New password is too long.",
        });
        return;
      }

      if (newPassword !== confirmPassword) {
        res.status(400).json({
          success: false,
          message: "New password and confirm password do not match.",
        });
        return;
      }

      const user = await User.findById(customerId).select("+passwordHash");

      if (!user) {
        res.status(404).json({
          success: false,
          message: "User account not found.",
        });
        return;
      }

      const isCurrentPasswordValid = await bcrypt.compare(
        currentPassword,
        user.passwordHash
      );

      if (!isCurrentPasswordValid) {
        res.status(400).json({
          success: false,
          message: "Current password is incorrect.",
        });
        return;
      }

      const isSamePassword = await bcrypt.compare(
        newPassword,
        user.passwordHash
      );

      if (isSamePassword) {
        res.status(400).json({
          success: false,
          message: "New password must be different from current password.",
        });
        return;
      }

      user.passwordHash = await bcrypt.hash(newPassword, 12);
      await user.save();

      // Security notification after successful password change
      try {
        await createNotification({
          recipient: user._id,
          title: "Password Changed Successfully",
          message:
            "Your banking account password was successfully changed. If you did not make this change, contact bank support immediately.",
          category: "security",
        });
      } catch (notificationError) {
        console.error("Password change notification error:", notificationError);
      }

      res.status(200).json({
        success: true,
        message: "Password changed successfully.",
      });
    } catch (error) {
      console.error("Change Password Error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to change password.",
      });
    }
  }
);

export default router;
