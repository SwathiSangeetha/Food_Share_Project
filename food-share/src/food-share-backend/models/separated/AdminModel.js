const { connectAll } = require("../utils/db");
const adminSchema = require("../models/Admin").schema;

let Admin;
async function getAdminModel() {
  if (Admin) return Admin;
  const conns = await connectAll();
  Admin = conns.FoodShare_Admin.model("Admin", adminSchema);
  return Admin;
}

module.exports = { getAdminModel };
