
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const staffVerificationSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["not_submitted", "pending", "verified", "rejected"],
      default: "not_submitted",
    },

    employeeId: {
      type: String,
      trim: true,
      maxlength: 50,
      default: "",
    },

    nidNumber: {
      type: String,
      trim: true,
      default: "",
      select: false,
    },

    dateOfBirth: {
      type: Date,
      default: null,
    },

    address: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },

    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    submittedAt: {
      type: Date,
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { _id: false }
);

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

    staffVerification: {
      type: staffVerificationSchema,
      default: () => ({}),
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

const User = models.User || model("User", userSchema);

export default User;
