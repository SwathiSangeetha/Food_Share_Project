const { connectAll } = require("../utils/db");
const donorSchema = require("../models/Donor").schema;

let Donor;
async function getDonorModel() {
  if (Donor) return Donor;
  const conns = await connectAll();
  Donor = conns.FoodShare_Donor.model("Donor", donorSchema);
  return Donor;
}

module.exports = { getDonorModel };
