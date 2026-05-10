const User = require("../models/User");
const Otp = require("../models/Otp");
const fs = require("fs");
const path = require("path");
const asyncHandler = require("../utils/asyncHandler");
const generateToken = require("../utils/generateToken");

/**
 * Normalize phone:
 * - Remove spaces, dashes
 * - Remove +91 if present
 * - Keep only last 10 digits
 */
const normalizePhone = (phone) => {
  if (!phone) return "";
  let cleaned = phone.toString().replace(/\D/g, "");
  if (cleaned.startsWith("91") && cleaned.length > 10) {
    cleaned = cleaned.slice(-10);
  }
  return cleaned.slice(-10);
};

/**
 * Dynamically generate image URL based on request host
 */
const getImageUrl = (req, filePath) => {
  if (!filePath) return "";
  // If it's already a full URL (legacy), return it or extract filename
  if (filePath.startsWith("http")) {
    const parts = filePath.split("/");
    const filename = parts[parts.length - 1];
    return `${req.protocol}://${req.get("host")}/uploads/profile/${filename}`;
  }
  // If it's a relative path (e.g., uploads/profile/image.jpg)
  const filename = path.basename(filePath);
  return `${req.protocol}://${req.get("host")}/uploads/profile/${filename}`;
};

/**
 * Format user response consistently
 */
const formatUserResponse = (req, user) => {
  const userData = user.toObject ? user.toObject() : { ...user };
  
  // Ensure profilePic is dynamically generated
  const profilePic = getImageUrl(req, userData.profilePhoto);

  return {
    _id: userData._id,
    firstName: userData.firstName || "",
    phone: userData.phone,
    profilePic: profilePic,
    isOnline: userData.isOnline || false,
    lastSeen: userData.lastSeen || new Date(),
    about: userData.about || "Hey there! I am using ChatApp.",
    createdAt: userData.createdAt,
  };
};

// ================== SEND OTP ==================
const sendOtp = asyncHandler(async (req, res) => {
  const { phone } = req.body;

  if (!phone) {
    return res.status(400).json({
      success: false,
      message: "Phone number is required",
    });
  }

  const normalizedPhone = normalizePhone(phone);

  if (normalizedPhone.length !== 10) {
    return res.status(400).json({
      success: false,
      message: "Invalid phone number. Must be 10 digits.",
    });
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const otpExpiry = new Date(Date.now() + 5 * 60 * 1000);

  // Use Otp collection instead of upserting into User
  await Otp.findOneAndUpdate(
    { phone: normalizedPhone },
    {
      phone: normalizedPhone,
      otp,
      expiresAt: otpExpiry,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  // 🔥 Improved logging
  console.log("=================================");
  console.log(`📱 PHONE : ${normalizedPhone}`);
  console.log(`🔐 OTP   : ${otp}`);
  console.log(`⏳ EXP   : ${otpExpiry}`);
  console.log("=================================");

  res.status(200).json({
    success: true,
    message: "OTP sent",
    otp, // REMOVE OTP FROM RESPONSE IN PRODUCTION
  });
});

// ================== VERIFY OTP ==================
const verifyOtp = asyncHandler(async (req, res) => {
  const { phone, otp, firstName } = req.body;

  if (!phone || !otp) {
    return res.status(400).json({
      success: false,
      message: "Phone and OTP are required",
    });
  }

  const normalizedPhone = normalizePhone(phone);
  
  // Find OTP record
  const otpRecord = await Otp.findOne({ phone: normalizedPhone, otp });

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

  // OTP is valid, delete it
  await Otp.deleteOne({ _id: otpRecord._id });

  // A) Check if user already exists
  let user = await User.findOne({ phone: normalizedPhone });

  if (user) {
    // B) Return existing user, do NOT create duplicate
    if (!user.isVerified) {
      user.isVerified = true;
      await user.save();
    }
  } else {
    // C) Only create new user if phone number does not exist
    user = await User.create({
      phone: normalizedPhone,
      firstName: firstName || "",
      isVerified: true,
    });
  }

  res.status(200).json({
    success: true,
    token: generateToken(user._id),
    user: formatUserResponse(req, user),
  });
});

// ================== LOGIN ==================
const loginUser = asyncHandler(async (req, res) => {
  const { phone } = req.body;

  if (!phone) {
    return res.status(400).json({
      success: false,
      message: "Phone required",
    });
  }

  const normalizedPhone = normalizePhone(phone);
  const user = await User.findOne({ phone: normalizedPhone });

  if (!user) {
    return res.status(404).json({
      success: false,
      message: "User not found",
    });
  }

  res.status(200).json({
    success: true,
    user: formatUserResponse(req, user),
  });
});

// ================== REGISTER (LEGACY) ==================
const registerUser = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    message: "Use send-otp route for registration/login",
  });
});

