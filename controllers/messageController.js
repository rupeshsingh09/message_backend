const Message = require("../models/Message");
const asyncHandler = require("../utils/asyncHandler");
const path = require("path");

// Helper to generate dynamic file URL
const getFileUrl = (req, filePath) => {
  if (!filePath) return "";
  // Normalize path to use forward slashes for URLs
  const normalizedPath = filePath.replace(/\\/g, "/");
  // Ensure the path starts with /
  const absolutePath = normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`;
  return `${req.protocol}://${req.get("host")}${absolutePath}`;
};

// @desc    Send a message
// @route   POST /api/messages/send
// @access  Protected
const sendMessage = asyncHandler(async (req, res) => {
  const { messageId, sender, receiver, message, imageUrl, audioUrl, messageType, replyTo, duration } = req.body;

  // Check for duplicate messageId
  if (messageId) {
    const existingMessage = await Message.findOne({ messageId });
    if (existingMessage) {
      return res.status(200).json(existingMessage);
    }
  }

  const newMessage = await Message.create({
    messageId,
    sender,
    receiver,
    message,
    imageUrl,
    audioUrl,
    messageType: messageType || "text",
    replyTo: replyTo || null,
    status: "sent",
    duration: duration || null,
  });

  // Populate replyTo if exists
  if (replyTo) {
    await newMessage.populate("replyTo");
  }

  // Emit to receiver via socket
  const io = req.app.get("io");
  if (io) {
    io.to(receiver).emit("receive_message", newMessage);
    
    // Update unread count for receiver
    const unreadCount = await Message.countDocuments({ 
      receiver: receiver, 
      sender: sender, 
      status: { $ne: "seen" },
      deletedBy: { $ne: receiver }
    });
    io.to(receiver).emit("unread_update", { senderId: sender, count: unreadCount });
  }

  res.status(201).json(newMessage);
});

// @desc    Get messages between two users
// @route   GET /api/messages/:sender/:receiver
// @access  Protected
const getMessages = asyncHandler(async (req, res) => {
  const { sender, receiver } = req.params;
  const currentUserId = req.user._id.toString();

  // Find messages where user is sender/receiver and NOT in deletedBy
  const messages = await Message.find({
    $or: [
      { sender, receiver },
      { sender: receiver, receiver: sender },
    ],
    deletedBy: { $ne: currentUserId },
  })
    .sort({ createdAt: 1 })
    .populate("replyTo")
    .lean();

  // Mark all unread messages received by current user as 'seen'
  const unreadMessageIds = messages
    .filter(msg => msg.receiver === currentUserId && msg.status !== "seen")
    .map(msg => msg._id);

  if (unreadMessageIds.length > 0) {
    await Message.updateMany(
      { _id: { $in: unreadMessageIds } },
      { status: "seen" }
    );

    // Notify sender via socket
    const io = req.app.get("io");
    if (io) {
      io.to(receiver).emit("messages_seen", { 
        messageIds: unreadMessageIds, 
        receiverId: currentUserId 
      });
      // Update unread count for current user
      io.to(currentUserId).emit("unread_update", { senderId: receiver, count: 0 });
    }
  }

  // Map file URLs
  const formattedMessages = messages.map((msg) => ({
    ...msg,
    imageUrl: msg.imageUrl ? getFileUrl(req, msg.imageUrl) : msg.imageUrl,
    audioUrl: msg.audioUrl ? getFileUrl(req, msg.audioUrl) : msg.audioUrl,
  }));

  res.status(200).json(formattedMessages);
});

