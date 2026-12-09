// ── Backend URL ───────────────────────────────────────────────
const BACKEND_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export const API_BASE = `${BACKEND_URL}/api`;

function getAuthHeaders(extra = {}) {
  const headers = { ...extra };
  try {
    const token = localStorage.getItem("token");
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch (_) {}
  return headers;
}

// ── Auth ──────────────────────────────────────────────────────
export async function registerUser(data) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function loginUser(email, password) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return res.json();
}

// ── Receivers & Verified NGOs (Sriperumbudur & Kanchipuram) ───
export async function fetchVerifiedNgos({ lat, lng, qty, foodType, city } = {}) {
  const params = new URLSearchParams();
  if (lat !== undefined) params.append("lat", lat);
  if (lng !== undefined) params.append("lng", lng);
  if (qty !== undefined) params.append("qty", qty);
  if (foodType) params.append("foodType", foodType);
  if (city) params.append("city", city);

  const res = await fetch(`${API_BASE}/receivers/verified-ngos?${params}`, {
    headers: getAuthHeaders(),
  });
  return res.json();
}

export async function fetchNearbyReceivers({ lat, lng, qty, foodType, city }) {
  const params = new URLSearchParams({ lat, lng, qty, foodType });
  if (city) params.append("city", city);

  const res = await fetch(`${API_BASE}/receivers/nearby?${params}`, {
    headers: getAuthHeaders(),
  });
  const data = await res.json();
  return data.receivers || [];
}

export async function fetchNearbyDirectory({ lat, lng, qty, unit, foodType, city }) {
  const params = new URLSearchParams({ lat, lng, qty, unit, foodType });
  if (city) params.append("city", city);

  const res = await fetch(`${API_BASE}/directory/nearby?${params}`, {
    headers: getAuthHeaders(),
  });
  return res.json();
}

// ── Donations ─────────────────────────────────────────────────
export async function submitDonation(data) {
  const res = await fetch(`${API_BASE}/donations`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function fetchMyDonations(email) {
  const params = new URLSearchParams();
  if (email) params.append("email", email);
  const res = await fetch(`${API_BASE}/donations/my?${params}`, {
    headers: getAuthHeaders(),
  });
  return res.json();
}

export async function updateDonationStatus(id, status) {
  const res = await fetch(`${API_BASE}/donations/${id}/status`, {
    method: "PATCH",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ status }),
  });
  return res.json();
}

// ── Two-Way Donation Requests & Acceptance Workflow ───────────
export async function sendDonationRequest({ donationId, targetOrg }) {
  const res = await fetch(`${API_BASE}/donation-requests`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ donationId, targetOrg }),
  });
  return res.json();
}

export async function fetchDonorRequests(email) {
  const params = new URLSearchParams();
  if (email) params.append("email", email);
  const res = await fetch(`${API_BASE}/donation-requests/donor?${params}`, {
    headers: getAuthHeaders(),
  });
  return res.json();
}

export async function fetchNgoDonationsAndRequests({ email, orgName, role } = {}) {
  const params = new URLSearchParams();
  if (email) params.append("email", email);
  if (orgName) params.append("orgName", orgName);
  if (role) params.append("role", role);
  const res = await fetch(`${API_BASE}/donation-requests/ngo?${params}`, {
    headers: getAuthHeaders(),
  });
  return res.json();
}

export async function respondToDonationRequest(requestId, { action, responseNote = "" }) {
  const res = await fetch(`${API_BASE}/donation-requests/${requestId}/respond`, {
    method: "PATCH",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ action, responseNote }),
  });
  return res.json();
}

export async function acceptAvailableDonation(donationId, { ngoEmail, orgName } = {}) {
  const res = await fetch(`${API_BASE}/donation-requests/accept-available/${donationId}`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ ngoEmail, orgName }),
  });
  return res.json();
}

export async function rejectAvailableDonation(donationId, { ngoEmail, orgName, responseNote } = {}) {
  const res = await fetch(`${API_BASE}/donation-requests/reject-available/${donationId}`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ ngoEmail, orgName, responseNote }),
  });
  return res.json();
}

export async function completeDonationRequest(requestId) {
  const res = await fetch(`${API_BASE}/donation-requests/${requestId}/complete`, {
    method: "PATCH",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
  });
  return res.json();
}

// ── Notifications ─────────────────────────────────────────────
export async function fetchNotifications(email) {
  const params = new URLSearchParams();
  if (email) params.append("email", email);
  const res = await fetch(`${API_BASE}/notifications?${params}`, {
    headers: getAuthHeaders(),
  });
  return res.json();
}

