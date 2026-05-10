const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      default: "",
    },
    phone: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    otp: {
      type: String,
    },
    otpExpiry: {
      type: Date,
    },
    otpAttempts: {
      type: Number,
      default: 0,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    profilePhoto: {
      type: String,
      default: "",
    },
    profilePic: {
      type: String,
      default: "",
    },
    fcmToken: {
      type: String,
      default: "",
    },
    isOnline: {
      type: Boolean,
      default: false,
    },
    lastSeen: {
      type: Date,
      default: Date.now,
    },
    about: {
      type: String,
      default: "Hey there! I am using ChatApp.",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", UserSchema);

