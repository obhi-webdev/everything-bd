import mongoose from "mongoose";

const schema = new mongoose.Schema({

  phone: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    match: /^01[3-9]\d{8}$/
  },

  reason: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },

  active: {
    type: Boolean,
    default: true
  },

  blockedBy: {
    type: String,
    required: true
  },

  blockedAt: Date,
  unblockedAt: Date,
  unblockedBy: String,

  unblockReason: {
    type: String,
    maxlength: 500
  }

}, {
  timestamps: true
});

schema.index({
  active: 1,
  updatedAt: -1
});

export const OrderBlacklist = mongoose.model(
  "OrderBlacklist",
  schema
);
