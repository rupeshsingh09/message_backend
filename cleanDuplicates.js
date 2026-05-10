require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');

const cleanDb = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("Connected to MongoDB");

    const users = await User.find({});
    console.log(`Found ${users.length} users total.`);

    const phoneMap = new Map();
    let deletedCount = 0;

    for (const user of users) {
      if (phoneMap.has(user.phone)) {
        await User.findByIdAndDelete(user._id);
        console.log(`Deleted duplicate for phone: ${user.phone}`);
        deletedCount++;
      } else {
        phoneMap.set(user.phone, user._id);
      }
    }

    console.log(`Finished! Deleted ${deletedCount} duplicate users.`);
    
    // Now ensure indexes so the unique constraint applies
    await User.syncIndexes();
    console.log("Indexes synchronized.");
    
    process.exit(0);
  } catch (error) {
    console.error("Error cleaning db", error);
    process.exit(1);
  }
};

cleanDb();