// @desc    Upload image/audio for chat
// @route   POST /api/messages/upload
// @access  Protected
const uploadFile = asyncHandler(async (req, res) => {
  console.log("\n--- [UPLOAD ROUTE HIT] ---");
  console.log("Time:", new Date().toISOString());
  console.log("Body:", req.body);
  console.log("Query:", req.query);

  const file = req.file || (req.files && req.files[0]);
  
  if (!file) {
    console.log("Error: No file received in request");
    return res.status(400).json({ success: false, message: "No file uploaded" });
  }

  console.log("File received:", {
    originalname: file.originalname,
    mimetype: file.mimetype,
    size: file.size,
    fieldname: file.fieldname,
    path: file.path
  });

  // Support both body and query for metadata
  const sender = req.body.sender || req.query.sender;
  const receiver = req.body.receiver || req.query.receiver;
  const messageId = req.body.messageId || req.query.messageId;
  const duration = req.body.duration || req.query.duration;
  const bodyMessageType = req.body.messageType || req.query.messageType;

  const fileUrl = getFileUrl(req, file.path);
  
  // More robust audio detection
  const isAudio = file.fieldname === "audio" || 
                  file.mimetype.startsWith("audio/") || 
                  /\.(mp3|wav|m4a|aac|ogg|opus|amr|3gp)$/i.test(file.originalname);
                  
  const messageType = isAudio ? "audio" : (bodyMessageType || "image");

  console.log("Processing as:", messageType);
  console.log("Metadata:", { sender, receiver, messageId, duration });

  let savedMessage = null;

  // If sender and receiver are provided, we save the message immediately
  if (sender && receiver) {
    // Check for duplicate messageId
    if (messageId) {
      const existingMessage = await Message.findOne({ messageId });
      if (existingMessage) {
        console.log("Found existing message with ID:", messageId);
        const formattedExisting = {
          ...existingMessage.toObject(),
          imageUrl: existingMessage.imageUrl ? getFileUrl(req, existingMessage.imageUrl) : undefined,
          audioUrl: existingMessage.audioUrl ? getFileUrl(req, existingMessage.audioUrl) : undefined,
        };
        
        return res.status(200).json({
          success: true,
          message: formattedExisting,
          fileUrl: fileUrl,
          audioUrl: isAudio ? fileUrl : undefined,
          imageUrl: !isAudio ? fileUrl : undefined,
          duration: existingMessage.duration
        });
      }
    }

    console.log("Saving message to MongoDB...");
    // Create the message in DB
    savedMessage = await Message.create({
      messageId: messageId || `msg_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      sender,
      receiver,
      message: isAudio ? "Voice Message" : "Image Message",
      imageUrl: !isAudio ? file.path : undefined,
      audioUrl: isAudio ? file.path : undefined,
      messageType,
      duration: duration ? Number(duration) : null,
      status: "sent"
    });
    console.log("MongoDB save successful:", savedMessage._id);

    // Format message for emission and response
    const formattedMessage = {
      ...savedMessage.toObject(),
      imageUrl: savedMessage.imageUrl ? getFileUrl(req, savedMessage.imageUrl) : undefined,
      audioUrl: savedMessage.audioUrl ? getFileUrl(req, savedMessage.audioUrl) : undefined,
    };

    // Emit to receiver via socket
    const io = req.app.get("io");
    if (io) {
      console.log("Emitting to receiver via socket:", receiver);
      io.to(receiver).emit("receive_message", formattedMessage);
      
      // Update unread count for receiver
      const unreadCount = await Message.countDocuments({ 
        receiver: receiver, 
        sender: sender, 
        status: { $ne: "seen" },
        deletedBy: { $ne: receiver }
      });
      io.to(receiver).emit("unread_update", { senderId: sender, count: unreadCount });
      console.log("Socket emit successful");
    }
    
    savedMessage = formattedMessage;
  } else {
    console.log("Skipping DB save: sender or receiver missing");
  }

  console.log("Returning JSON response");
  res.status(200).json({
    success: true,
    message: savedMessage,
    fileUrl: fileUrl,
    audioUrl: isAudio ? fileUrl : undefined,
    imageUrl: !isAudio ? fileUrl : undefined,
    duration: duration ? Number(duration) : (savedMessage ? savedMessage.duration : null),
    filePath: file.path,
    messageType: messageType
  });
});

// @desc    Search messages
// @route   GET /api/messages/search?query=...&receiverId=...
// @access  Protected
const searchMessages = asyncHandler(async (req, res) => {
  const { query, receiverId } = req.query;
  const senderId = req.user._id.toString();

  if (!query) {
    return res.status(400).json({ success: false, message: "Search query is required" });
  }

  const messages = await Message.find({
    $or: [
      { sender: senderId, receiver: receiverId },
      { sender: receiverId, receiver: senderId },
    ],
    message: { $regex: query, $options: "i" },
    isDeletedEveryone: false,
    deletedBy: { $ne: senderId },
  })
    .sort({ createdAt: -1 })
    .limit(50);

  res.status(200).json(messages);
});

// @desc    Delete message (me/everyone)
// @route   DELETE /api/messages/delete/:messageId
// @access  Protected
const deleteMessage = asyncHandler(async (req, res) => {
  const { messageId } = req.params;
  const { type } = req.body; // 'me' or 'everyone'
  const userId = req.user._id.toString();

  const message = await Message.findById(messageId);
  if (!message) {
    return res.status(404).json({ success: false, message: "Message not found" });
  }

  if (type === "everyone") {
    // Check if user is the sender
    if (message.sender !== userId) {
      return res.status(403).json({ success: false, message: "Unauthorized" });
    }
    message.isDeletedEveryone = true;
    message.message = "This message was deleted";
    message.imageUrl = "";
    message.audioUrl = "";
    message.duration = null;
    message.messageType = "text";
  } else {
    // Delete for me
    if (!message.deletedBy.includes(userId)) {
      message.deletedBy.push(userId);
    }
  }

  await message.save();

  // Notify via socket if deleted for everyone
  if (type === "everyone") {
    const io = req.app.get("io");
    if (io) {
      io.to(message.receiver).emit("message_deleted", { messageId, receiverId: message.receiver, senderId: message.sender });
      io.to(message.sender).emit("message_deleted", { messageId, receiverId: message.receiver, senderId: message.sender });
    }
  }

  res.status(200).json({ success: true, message: "Message deleted" });
});

// @desc    Get unread counts for all conversations
// @route   GET /api/messages/unread-counts
// @access  Protected
const getUnreadCounts = asyncHandler(async (req, res) => {
  const userId = req.user._id.toString();

  const unreadMessages = await Message.aggregate([
    {
      $match: {
        receiver: userId,
        status: { $ne: "seen" },
        deletedBy: { $ne: userId },
      },
    },
    {
      $group: {
        _id: "$sender",
        count: { $sum: 1 },
      },
    },
  ]);

  const counts = {};
  unreadMessages.forEach((item) => {
    counts[item._id] = item.count;
  });

  res.status(200).json({
    success: true,
    unreadCounts: counts,
  });
});

// @desc    Clear chat between two users
// @route   DELETE /api/messages/clear/:receiverId
// @access  Protected
const clearChat = asyncHandler(async (req, res) => {
  const { receiverId } = req.params;
  const senderId = req.user._id.toString();

  // Instead of deleting from DB, mark as deletedBy for the current user
  await Message.updateMany(
    {
      $or: [
        { sender: senderId, receiver: receiverId },
        { sender: receiverId, receiver: senderId },
      ],
      deletedBy: { $ne: senderId },
    },
    { $push: { deletedBy: senderId } }
  );

  res.status(200).json({
    success: true,
    message: "Chat cleared successfully",
  });
});

// @desc    Clear ALL chats for the logged-in user
// @route   DELETE /api/chats/clear
// @access  Protected
const clearAllChats = asyncHandler(async (req, res) => {
  const userId = req.user._id.toString();

  await Message.updateMany(
    {
      $or: [{ sender: userId }, { receiver: userId }],
      deletedBy: { $ne: userId },
    },
    { $push: { deletedBy: userId } }
  );

  res.status(200).json({
    success: true,
    message: "Chats cleared successfully",
  });
});

// @desc    Get chat list with last message and unread counts
// @route   GET /api/messages/chat-list
// @access  Protected
const getChatList = asyncHandler(async (req, res) => {
  const userId = req.user._id.toString();

  // Find all messages involving the user
  const messages = await Message.find({
    $or: [{ sender: userId }, { receiver: userId }],
    deletedBy: { $ne: userId },
  })
    .sort({ createdAt: -1 })
    .lean();

  const chatMap = new Map();

  for (const msg of messages) {
    const otherUser = msg.sender === userId ? msg.receiver : msg.sender;
    
    if (!chatMap.has(otherUser)) {
      chatMap.set(otherUser, {
        lastMessage: msg,
        unreadCount: 0,
      });
    }

    if (msg.receiver === userId && msg.status !== "seen") {
      chatMap.get(otherUser).unreadCount++;
    }
  }

  const chatList = [];
  const User = require("../models/User");

  for (const [otherUserId, data] of chatMap.entries()) {
    const user = await User.findById(otherUserId).select("firstName phone profilePhoto isOnline lastSeen about");
    if (user) {
      const filename = user.profilePhoto ? path.basename(user.profilePhoto) : "";
      const profilePic = filename ? `${req.protocol}://${req.get("host")}/uploads/profile/${filename}` : "";

      chatList.push({
        user: {
          _id: user._id,
          firstName: user.firstName || "",
          phone: user.phone,
          profilePic: profilePic,
          isOnline: user.isOnline,
          lastSeen: user.lastSeen,
          about: user.about,
        },
        lastMessage: {
          ...data.lastMessage,
          imageUrl: data.lastMessage.imageUrl ? getFileUrl(req, data.lastMessage.imageUrl) : data.lastMessage.imageUrl,
          audioUrl: data.lastMessage.audioUrl ? getFileUrl(req, data.lastMessage.audioUrl) : data.lastMessage.audioUrl,
        },
        unreadCount: data.unreadCount,
      });
    }
  }

  res.status(200).json({
    success: true,
    chatList,
  });
});

module.exports = {
  sendMessage,
  getMessages,
  uploadFile,
  searchMessages,
  deleteMessage,
  getUnreadCounts,
  getChatList,
  clearChat,
  clearAllChats,
};