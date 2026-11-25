
import {
  Schema,
  model,
  models,
  type InferSchemaType,
} from "mongoose";

const notificationSchema = new Schema(
  {
    recipient: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },

    category: {
      type: String,
      enum: [
        "transaction",
        "deposit",
        "withdrawal",
        "loan",
        "security",
        "system",
      ],
      required: true,
    },

    relatedTransaction: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
      default: null,
    },

    relatedLoan: {
      type: Schema.Types.ObjectId,
      ref: "Loan",
      default: null,
    },

    isRead: {
      type: Boolean,
      default: false,
    },

    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({
  recipient: 1,
  createdAt: -1,
});

export type NotificationDocument =
  InferSchemaType<typeof notificationSchema>;

const Notification =
  models.Notification ||
  model("Notification", notificationSchema);

export default Notification;
