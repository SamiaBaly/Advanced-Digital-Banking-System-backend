
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const contactMessageSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },

    subject: {
      type: String,
      enum: [
        "general",
        "account",
        "transaction",
        "security",
        "other",
      ],
      required: true,
    },

    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 2000,
    },

    status: {
      type: String,
      enum: ["pending", "in_progress", "resolved"],
      default: "pending",
      index: true,
    },

    adminReply: {
      type: String,
      trim: true,
      default: null,
      maxlength: 2000,
    },

    repliedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

contactMessageSchema.index({
  status: 1,
  createdAt: -1,
});

contactMessageSchema.index({
  email: 1,
  createdAt: -1,
});

export type ContactMessageDocument =
  InferSchemaType<typeof contactMessageSchema>;

const ContactMessage =
  models.ContactMessage ||
  model("ContactMessage", contactMessageSchema);

export default ContactMessage;
