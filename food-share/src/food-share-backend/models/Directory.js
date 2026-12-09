
const mongoose = require('mongoose');

const directorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },

  type: {
    type: String,
    required: true,
    enum: ['NGO', 'Temple', 'Hospital'],
    trim: true
  },

  address: {
    type: String,
    required: true,
    trim: true
  },

  phoneNumber: {
    type: String,
    default: 'Not listed',
    trim: true
  },

  city: {
    type: String,
    required: true,
    enum: ['Kanchipuram', 'Sriperumbudur'],
    trim: true
  },

  // Latitude and longitude using GeoJSON
  location: {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point'
    },
    coordinates: {
      type: [Number],
      default: undefined,
      validate: {
        validator: function (coordinates) {
          if (!coordinates || coordinates.length === 0) return true;
          if (coordinates.length !== 2) return false;

          const [longitude, latitude] = coordinates;

          return (
            Number.isFinite(longitude) &&
            Number.isFinite(latitude) &&
            longitude >= -180 &&
            longitude <= 180 &&
            latitude >= -90 &&
            latitude <= 90
          );
        },
        message: 'Coordinates must be [longitude, latitude]'
      }
    }
  },

  verified: {
    type: Boolean,
    default: false
  },

  active: {
    type: Boolean,
    default: false
  },

  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Geospatial index for finding nearby organisations
directorySchema.index({ location: '2dsphere' });

module.exports = mongoose.model('Directory', directorySchema);
