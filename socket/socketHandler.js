const User = require("../models/User");
const Message = require("../models/Message");

// Store online users: { userId: Set(socketIds) }
const onlineUsers = new Map();

const socketHandler = (io) => {
  io.on("connection", (socket) => {
    console.log(`\n[${new Date().toISOString()}] 🔌 New Connection: ${socket.id}`);

    // User joins
    socket.on("join", async (userId) => {
      if (!userId) return;

      try {
        // Cleanup previous room if any
        if (socket.userId && socket.userId !== userId) {
          socket.leave(socket.userId);
          const socketsInOldRoom = onlineUsers.get(socket.userId);
          if (socketsInOldRoom) {
            socketsInOldRoom.delete(socket.id);
            if (socketsInOldRoom.size === 0) onlineUsers.delete(socket.userId);
          }
        }

        const wasAlreadyJoined = socket.userId === userId && onlineUsers.get(userId)?.has(socket.id);
        
        socket.userId = userId;
        socket.join(userId);
        
        if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
        onlineUsers.get(userId).add(socket.id);

        if (wasAlreadyJoined) return;

        const now = new Date();
        await User.findByIdAndUpdate(userId, { isOnline: true, lastSeen: now });

        io.emit("user_status", { 
          userId, 
          isOnline: true,
          lastSeen: now.toISOString()
        });

        // Mark all 'sent' messages to this user as 'delivered'
        await Message.updateMany(
          { receiver: userId, status: "sent" },
          { status: "delivered" }
        );

        console.log(`[${now.toISOString()}] ✅ User ${userId} Online`);
      } catch (error) {
        console.error("Socket Error (join):", error);
      }
    });

    // Send Message
    socket.on("send_message", async (data) => {
      const { messageId, sender, receiver, message, imageUrl, audioUrl, messageType, replyTo, duration } = data;

      if (!sender || !receiver) return;

      try {
        // Prevent duplicates
        if (messageId) {
          const existing = await Message.findOne({ messageId });
          if (existing) {
            socket.emit("message_sent", existing);
            return;
          }
        }

        const isReceiverOnline = onlineUsers.has(receiver);
        
        const newMessage = await Message.create({
          messageId,
          sender,
          receiver,
          message,
          imageUrl,
          audioUrl,
          messageType: messageType || "text",
          replyTo: replyTo || null,
          status: isReceiverOnline ? "delivered" : "sent",
          duration: duration || null,
        });

        if (replyTo) await newMessage.populate("replyTo");

        // Emit to receiver
        io.to(receiver).emit("receive_message", newMessage);
        
        // Acknowledge sender
        socket.emit("message_sent", newMessage);
        
        // If delivered, notify sender
        if (isReceiverOnline) {
          io.to(sender).emit("message_delivered", { 
            messageId: newMessage._id, 
            receiverId: receiver,
            status: "delivered"
          });
        }

        // Notify receiver of new unread count
        const unreadCount = await Message.countDocuments({ 
          receiver: receiver, 
          sender: sender, 
          status: { $ne: "seen" },
          deletedBy: { $ne: receiver }
        });
        io.to(receiver).emit("unread_update", { senderId: sender, count: unreadCount });

      } catch (error) {
        if (error.code === 11000) {
          // Duplicate key error, message already exists
          const existing = await Message.findOne({ messageId });
          if (existing) socket.emit("message_sent", existing);
        } else {
          console.error("Socket Error (send_message):", error);
        }
      }
    });

    // Reset Unread Count
    socket.on("reset_unread", async ({ senderId, receiverId }) => {
      try {
        await Message.updateMany(
          { sender: senderId, receiver: receiverId, status: { $ne: "seen" } },
          { status: "seen" }
        );
        io.to(receiverId).emit("unread_update", { senderId: senderId, count: 0 });
        
        // Notify sender that messages were seen
        io.to(senderId).emit("messages_seen", { senderId, receiverId });
      } catch (error) {
        console.error("Socket Error (reset_unread):", error);
      }
    });

    // Typing Indicators
    socket.on("typing_start", ({ receiverId, senderId }) => {
      io.to(receiverId).emit("typing_start", { senderId });
    });

    socket.on("typing_stop", ({ receiverId, senderId }) => {
      io.to(receiverId).emit("typing_stop", { senderId });
    });

    // Mark Seen
    socket.on("mark_seen", async ({ messageIds, senderId, receiverId }) => {
      try {
        await Message.updateMany(
          { _id: { $in: messageIds } },
          { status: "seen" }
        );

        // Notify original sender that messages are seen
        io.to(senderId).emit("messages_seen", { messageIds, receiverId });
        
        // Update unread count for current user
        io.to(receiverId).emit("unread_update", { senderId: senderId, count: 0 });
      } catch (error) {
        console.error("Socket Error (mark_seen):", error);
      }
    });

    // Mark Delivered (explicitly)
    socket.on("mark_delivered", async ({ messageIds, senderId }) => {
      try {
        await Message.updateMany(
          { _id: { $in: messageIds }, status: "sent" },
          { status: "delivered" }
        );
        io.to(senderId).emit("messages_delivered", { messageIds });
      } catch (error) {
        console.error("Socket Error (mark_delivered):", error);
      }
    });

    // Disconnect
    socket.on("disconnect", async () => {
      if (socket.userId) {
        const userId = socket.userId;
        const sockets = onlineUsers.get(userId);
        
        if (sockets) {
          sockets.delete(socket.id);
          if (sockets.size === 0) {
            onlineUsers.delete(userId);
            try {
              const now = new Date();
              await User.findByIdAndUpdate(userId, { isOnline: false, lastSeen: now });
              io.emit("user_status", { 
                userId, 
                isOnline: false,
                lastSeen: now.toISOString()
              });
              console.log(`[${now.toISOString()}] 🔴 User ${userId} Offline`);
            } catch (error) {
              console.error("Socket Error (disconnect):", error);
            }
          }
        }
      }
    });
  });
};

module.exports = socketHandler;
