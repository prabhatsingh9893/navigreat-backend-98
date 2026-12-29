const mongoose = require('mongoose');

const SessionSchema = new mongoose.Schema({
  mentorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  startTime: { type: Date, required: true },
  endTime: { type: Date, required: true },
  meetingLink: { type: String, select: false },
  capacity: { type: Number, min: 1, max: 300 },
  registrations: { type: [mongoose.Schema.Types.ObjectId], default: undefined, select: false },
  status: { type: String, enum: ['scheduled', 'completed', 'cancelled'], default: 'scheduled' }
}, { timestamps: true });

SessionSchema.index({ mentorId: 1 });

module.exports = mongoose.models.Session || mongoose.model('Session', SessionSchema);
