const Otp = require("../models/Otp");
const User = require("../models/User");
const asyncHandler = require("../utils/asyncHandler");
const generateToken = require("../utils/generateToken");

// @desc    Generate and send OTP
// @route   POST /api/auth/send-otp
// @access  Public
const sendOtp = asyncHandler(async (req, res) => {
  const { phone } = req.body;

  if (!phone || phone.length !== 10) {
    return res.status(400).json({
      success: false,
      message: "Please provide a valid 10-digit phone number",
    });
  }

  // Generate 6-digit OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();

  // Set expiry (5 minutes from now)
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  // Store OTP in database (upsert for same phone)
  await Otp.findOneAndUpdate(
    { phone },
    { otp, expiresAt },
    { upsert: true, new: true }
  );

  // In a real app, you would send this via SMS (Twilio, Firebase, etc.)
  // For development, we return it in the response or log it
  console.log(`OTP for ${phone}: ${otp}`);

  res.status(200).json({
    success: true,
    message: "OTP sent successfully (Check console for development)",
    otp: process.env.NODE_ENV === "development" ? otp : undefined, // Only return in dev
  });
});

// @desc    Verify OTP and Login/Register
// @route   POST /api/auth/verify-otp
// @access  Public
const verifyOtp = asyncHandler(async (req, res) => {
  const { phone, otp, firstName, lastName } = req.body;

  if (!phone || !otp) {
    return res.status(400).json({
      success: false,
      message: "Phone and OTP are required",
    });
  }

  // Find OTP in database
  const otpRecord = await Otp.findOne({ phone, otp });

  if (!otpRecord) {
    return res.status(400).json({
      success: false,
      message: "Invalid OTP",
    });
  }

  // Check if expired
  if (new Date() > otpRecord.expiresAt) {
    await Otp.deleteOne({ _id: otpRecord._id });
    return res.status(400).json({
      success: false,
      message: "OTP has expired",
    });
  }

  // OTP is valid, delete it now
  await Otp.deleteOne({ _id: otpRecord._id });

  // User Flow: Login or Register
  let user = await User.findOne({ phone });

  if (user) {
    // If existing user has empty firstName, update firstName safely when provided
    if (firstName && firstName.trim() !== "" && (!user.firstName || user.firstName.trim() === "")) {
      user.firstName = firstName.trim();
      await user.save();
    }

    // Login
    res.status(200).json({
      success: true,
      message: "Login successful",
      user: {
        ...user._doc,
        firstName: user.firstName,
        phone: user.phone,
        profilePic: user.profilePic || user.profilePhoto || "",
        about: user.about || "Hey there! I am using ChatApp.",
        lastSeen: user.lastSeen,
        isOnline: user.isOnline,
      },
      token: generateToken(user._id),
    });
  } else {
    // Register
    if (!firstName || firstName.trim() === "") {
      return res.status(400).json({
        success: false,
        message: "First name is required for new users",
      });
    }

    user = await User.create({
      firstName: firstName.trim(),
      lastName: lastName ? lastName.trim() : "",
      phone,
    });

    res.status(201).json({
      success: true,
      message: "Registration successful",
      user: {
        ...user._doc,
        firstName: user.firstName,
        phone: user.phone,
        profilePic: user.profilePic || user.profilePhoto || "",
        about: user.about || "Hey there! I am using ChatApp.",
        lastSeen: user.lastSeen,
        isOnline: user.isOnline,
      },
      token: generateToken(user._id),
    });
  }
});

// @desc    Logout user / clear session
// @route   POST /api/auth/logout
// @access  Public
const logout = asyncHandler(async (req, res) => {
  // If using cookies, clear them here
  // res.cookie('token', '', { httpOnly: true, expires: new Date(0) });

  res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
});

module.exports = {
  sendOtp,
  verifyOtp,
  logout,
};
