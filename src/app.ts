
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";

import connectDB from "./config/db";

import contactRoutes from "./routes/contactRoutes";
import authRoutes from "./routes/authRoutes";
import notificationRoutes from "./routes/notificationRoutes";

import adminContactRoutes from "./routes/adminContactRoutes";
import adminDashboardRoutes from "./routes/adminDashboardRoutes";
import adminCustomerRoutes from "./routes/adminCustomerRoutes";
import adminAccountRoutes from "./routes/adminAccountRoutes";
import adminTransactionRoutes from "./routes/adminTransactionRoutes";
import adminLoanRoutes from "./routes/adminLoanRoutes";
import adminCardRoutes from "./routes/adminCardRoutes";
import adminStaffRoutes from "./routes/adminStaffRoutes";
import adminReportRoutes from "./routes/adminReportRoutes";
import adminSettingsRoutes from "./routes/adminSettingsRoutes";

import customerAccountRoutes from "./routes/customerAccountRoutes";
import customerTransferRoutes from "./routes/customerTransferRoutes";
import customerTransactionRoutes from "./routes/customerTransactionRoutes";
import customerDepositWithdrawRoutes from "./routes/customerDepositWithdrawRoutes";
import customerLoanRoutes from "./routes/customerLoanRoutes";
import customerCardRoutes from "./routes/customerCardRoutes";

import staffDashboardRoutes from "./routes/staffDashboardRoutes";
import staffTransactionRoutes from "./routes/staffTransactionRoutes";
import staffLoanRoutes from "./routes/staffLoanRoutes";
import staffNotificationRoutes from "./routes/staffNotificationRoutes";
import staffProfileRoutes from "./routes/staffProfileRoutes";

import staffVerificationRoutes from "./routes/staffVerificationRoutes";
import adminStaffVerificationRoutes from "./routes/adminStaffVerificationRoutes";


const app = express();

const clientUrl =
  process.env.CLIENT_URL || "http://localhost:3000";

// Trust Vercel proxy
app.set("trust proxy", 1);

// Security headers
app.use(helmet());

// CORS configuration
app.use(
  cors({
    origin: clientUrl,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
    ],
  })
);

// Request body parsing
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true }));

// Cookie parsing
app.use(cookieParser());

// API rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

app.use("/api", limiter);

// API health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Digital Banking API is running!",
  });
});

// Ensure MongoDB connection before API requests
app.use("/api", async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error("Database connection error:", error);

    res.status(503).json({
      success: false,
      message: "Database connection unavailable. Please try again.",
    });
  }
});

// Contact API
app.use("/api/contact", contactRoutes);

// Authentication API
app.use("/api/auth", authRoutes);

// Notification API
app.use("/api/notifications", notificationRoutes);

// Admin APIs
app.use("/api/admin/contact", adminContactRoutes);
app.use("/api/admin/dashboard", adminDashboardRoutes);
app.use("/api/admin/customers", adminCustomerRoutes);
app.use("/api/admin/accounts", adminAccountRoutes);
app.use("/api/admin/transactions", adminTransactionRoutes);
app.use("/api/admin/loans", adminLoanRoutes);
app.use("/api/admin/cards", adminCardRoutes);
app.use("/api/admin/staff", adminStaffRoutes);
app.use("/api/admin/reports", adminReportRoutes);
app.use("/api/admin/settings", adminSettingsRoutes);
app.use("/api/admin/staff-verification", adminStaffVerificationRoutes);

// Customer APIs
app.use("/api/customer/accounts", customerAccountRoutes);
app.use("/api/customer/transfer", customerTransferRoutes);
app.use("/api/customer/transactions", customerTransactionRoutes);
app.use("/api/customer/deposit-withdraw", customerDepositWithdrawRoutes);
app.use("/api/customer/loans", customerLoanRoutes);
app.use("/api/customer/cards", customerCardRoutes);

// Staff APIs
app.use("/api/staff/dashboard", staffDashboardRoutes);
app.use("/api/staff/transactions", staffTransactionRoutes);
app.use("/api/staff/loans", staffLoanRoutes);
app.use("/api/staff/notifications", staffNotificationRoutes);
app.use("/api/staff/profile", staffProfileRoutes);
app.use("/api/staff/verification", staffVerificationRoutes);

export default app;
