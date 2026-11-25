
import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "../models/User";

const createAdmin = async (): Promise<void> => {
  try {
    const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, MONGODB_URI, JWT_SECRET } =
      process.env;

    if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
      throw new Error("ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD are required in .env");
    }

    if (!MONGODB_URI || !JWT_SECRET) {
      throw new Error("MONGODB_URI and JWT_SECRET must be configured in .env");
    }

    if (ADMIN_PASSWORD.length < 6) {
      throw new Error("Admin password must be at least 12 characters.");
    }

    await mongoose.connect(MONGODB_URI, {
      dbName: "Advanced-Digital-Banking-System",
    });

    const existingAdmin = await User.findOne({
      email: ADMIN_EMAIL.trim().toLowerCase(),
    });

    if (existingAdmin) {
      throw new Error("An account with this email already exists. No changes made.");
    }

    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);

    await User.create({
      fullName: ADMIN_NAME.trim(),
      email: ADMIN_EMAIL.trim().toLowerCase(),
      phone: `admin-${Date.now()}`,
      passwordHash,
      role: "admin",
      userStatus: "active",
    });

    console.log("Initial Admin account created successfully.");
  } catch (error) {
    console.error("Admin creation failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

void createAdmin();
