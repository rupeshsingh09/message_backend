const express = require("express");
const {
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
} = require("../controllers/userController");

const upload = require("../middleware/uploadMiddleware");


const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

// ✅ Public routes
router.post("/send-otp", sendOtp);
router.post("/verify-otp", verifyOtp);
router.post("/login", loginUser);
router.post("/register", registerUser); // Optional as per requirements
router.get("/", getAllUsers);
router.post("/match-contacts", matchContacts);

// 🔒 Protected routes
router.get("/me", protect, getMe);
router.post("/save-token", protect, saveToken);
router.post("/logout", protect, logoutUser);
router.delete("/delete-account", protect, deleteAccount);
router.get("/details", protect, getAccountDetails);
router.get("/presence/:userId", protect, getUserPresence);

// 📸 Profile Photo routes
router.put("/profile-photo", protect, upload.single("profilePhoto"), updateProfilePhoto);
router.delete("/profile-photo", protect, removeProfilePhoto);

// 🔍 Search & Bio routes
router.get("/search", protect, searchUsers);
router.put("/bio", protect, updateBio);

module.exports = router;