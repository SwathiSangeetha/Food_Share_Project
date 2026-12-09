
const mongoose = require('mongoose');
const XLSX = require('xlsx');
const path = require('path');

const Directory = require('../models/Directory');

require('dotenv').config({
  path: path.join(__dirname, '../.env')
});

const MONGODB_URI = process.env.MONGODB_URI;

const excelPath = path.join(
  __dirname,
  'FoodShare_Combined_Directory.xlsx'
);

const VALID_TYPES = ['NGO', 'Temple', 'Hospital'];

const VALID_CITIES = [
  'Kanchipuram',
  'Sriperumbudur'
];

if (!MONGODB_URI) {
  console.error('❌ MONGODB_URI not found in backend .env');
  process.exit(1);
}

function clean(value) {
  return String(value ?? '').trim();
}

function validCoordinates(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

async function seedDirectory() {
  try {
    // 1. Read Excel
    const workbook = XLSX.readFile(excelPath);

    const worksheet =
      workbook.Sheets[workbook.SheetNames[0]];

    const data = XLSX.utils.sheet_to_json(
      worksheet,
      { defval: '' }
    );

    console.log('📊 Excel records:', data.length);

    if (data.length === 0) {
      throw new Error('Excel file is empty');
    }

    // 2. Validate Excel columns
    const requiredColumns = [
      'Name',
      'Type',
      'Address',
      'City'
    ];

    const missingColumns = requiredColumns.filter(
      column => !Object.prototype.hasOwnProperty.call(
        data[0],
        column
      )
    );

    if (missingColumns.length > 0) {
      throw new Error(
        `Missing Excel columns: ${missingColumns.join(', ')}`
      );
    }

    // 3. Prepare records
    const validRecords = [];
    const invalidRecords = [];
    const seenNames = new Set();

    data.forEach((row, index) => {
      const name = clean(row.Name);
      const type = clean(row.Type);
      const address = clean(row.Address);

      const phoneNumber =
        clean(row['Phone Number'] || row.Phone) ||
        'Not listed';

      const city = clean(row.City);

      const latValue = clean(row.Latitude);
      const lngValue = clean(row.Longitude);

      const lat = latValue === '' ? NaN : Number(latValue);
      const lng = lngValue === '' ? NaN : Number(lngValue);

      if (!name || !type || !address || !city) {
        invalidRecords.push({
          row: index + 2,
          reason: 'Missing required field'
        });
        return;
      }

      if (!VALID_TYPES.includes(type)) {
        invalidRecords.push({
          row: index + 2,
          reason: `Invalid type: ${type}`
        });
        return;
      }

      if (!VALID_CITIES.includes(city)) {
        invalidRecords.push({
          row: index + 2,
          reason: `Invalid city: ${city}`
        });
        return;
      }

      // Duplicate check using organisation name + city
      const duplicateKey =
        `${name.toLowerCase()}|${city.toLowerCase()}`;

      if (seenNames.has(duplicateKey)) {
        invalidRecords.push({
          row: index + 2,
          reason: `Duplicate organisation: ${name}`
        });
        return;
      }

      seenNames.add(duplicateKey);

      const record = {
        name,
        type,
        address,
        phoneNumber,
        city
      };

      // Add location only when coordinates are valid
      if (validCoordinates(lat, lng)) {
        record.location = {
          type: 'Point',
          coordinates: [lng, lat]
        };
      }

      validRecords.push(record);
    });

    console.log('✅ Valid records:', validRecords.length);
    console.log('❌ Invalid records:', invalidRecords.length);

    if (invalidRecords.length > 0) {
      console.table(invalidRecords);
      throw new Error(
        'Please correct invalid Excel records before importing.'
      );
    }

    // 4. Connect to MongoDB Atlas
    await mongoose.connect(MONGODB_URI);

    console.log('✅ Connected to MongoDB Atlas');
    console.log('Database:', mongoose.connection.name);

    if (mongoose.connection.name !== 'foodshare') {
      throw new Error(
        'Connected to an unexpected database. Import cancelled.'
      );
    }

    // 5. Prepare safe upsert operations
    const bulkOperations = validRecords.map(record => {
      const updateFields = {
        type: record.type,
        address: record.address,
        phoneNumber: record.phoneNumber
      };

      if (record.location) {
        updateFields.location = record.location;
      }

      return {
        updateOne: {
          filter: {
            name: record.name,
            city: record.city
          },
          update: {
            $set: updateFields,

            $setOnInsert: {
              name: record.name,
              city: record.city,
              verified: false,
              active: false,
              createdAt: new Date()
            }
          },
          upsert: true
        }
      };
    });

    // 6. Import without deleting existing records
    const result = await Directory.bulkWrite(
      bulkOperations,
      { ordered: false }
    );

    console.log('\n📊 IMPORT RESULTS');
    console.log('New organisations:', result.upsertedCount);
    console.log('Updated organisations:', result.modifiedCount);
    console.log('Matched existing:', result.matchedCount);

    // 7. Database summary
    const total = await Directory.countDocuments();

    const withCoordinates = await Directory.countDocuments({
      'location.type': 'Point',
      'location.coordinates.0': { $ne: 0 },
      'location.coordinates.1': { $ne: 0 }
    });

    console.log('\n📋 DATABASE SUMMARY');
    console.log('Total directory records:', total);
    console.log('Records with coordinates:', withCoordinates);
    console.log('Records without coordinates:', total - withCoordinates);

    console.log('\n✅ Directory import completed!');

  } catch (error) {
    console.error('\n❌ Import failed:', error.message);
    process.exitCode = 1;

  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
      console.log('🔌 Disconnected from MongoDB Atlas');
    }
  }
}

seedDirectory();
