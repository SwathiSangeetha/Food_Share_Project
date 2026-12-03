const { connectAll } = require("../utils/db");
const ngoSchema = require("../models/NGO").schema;

let NGO;
async function getNgoModel() {
  if (NGO) return NGO;
  const conns = await connectAll();
  NGO = conns.FoodShare_NGO.model("NGO", ngoSchema);
  return NGO;
}

module.exports = { getNgoModel };
