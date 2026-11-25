
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const userSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    role: {
      type: String,
      enum: ["admin", "bank_staff", "customer"],
      default: "customer",
      required: true,
    },

    userStatus: {
      type: String,
      enum: ["pending", "active", "inactive", "blocked"],
      default: "pending",
    },

    isIdentityVerified: {
      type: Boolean,
      default: false,
    },

    transactionPinHash: {
      type: String,
      select: false,
      default: undefined,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export type UserDocument = InferSchemaType<typeof userSchema>;

const User =
  models.User || model("User", userSchema);

export default User;
