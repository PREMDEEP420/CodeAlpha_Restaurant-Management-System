const express = require('express');
const router = express.Router();
const { Table, Reservation } = require('../models');

// @route   GET /api/tables
// @desc    Get all tables
// @access  Public
router.get('/', async (req, res) => {
  try {
    const tables = await Table.find().sort({ number: 1 });
    res.json(tables);
  } catch (err) {
    console.error('Error fetching tables:', err);
    res.status(500).json({ message: 'Server Error fetching tables.' });
  }
});

// @route   GET /api/tables/availability
// @desc    Get available tables for a specific date and time slot
// @access  Public
router.get('/availability', async (req, res) => {
  const { date, timeSlot } = req.query;

  if (!date || !timeSlot) {
    return res.status(400).json({ message: 'Please provide both date and timeSlot.' });
  }

  try {
    // 1. Find all active reservations at the target date and time slot
    const activeReservations = await Reservation.find({
      date,
      timeSlot,
      status: { $in: ['Pending', 'Confirmed'] }
    });

    const reservedTableIds = activeReservations.map(res => res.table.toString());

    // 2. Find all tables that are NOT in the reserved IDs list
    const availableTables = await Table.find({
      _id: { $nin: reservedTableIds }
    }).sort({ number: 1 });

    res.json(availableTables);
  } catch (err) {
    console.error('Error checking table availability:', err);
    res.status(500).json({ message: 'Server Error checking table availability.' });
  }
});

// @route   PATCH /api/tables/:id
// @desc    Update table status manually (e.g., toggle Occupied/Available)
// @access  Public
router.patch('/:id', async (req, res) => {
  const { status } = req.body;

  if (!['Available', 'Occupied', 'Reserved'].includes(status)) {
    return res.status(400).json({ message: 'Invalid table status.' });
  }

  try {
    const table = await Table.findById(req.params.id);
    if (!table) {
      return res.status(404).json({ message: 'Table not found.' });
    }

    table.status = status;
    await table.save();

    res.json(table);
  } catch (err) {
    console.error('Error updating table status:', err);
    res.status(500).json({ message: 'Server Error updating table status.' });
  }
});

module.exports = router;