// ================== GET USERS ==================
const getAllUsers = asyncHandler(async (req, res) => {
  const users = await User.find()
    .select("-otp -otpExpiry -otpAttempts")
    .sort({ firstName: 1 });

  res.status(200).json(users.map(u => formatUserResponse(req, u)));
});

// ================== GET ME ==================
const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("-otp -otpExpiry");

  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  res.status(200).json({
    success: true,
    user: formatUserResponse(req, user),
  });
});

// ================== LOGOUT ==================
const logoutUser = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
});

// ================== DELETE ACCOUNT ==================
const deleteAccount = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  // 1. Delete all messages sent or received by the user
  const Message = require("../models/Message");
  await Message.deleteMany({
    $or: [{ sender: userId }, { receiver: userId }],
  });

  // 2. Disconnect socket safely (leave room instead of full disconnect)
  const io = req.app.get("io");
  if (io) {
    io.to(userId.toString()).emit("account_deleted");
    const sockets = await io.in(userId.toString()).fetchSockets();
    sockets.forEach((socket) => {
      socket.leave(userId.toString());
      socket.userId = null; // Clear session to prevent crashes
    });
  }

  // 3. Delete the user
  await User.findByIdAndDelete(userId);


  res.status(200).json({
    success: true,
    message: "Account and associated data deleted permanently",
  });
});

// ================== GET ACCOUNT DETAILS ==================
const getAccountDetails = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: "User not found",
    });
  }

  res.status(200).json({
    success: true,
    user: formatUserResponse(req, user),
  });
});

// ================== GET USER PRESENCE ==================
const getUserPresence = asyncHandler(async (req, res) => {
  const { userId } = req.params;

  const user = await User.findById(userId).select("isOnline lastSeen profilePhoto firstName phone");

  if (!user) {
    return res.status(404).json({
      success: false,
      message: "User not found",
    });
  }

  res.status(200).json({
    success: true,
    presence: formatUserResponse(req, user),
  });
});


// ================== SAVE FCM TOKEN ==================
const saveToken = asyncHandler(async (req, res) => {
  const { fcmToken } = req.body;

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { fcmToken },
    { new: true }
  );

  res.status(200).json({
    success: true,
    message: "Token saved",
    fcmToken: user.fcmToken,
  });
});

// ================== MATCH CONTACTS ==================
const matchContacts = asyncHandler(async (req, res) => {
  const { phoneNumbers } = req.body;

  // 1. Validate input
  if (!phoneNumbers || !Array.isArray(phoneNumbers) || phoneNumbers.length === 0) {
    return res.status(400).json({
      success: false,
      message: "phoneNumbers must be a non-empty array",
    });
  }

  // 2. Normalize numbers
  const normalizedNumbers = phoneNumbers.map((num) => normalizePhone(num)).filter((num) => num.length === 10);

  // 3. Query MongoDB: Find users where phone is in normalizedNumbers
  const users = await User.find({
    phone: { $in: normalizedNumbers },
  }).select("_id firstName phone profilePhoto isOnline lastSeen");

  // 4. Remove duplicates based on phone number (keep last occurrence)
  const userMap = new Map();
  users.forEach((user) => {
    userMap.set(user.phone, user);
  });

  const uniqueUsers = Array.from(userMap.values());

  // 5. Return results
  res.status(200).json({
    success: true,
    users: uniqueUsers.map((u) => formatUserResponse(req, u)),
  });
});

