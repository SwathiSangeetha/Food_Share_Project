
const mongoose = require('mongoose');
const Directory = require('../models/Directory');
const path = require('path');
require('dotenv').config({
  path: path.join(__dirname, '../.env')
});

const MONGODB_URI = process.env.MONGODB_URI;
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;

if (!MONGODB_URI) {
  console.error('❌ MONGODB_URI not found in environment variables');
  process.exit(1);
}

if (!GOOGLE_MAPS_API_KEY) {
  console.error('❌ GOOGLE_MAPS_API_KEY not found in environment variables');
  console.error('Please add GOOGLE_MAPS_API_KEY to your .env file');
  process.exit(1);
}

console.log('🔗 Using MongoDB Atlas database');
console.log('🔗 Using Google Maps Geocoding API');

async function geocodeAddress(address, city) {
  const fullAddress = `${address}, ${city}, Tamil Nadu, India`;

  const url =
    `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(fullAddress)}&key=${GOOGLE_MAPS_API_KEY}`;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      return {
        success: false,
        status: 'HTTP_ERROR',
        errorMessage: `HTTP ${response.status}`
      };
    }

    const data = await response.json();

    if (data.status === 'OK' && data.results.length > 0) {
      const location = data.results[0].geometry.location;

      return {
        success: true,
        latitude: location.lat,
        longitude: location.lng,
        formattedAddress: data.results[0].formatted_address
      };
    }

    return {
      success: false,
      status: data.status,
      errorMessage: data.error_message || 'No results found'
    };

  } catch (error) {
    return {
      success: false,
      status: 'NETWORK_ERROR',
      errorMessage: error.message
    };
  }
}

async function geocodeDirectory() {
  try {
    await mongoose.connect(MONGODB_URI);

    console.log('✅ Connected to MongoDB Atlas');
    console.log('🔗 Database:', mongoose.connection.name);

    // Find records that do not have valid coordinates.
    const records = await Directory.find({
      $or: [
        { location: { $exists: false } },
        { 'location.coordinates': { $exists: false } },
        { 'location.coordinates.0': 0 },
        { 'location.coordinates.1': 0 }
      ]
    });

    console.log(`📊 Found ${records.length} records without valid coordinates`);

    if (records.length === 0) {
      console.log('✅ All records already have coordinates');
      return;
    }

    // TEST MODE: Process only the first 2 records.
    const testMode = true;

    const recordsToProcess = testMode
      ? records.slice(0, 2)
      : records;

    if (testMode) {
      console.log(
        `⚠️ TEST MODE: Processing ${recordsToProcess.length} of ${records.length} records`
      );
    }

    let successCount = 0;
    let failCount = 0;

    const failedRecords = [];

    for (const record of recordsToProcess) {
      console.log(`\n📍 Geocoding: ${record.name} (${record.type})`);
      console.log(`   Address: ${record.address}, ${record.city}`);

      const result = await geocodeAddress(
        record.address,
        record.city
      );

      if (result.success) {
        // GeoJSON coordinates must be [longitude, latitude].
        await Directory.findByIdAndUpdate(record._id, {
          $set: {
            location: {
              type: 'Point',
              coordinates: [
                result.longitude,
                result.latitude
              ]
            }
          }
        });

        console.log(
          `   ✅ Latitude: ${result.latitude}`
        );

        console.log(
          `   ✅ Longitude: ${result.longitude}`
        );

        console.log(
          `   📍 Matched address: ${result.formattedAddress}`
        );

        successCount++;

      } else {
        console.log('   ❌ Failed to geocode');
        console.log(`   Status: ${result.status}`);
        console.log(`   Error: ${result.errorMessage}`);

        failedRecords.push({
          name: record.name,
          address: record.address,
          city: record.city,
          status: result.status,
          errorMessage: result.errorMessage
        });

        failCount++;
      }

      // Conservative delay between requests.
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    console.log('\n📊 Geocoding Summary');
    console.log('----------------------');
    console.log(`✅ Successful: ${successCount}`);
    console.log(`❌ Failed: ${failCount}`);

    if (failedRecords.length > 0) {
      console.log('\n❌ Failed Records:');

      failedRecords.forEach(record => {
        console.log(`- ${record.name}`);
        console.log(`  Address: ${record.address}, ${record.city}`);
        console.log(`  Status: ${record.status}`);
        console.log(`  Error: ${record.errorMessage}`);
      });
    }

    const totalRecords = await Directory.countDocuments();

    const withCoordinates = await Directory.countDocuments({
      'location.type': 'Point',
      'location.coordinates.0': { $ne: 0 },
      'location.coordinates.1': { $ne: 0 }
    });

    console.log('\n📊 Database Coordinate Status');
    console.log(`Total organisations: ${totalRecords}`);
    console.log(`With coordinates: ${withCoordinates}`);
    console.log(`Without coordinates: ${totalRecords - withCoordinates}`);

    if (testMode) {
      console.log(
        '\n⚠️ TEST MODE is enabled. Change testMode to false only after verifying the test results.'
      );
    }

    console.log('\n✅ Geocoding process finished.');

  } catch (error) {
    console.error('❌ Error geocoding directory:', error.message);
    console.error(error.stack);

  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
      console.log('🔌 Disconnected from MongoDB Atlas');
    }
  }
}

geocodeDirectory();
