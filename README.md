
# 🍲 FoodShare – Smart Food Rescue Platform

A full-stack web application designed to reduce food wastage by connecting food donors with NGOs and helping distribute surplus food to people in need.

---

## 🎯 Project Overview

FoodShare provides a centralized platform where food donors can share surplus food and NGOs can discover suitable donations.

The platform includes a dynamic organisation directory containing NGOs, temples, and hospitals in Kanchipuram and Sriperumbudur.

It uses geographical coordinates and location-based functionality to support organisation discovery, along with AI-powered NGO document analysis and an admin verification workflow.

## ✨ Key Features

- **👥 Multi-Role Authentication:** Separate access for Donors, NGOs, and Admins.
- **🍱 Food Donation Management:** Manage surplus food donations and donation-related activities.
- **🏢 Dynamic Organisation Directory:** Displays NGOs, temples, and hospitals with organisation details retrieved dynamically from MongoDB.
- **📍 Location-Based Integration:** Uses GeoJSON coordinates and MongoDB geospatial indexing to support location-based organisation discovery.
- **🤖 AI-Powered Document Analysis:** Uses Google Gemini AI to identify missing information and data mismatches in NGO registration documents.
- **🛡️ Admin Dashboard:** Supports NGO approval, rejection, and document re-upload workflows.

## 🛠️ Tech Stack

| **Technology** | **Purpose** |
|---|---|
| React.js | Frontend development |
| Node.js | Backend runtime |
| Express.js | REST API development |
| MongoDB Atlas | Database management |
| Google Gemini AI | NGO document analysis |
| Google Maps API | Location integration |
| Vercel | Application deployment |

## 🏗️ Application Architecture

1. **Frontend:** React.js provides the user interface for Donors, NGOs, and Admins.
2. **Backend:** Node.js and Express.js handle API requests, authentication, and application logic.
3. **Database:** MongoDB Atlas stores application data, including donations and organisation directory records.
4. **AI Integration:** Google Gemini AI assists with NGO registration document analysis.
5. **Maps Integration:** Geographical coordinates support location-based organisation discovery.

## 🌐 Live Demo

- **Frontend:** [FoodShare Website](https://food-share-project-qxdq.vercel.app)
- **Backend API:** [FoodShare Backend](https://food-share-project-sigma.vercel.app)

## 🚀 Project Objective

To reduce food wastage by simplifying the connection between surplus food donors and NGOs through a technology-driven donation management and organisation discovery platform.

## 🔮 Future Enhancements

- Real-time donation notifications.
- Advanced food matching and recommendation algorithms.
- Donation analytics and reporting dashboard.
- Improved food safety and expiry tracking.
- Route optimisation for food collection and distribution.

## 👨‍💻 Developed By

**Swathi Saravanan**

