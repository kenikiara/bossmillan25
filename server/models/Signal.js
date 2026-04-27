const mongoose = require('mongoose');

const signalSchema = new mongoose.Schema({
  symbol:     { type: String,   required: true, index: true },
  digit:      { type: Number,   required: true, min: 0, max: 9 },
  confidence: { type: Number,   required: true },
  scores:     [Number],
  tick:       Number,
  createdAt:  { type: Date, default: Date.now, index: true }
});

signalSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Signal', signalSchema);
