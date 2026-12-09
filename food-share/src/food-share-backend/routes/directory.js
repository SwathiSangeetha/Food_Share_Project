const express = require('express');
const router = express.Router();
const Directory = require('../models/Directory');
const { haversineKm } = require('../utils/locationGuard');

// Geospatial match against foodshare/directories using donor's Google Maps lat & lng
router.get('/nearby', async (req, res) => {
  try {
    const { lat, lng, city, foodType = 'veg', qty = 10, unit = 'kg' } = req.query;
    const donorLat = parseFloat(lat);
    const donorLng = parseFloat(lng);

    if (Number.isNaN(donorLat) || Number.isNaN(donorLng)) {
      return res.status(400).json({
        success: false,
        message: 'Valid donor latitude (lat) and longitude (lng) are required.',
      });
    }

    const quantity = parseFloat(qty) || 10;
    const isNonVeg = foodType === 'nonveg';
    const thresholds = { kg: 20, Packets: 100, Plates: 100, Boxes: 100 };
    const isLargeQty = quantity > (thresholds[unit] || 100);

    const query = {
      active: true,
      'location.coordinates.0': { $ne: 0 },
      'location.coordinates.1': { $ne: 0 },
    };

    const records = await Directory.find(query).lean();

    const scored = records
      .map((doc) => {
        const [orgLng, orgLat] = doc.location?.coordinates || [0, 0];
        const distanceKm = haversineKm(donorLat, donorLng, orgLat, orgLng);
        const typeLower = (doc.type || 'NGO').toLowerCase();

        // Temples and Hospitals accept vegetarian food only
        if (isNonVeg && (typeLower === 'temple' || typeLower === 'hospital')) {
          return null;
        }

        let score = 100 - Math.min(distanceKm * 5, 90);
        if (typeLower === 'ngo') score += isLargeQty ? 20 : 10;
        if (city && doc.city === city) score += 5;

        return {
          _id: doc._id,
          id: String(doc._id),
          name: doc.name,
          orgName: doc.name,
          type: doc.type,
          address: doc.address,
          phoneNumber: doc.phoneNumber,
          phone: doc.phoneNumber,
          city: doc.city,
          verified: Boolean(doc.verified),
          lat: orgLat,
          lng: orgLng,
          location: doc.location,
          distanceKm,
          score: Math.max(0, Math.round(score)),
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.distanceKm - b.distanceKm || b.score - a.score);

    res.json({
      success: true,
      donorLat,
      donorLng,
      count: scored.length,
      bestMatch: scored[0] || null,
      results: scored,
    });
  } catch (error) {
    console.error('Error matching directory:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to match nearby directory organizations',
    });
  }
});

// Get all organizations by city and type (only active for public use)
router.get('/', async (req, res) => {
  try {
    const { city, type } = req.query;
    
    const filter = { active: true };
    
    if (city) {
      filter.city = city;
    }
    
    if (type) {
      filter.type = type;
    }
    
    const organizations = await Directory.find(filter).sort({ type: 1, name: 1 });
    
    res.json({
      success: true,
      data: organizations,
      count: organizations.length
    });
  } catch (error) {
    console.error('Error fetching directory:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch organizations'
    });
  }
});

// Get organizations by type only (only active for public use)
router.get('/type/:type', async (req, res) => {
  try {
    const { type } = req.params;
    const { city } = req.query;
    
    const filter = { 
      type: type.charAt(0).toUpperCase() + type.slice(1).toLowerCase(),
      active: true 
    };
    
    if (city) {
      filter.city = city;
    }
    
    const organizations = await Directory.find(filter).sort({ name: 1 });
    
    res.json({
      success: true,
      data: organizations,
      count: organizations.length
    });
  } catch (error) {
    console.error('Error fetching by type:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch organizations'
    });
  }
});

// Admin: Get all organizations (including pending/unverified)
router.get('/admin/all', async (req, res) => {
  try {
    const { city, type, verified, active } = req.query;
    
    const filter = {};
    
    if (city) filter.city = city;
    if (type) filter.type = type;
    if (verified !== undefined) filter.verified = verified === 'true';
    if (active !== undefined) filter.active = active === 'true';
    
    const organizations = await Directory.find(filter).sort({ verified: -1, active: -1, type: 1, name: 1 });
    
    res.json({
      success: true,
      data: organizations,
      count: organizations.length
    });
  } catch (error) {
    console.error('Error fetching all directory:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch organizations'
    });
  }
});

// Admin: Approve an organisation
router.patch('/admin/approve/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await Directory.findByIdAndUpdate(
      id,
      { verified: true, active: true },
      { new: true }
    );
    
    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Organisation not found'
      });
    }
    
    res.json({
      success: true,
      message: 'Organisation approved successfully',
      data: result
    });
  } catch (error) {
    console.error('Error approving organisation:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to approve organisation'
    });
  }
});

// Admin: Reject an organisation
router.patch('/admin/reject/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await Directory.findByIdAndUpdate(
      id,
      { verified: false, active: false },
      { new: true }
    );
    
    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Organisation not found'
      });
    }
    
    res.json({
      success: true,
      message: 'Organisation rejected successfully',
      data: result
    });
  } catch (error) {
    console.error('Error rejecting organisation:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to reject organisation'
    });
  }
});

// Get one organisation by ID
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const organization = await Directory.findById(id);
    
    if (!organization) {
      return res.status(404).json({
        success: false,
        message: 'Organisation not found'
      });
    }
    
    res.json({
      success: true,
      data: organization
    });
  } catch (error) {
    console.error('Error fetching organisation:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch organisation'
    });
  }
});

module.exports = router;
