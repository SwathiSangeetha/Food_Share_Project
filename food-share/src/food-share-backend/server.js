
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("path");

require("dotenv").config();

const app = express();

// ==========================================
// 1. CORS CONFIGURATION
// ==========================================

// Add production frontend URLs in FRONTEND_URL,
// separated by commas if multiple URLs exist.


const configuredOrigins = (process.env.FRONTEND_URL || "")
    .split(",")
    .map(origin => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

const corsOptions = {
    origin: (origin, callback) => {
        if (!origin || configuredOrigins.includes(origin.replace(/\/$/, ""))) {
            return callback(null, true);
        }

        console.log("Blocked CORS origin:", origin);
        return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    optionsSuccessStatus: 204
};

app.use(cors(corsOptions));


// ==========================================
// 2. GENERAL MIDDLEWARE
// ==========================================

app.use(express.json({ limit: "10mb" }));

app.use(express.urlencoded({
    extended: true,
    limit: "10mb"
}));

// ==========================================
// 3. STATIC UPLOADS
// ==========================================

app.use(
    "/uploads",
    express.static(path.join(__dirname, "uploads"))
);

// ==========================================
// 4. MONGODB CONNECTION
// ==========================================

async function connectDB() {

    if (!process.env.MONGO_URI) {
        throw new Error(
            "MONGO_URI environment variable is missing"
        );
    }

    // Already connected.
    if (mongoose.connection.readyState === 1) {
        return;
    }

    // Reuse connection attempts across serverless invocations.
    if (!globalThis.foodShareMongoCache) {
        globalThis.foodShareMongoCache = {
            promise: null
        };
    }

    const cache = globalThis.foodShareMongoCache;

    if (!cache.promise) {

        cache.promise = mongoose.connect(
            process.env.MONGO_URI,
            {
                serverSelectionTimeoutMS: 10000
            }
        ).catch(error => {

            cache.promise = null;

            console.error(
                "MongoDB connection failed:",
                error.message
            );

            throw error;
        });
    }

    await cache.promise;
}

// ==========================================
// 5. ROOT HEALTH CHECK
// ==========================================

app.get("/", (req, res) => {

    res.status(200).json({
        success: true,
        message: "FoodShare API running successfully"
    });

});

// ==========================================
// 6. DATABASE HEALTH CHECK
// ==========================================

app.get("/api/health", async (req, res) => {

    try {

        await connectDB();

        res.status(200).json({
            success: true,
            message: "Backend is healthy",
            database: "Connected"
        });

    } catch (error) {

        console.error(
            "Health check database error:",
            error
        );

        res.status(503).json({
            success: false,
            message: "MongoDB connection failed",
            database: "Disconnected"
        });

    }

});

// ==========================================
// 7. DATABASE MIDDLEWARE FOR API ROUTES
// ==========================================

app.use("/api", async (req, res, next) => {

    try {

        await connectDB();

        next();

    } catch (error) {

        console.error(
            "API database middleware error:",
            error
        );

        res.status(503).json({
            success: false,
            message: "Database connection unavailable"
        });

    }

});

// ==========================================
// 8. API ROUTES
// ==========================================

app.use(
    "/api/auth",
    require("./routes/auth")
);

app.use(
    "/api/receivers",
    require("./routes/receivers")
);

app.use(
    "/api/donations",
    require("./routes/donations")
);

app.use(
    "/api/donation-requests",
    require("./routes/donationRequests")
);

app.use(
    "/api/notifications",
    require("./routes/notifications")
);

app.use(
    "/api/needposts",
    require("./routes/needPosts")
);

app.use(
    "/api/certificates",
    require("./routes/certificates")
);

app.use(
    "/api/requirements",
    require("./routes/requirements")
);

app.use(
    "/api/ngos",
    require("./routes/ngos")
);

app.use(
    "/api/admin",
    require("./routes/admin")
);

app.use(
    "/api/directory",
    require("./routes/directory")
);

// ==========================================
// 9. NOT FOUND HANDLER
// ==========================================

app.use((req, res) => {

    res.status(404).json({
        success: false,
        message: "API endpoint not found",
        path: req.originalUrl
    });

});

// ==========================================
// 10. GLOBAL ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {

    console.error(
        "FoodShare server error:",
        err
    );

    if (res.headersSent) {
        return next(err);
    }

    res.status(err.status || 500).json({
        success: false,
        message: "Internal server error"
    });

});

// ==========================================
// 11. EXPORT EXPRESS APPLICATION
// ==========================================

module.exports = app;

// ==========================================
// 12. LOCAL DEVELOPMENT
// ==========================================

if (require.main === module) {

    const PORT = process.env.PORT || 5000;

    connectDB()
        .then(() => {

            app.listen(PORT, () => {

                console.log(
                    `FoodShare server running on port ${PORT}`
                );

            });

        })
        .catch(error => {

            console.error(
                "Failed to start FoodShare:",
                error
            );

            process.exit(1);

        });

}
