
import { Router, type Request, type Response } from "express";
import ContactMessage from "../models/ContactMessage";

const router = Router();

const validSubjects = [
  "general",
  "account",
  "transaction",
  "security",
  "other",
] as const;

// Submit Contact Enquiry
router.post("/", async (req: Request, res: Response) => {
  try {
    const { name, email, subject, message } = req.body ?? {};

    // Required field validation
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof subject !== "string" ||
      typeof message !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "All fields are required.",
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();

    // Name validation
    if (cleanName.length < 2 || cleanName.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Name must be between 2 and 100 characters.",
      });
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (
      cleanEmail.length > 254 ||
      !emailRegex.test(cleanEmail)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    // Subject validation
    if (
      !validSubjects.includes(
        cleanSubject as (typeof validSubjects)[number]
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid enquiry subject.",
      });
    }

    // Message validation
    if (
      cleanMessage.length < 10 ||
      cleanMessage.length > 2000
    ) {
      return res.status(400).json({
        success: false,
        message: "Message must be between 10 and 2000 characters.",
      });
    }

    // Save enquiry to MongoDB
    const enquiry = await ContactMessage.create({
      name: cleanName,
      email: cleanEmail,
      subject: cleanSubject,
      message: cleanMessage,
    });

    return res.status(201).json({
      success: true,
      message: "Your enquiry has been submitted successfully.",
      enquiryId: enquiry._id,
    });

  } catch (error) {
    console.error("Contact Enquiry Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to submit your enquiry. Please try again.",
    });
  }
});

export default router;