// ================== UPDATE PROFILE PHOTO ==================
const updateProfilePhoto = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: "Please upload a photo",
    });
  }

  const user = await User.findById(req.user._id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: "User not found",
    });
  }

  // Delete old photo if it exists
  if (user.profilePhoto && fs.existsSync(user.profilePhoto)) {
    try {
      fs.unlinkSync(user.profilePhoto);
    } catch (err) {
      console.error("Error deleting old profile photo:", err);
    }
  }

  // Construct the dynamic URL
  const profileUrl = getImageUrl(req, req.file.path);

  // Update user with new photo info
  user.profilePhoto = req.file.path;
  user.profilePic = profileUrl; // Keep for legacy if needed, but formatUserResponse uses profilePhoto
  await user.save();

  // Broadcast update to all users via socket
  const io = req.app.get("io");
  if (io) {
    // 1. Emit profile_updated as requested
    io.emit("profile_updated", {
      userId: user._id,
      profilePic: profileUrl,
    });

    // 2. Also emit user_status for presence sync
    io.emit("user_status", {
      userId: user._id,
      isOnline: user.isOnline,
      lastSeen: user.lastSeen,
      profilePic: profileUrl,
    });
  }

  res.status(200).json({
    success: true,
    message: "Profile photo updated",
    user: formatUserResponse(req, user),
  });
});

// ================== REMOVE PROFILE PHOTO ==================
const removeProfilePhoto = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: "User not found",
    });
  }

  // Delete photo file if it exists
  if (user.profilePhoto && fs.existsSync(user.profilePhoto)) {
    try {
      fs.unlinkSync(user.profilePhoto);
    } catch (err) {
      console.error("Error deleting profile photo file:", err);
    }
  }

  user.profilePhoto = "";
  user.profilePic = "";
  await user.save();

  // Broadcast update to all users via socket
  const io = req.app.get("io");
  if (io) {
    io.emit("profile_updated", {
      userId: user._id,
      profilePic: "",
    });

    io.emit("user_status", {
      userId: user._id,
      isOnline: user.isOnline,
      lastSeen: user.lastSeen,
      profilePic: "",
    });
  }

  res.status(200).json({
    success: true,
    message: "Profile photo removed",
    user: formatUserResponse(req, user),
  });
});

// ================== SEARCH USERS ==================
const searchUsers = asyncHandler(async (req, res) => {
  const { query } = req.query;

  if (!query) {
    return res.status(400).json({
      success: false,
      message: "Search query is required",
    });
  }

  const users = await User.find({
    $or: [
      { firstName: { $regex: query, $options: "i" } },
      { phone: { $regex: query, $options: "i" } },
    ],
    _id: { $ne: req.user._id },
  }).select("_id firstName phone profilePhoto about isOnline lastSeen");

  res.status(200).json({
    success: true,
    users: users.map((u) => formatUserResponse(req, u)),
  });
});

// ================== UPDATE BIO/ABOUT ==================
const updateBio = asyncHandler(async (req, res) => {
  const { about } = req.body;

  if (!about) {
    return res.status(400).json({
      success: false,
      message: "About/Bio content is required",
    });
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { about },
    { new: true }
  );

  res.status(200).json({
    success: true,
    message: "Bio updated",
    user: formatUserResponse(req, user),
  });
});

module.exports = {
  sendOtp,
  verifyOtp,
  loginUser,
  registerUser,
  getAllUsers,
  getMe,
  saveToken,
  matchContacts,
  logoutUser,
  deleteAccount,
  getAccountDetails,
  getUserPresence,
  updateProfilePhoto,
  removeProfilePhoto,
  searchUsers,
  updateBio,
};