export async function markNotificationRead(id) {
  const res = await fetch(`${API_BASE}/notifications/${id}/read`, {
    method: "PATCH",
    headers: getAuthHeaders(),
  });
  return res.json();
}

export async function markAllNotificationsRead(email) {
  const res = await fetch(`${API_BASE}/notifications/mark-all-read`, {
    method: "PATCH",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ email }),
  });
  return res.json();
}

// ── Need Posts ────────────────────────────────────────────────
export async function fetchNeedPosts() {
  const res = await fetch(`${API_BASE}/needposts`);
  return res.json();
}

export async function postNeed(data) {
  const res = await fetch(`${API_BASE}/needposts`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(data),
  });
  return res.json();
}

// ── NGO Certificate AI Analysis & Admin Review ────────────────
export async function uploadAndAnalyzeCertificate(formData) {
  const res = await fetch(`${API_BASE}/certificates/upload-and-analyze`, {
    method: "POST",
    body: formData,
  });
  return res.json();
}

export async function fetchCertificates({
  status = "all",
  search = "",
  certType = "all",
} = {}) {
  const params = new URLSearchParams();
  if (status && status !== "all") params.append("status", status);
  if (search) params.append("search", search);
  if (certType && certType !== "all") params.append("certType", certType);

  const res = await fetch(`${API_BASE}/certificates?${params}`, {
    headers: getAuthHeaders(),
  });
  return res.json();
}

export async function fetchCertificateById(id) {
  const res = await fetch(`${API_BASE}/certificates/${id}`, {
    headers: getAuthHeaders(),
  });
  return res.json();
}

export async function updateCertificateStatus(id, { status, adminNotes, reviewedBy }) {
  const res = await fetch(`${API_BASE}/certificates/${id}/status`, {
    method: "PATCH",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ status, adminNotes, reviewedBy }),
  });
  return res.json();
}

export async function deleteCertificate(id) {
  const res = await fetch(`${API_BASE}/certificates/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(),
  });
  return res.json();
}

// ── NGO Profiles, Requirements & Admin Monitoring ─────────────
export async function fetchNgos({ city, verified, search, lat, lng } = {}) {
  const params = new URLSearchParams();
  if (city) params.append("city", city);
  if (verified !== undefined) params.append("verified", verified);
  if (search) params.append("search", search);
  if (lat !== undefined) params.append("lat", lat);
  if (lng !== undefined) params.append("lng", lng);
  const res = await fetch(`${API_BASE}/ngos?${params}`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchMyNgoProfile() {
  const res = await fetch(`${API_BASE}/ngos/me`, { headers: getAuthHeaders() });
  return res.json();
}

export async function submitFoodRequirement(data) {
  const res = await fetch(`${API_BASE}/requirements`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function fetchNgoRequirements() {
  const res = await fetch(`${API_BASE}/requirements/me`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchAdminDashboard() {
  const res = await fetch(`${API_BASE}/admin/dashboard`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchAdminNgos(params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`${API_BASE}/admin/ngos${query ? `?${query}` : ""}`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchAdminDonors(params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`${API_BASE}/admin/donors${query ? `?${query}` : ""}`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchAdminDonations(params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`${API_BASE}/admin/donations${query ? `?${query}` : ""}`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchAdminRequests(params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`${API_BASE}/admin/requests${query ? `?${query}` : ""}`, { headers: getAuthHeaders() });
  return res.json();
}

// ── Directory (NGOs, Temples, Hospitals from Database) ─────────────
export async function fetchDirectory({ city, type } = {}) {
  const params = new URLSearchParams();
  if (city) params.append("city", city);
  if (type) params.append("type", type);
  const res = await fetch(`${API_BASE}/directory${params ? `?${params}` : ""}`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchDirectoryById(id) {
  const res = await fetch(`${API_BASE}/directory/${id}`, { headers: getAuthHeaders() });
  return res.json();
}

export async function fetchAdminDirectory({ city, type, verified, active } = {}) {
  const params = new URLSearchParams();
  if (city) params.append("city", city);
  if (type) params.append("type", type);
  if (verified !== undefined) params.append("verified", verified);
  if (active !== undefined) params.append("active", active);
  const res = await fetch(`${API_BASE}/directory/admin/all${params ? `?${params}` : ""}`, { headers: getAuthHeaders() });
  return res.json();
}

export async function approveOrganisation(id) {
  const res = await fetch(`${API_BASE}/directory/admin/approve/${id}`, {
    method: "PATCH",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
  });
  return res.json();
}

export async function rejectOrganisation(id) {
  const res = await fetch(`${API_BASE}/directory/admin/reject/${id}`, {
    method: "PATCH",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
  });
  return res.json();
}
