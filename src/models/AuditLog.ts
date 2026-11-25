
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const auditLogSchema = new Schema(
  {
    actor: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },

    targetType: {
      type: String,
      enum: [
        "user",
        "account",
        "transaction",
        "banking_request",
        "loan",
        "bank_settings",
      ],
      required: true,
    },

    targetId: {
      type: Schema.Types.ObjectId,
      default: null,
    },

    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },

    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
    },

    ipAddress: {
      type: String,
      default: null,
    },

    userAgent: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

auditLogSchema.index({
  actor: 1,
  createdAt: -1,
});

auditLogSchema.index({
  targetType: 1,
  targetId: 1,
  createdAt: -1,
});

export type AuditLogDocument =
  InferSchemaType<typeof auditLogSchema>;

const AuditLog =
  models.AuditLog ||
  model("AuditLog", auditLogSchema);

export default AuditLog;
