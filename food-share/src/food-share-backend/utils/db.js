const mongoose = require("mongoose");

const DB_NAMES = ["FoodShare_Donor", "FoodShare_NGO", "FoodShare_Admin"];

async function connectAll() {
  const base = process.env.MONGO_URI;
  if (!base) throw new Error("MONGO_URI missing");
  const connections = {};
  for (const name of DB_NAMES) {
    const uri = base.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
    const conn = await mongoose.createConnection(uri).asPromise();
    connections[name] = conn;
  }
  return connections;
}

module.exports = { connectAll, DB_NAMES };
