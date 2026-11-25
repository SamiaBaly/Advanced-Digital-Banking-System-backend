
import { Request, Response, NextFunction } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import User from "../models/User";

export interface AuthenticatedRequest extends Request {
  authUser?: {
    userId: string;
    role: string;
  };
}

// Verify JWT and check the user in MongoDB
export const authenticateToken = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({
        success: false,
        message: "Authentication token is required.",
      });
      return;
    }

    const token = authHeader.split(" ")[1];
    const secret = process.env.JWT_SECRET;

    if (!secret) {
      res.status(500).json({
        success: false,
        message: "Authentication configuration error.",
      });
      return;
    }

    const decoded = jwt.verify(token, secret) as JwtPayload;

    if (typeof decoded.userId !== "string") {
      res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
      return;
    }

    const user = await User.findById(decoded.userId).select(
      "_id role userStatus"
    );

    if (!user || user.userStatus !== "active") {
      res.status(401).json({
        success: false,
        message: "User account is unavailable.",
      });
      return;
    }

    req.authUser = {
      userId: user._id.toString(),
      role: user.role,
    };

    next();
  } catch {
    res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }
};

// Admin Access Only
export const requireAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (req.authUser?.role !== "admin") {
    res.status(403).json({
      success: false,
      message: "Admin access required.",
    });
    return;
  }

  next();
};
// Bank Staff Access Only
export const requireStaff = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (req.authUser?.role !== "bank_staff") {
    res.status(403).json({
      success: false,
      message: "Bank staff access required.",
    });
    return;
  }

  next();
};
