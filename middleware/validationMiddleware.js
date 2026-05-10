const validateMessage = (req, res, next) => {
  const { sender, receiver, message, imageUrl, audioUrl } = req.body;

  if (!sender || !receiver) {
    res.status(400);
    throw new Error("Sender and receiver are required");
  }

  if (!message && !imageUrl && !audioUrl) {
    res.status(400);
    throw new Error("Message, image, or audio is required");
  }

  if (message && message.trim() === "") {
    res.status(400);
    throw new Error("Message cannot be empty");
  }

  next();
};

const validateUser = (req, res, next) => {
  const { firstName, phone } = req.body;

  if (!firstName || firstName.trim() === "") {
    return res.status(400).json({
      success: false,
      message: "First name is required and cannot be empty",
    });
  }

  if (!phone) {
    return res.status(400).json({
      success: false,
      message: "Phone number is required",
    });
  }

  next();
};


module.exports = { validateMessage, validateUser };
