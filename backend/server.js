const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const { seedDatabase } = require('./models');

const app = express();

// ==========================================
// MIDDLEWARES
// ==========================================
app.use(cors());
app.use(express.json());

// Log API requests
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// ==========================================
// REGISTER API ROUTES
// ==========================================
app.use('/api/menu', require('./routes/menu'));
app.use('/api/tables', require('./routes/tables'));
app.use('/api/reservations', require('./routes/reservations'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/reports', require('./routes/reports'));

// ==========================================
// SERVE FRONTEND STATIC ASSETS
// ==========================================
app.use(express.static(path.join(__dirname, '../public')));

// Catch-all route to serve the SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// ==========================================
// DATABASE CONNECTION & SERVER START
// ==========================================
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/restaurant';
const PORT = process.env.PORT || 3000;

console.log('Connecting to MongoDB...');

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log('MongoDB successfully connected.');
    
    // Run the automatic seeder if the database is empty
    await seedDatabase();

    app.listen(PORT, () => {
      console.log(`==================================================`);
      console.log(`🚀 RESTAURANT MANAGEMENT SYSTEM IS LIVE!`);
      console.log(`🌐 Server running at: http://localhost:${PORT}`);
      console.log(`==================================================`);
    });
  })
  .catch(err => {
    console.error('CRITICAL: MongoDB connection failed!', err);
    console.log('\n==================================================');
    console.log('💡 TIP: Please make sure MongoDB is installed and running on your system!');
    console.log('Or verify the MONGO_URI in your .env file.');
    console.log('==================================================\n');
  });
