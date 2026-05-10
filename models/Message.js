const mongoose = require("mongoose");

const MessageSchema = new mongoose.Schema({
  messageId: {
    type: String,
    unique: true,
    sparse: true, // Allow messages without messageId (legacy)
    index: true,
  },
  sender: {
    type: String,
    required: true,
    index: true,
  },
  receiver: {
    type: String,
    required: true,
    index: true,
  },
  message: {
    type: String,
    required: false,
  },
  imageUrl: {
    type: String,
    required: false,
  },
  audioUrl: {
    type: String,
    required: false,
  },
  messageType: {
    type: String,
    enum: ["text", "image", "audio"],
    default: "text",
  },
  status: {
    type: String,
    enum: ["sent", "delivered", "seen"],
    default: "sent",
  },
  replyTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Message",
    default: null,
  },
  deletedBy: [{
    type: String, // User phone or ID
  }],
  isDeletedEveryone: {
    type: Boolean,
    default: false,
  },
  duration: {
    type: Number, // Duration in seconds
    required: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true,
  },
});

module.exports = mongoose.model("Message", MessageSchema);
