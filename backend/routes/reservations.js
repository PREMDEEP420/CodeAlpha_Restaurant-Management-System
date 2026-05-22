const express = require('express');
const router = express.Router();
const { Reservation, Table } = require('../models');

// @route   GET /api/reservations
// @desc    Get all reservations populated with table details
// @access  Public
router.get('/', async (req, res) => {
  try {
    const reservations = await Reservation.find()
      .populate('table')
      .sort({ date: 1, timeSlot: 1 });
    res.json(reservations);
  } catch (err) {
    console.error('Error fetching reservations:', err);
    res.status(500).json({ message: 'Server Error fetching reservations.' });
  }
});

// @route   POST /api/reservations
// @desc    Create a new table reservation with capacity & double-booking checks
// @access  Public
router.post('/', async (req, res) => {
  const { customerName, customerEmail, customerPhone, tableId, date, timeSlot, guests } = req.body;

  // Simple validation
  if (!customerName || !customerEmail || !customerPhone || !tableId || !date || !timeSlot || !guests) {
    return res.status(400).json({ message: 'Please fill in all reservation fields.' });
  }

  try {
    // 1. Check if the table exists
    const table = await Table.findById(tableId);
    if (!table) {
      return res.status(404).json({ message: 'Table not found.' });
    }

    // 2. Check if the table has enough capacity
    if (table.capacity < guests) {
      return res.status(400).json({ 
        message: `Selected table only holds ${table.capacity} guests, but you requested ${guests}.` 
      });
    }

    // 3. Prevent double-booking: Check if table is booked for this slot
    const existingBooking = await Reservation.findOne({
      table: tableId,
      date,
      timeSlot,
      status: { $in: ['Pending', 'Confirmed'] }
    });

    if (existingBooking) {
      return res.status(400).json({ 
        message: `This table is already reserved at ${timeSlot} on ${date}. Please choose another table or time.` 
      });
    }

    // 4. Create the reservation
    const reservation = new Reservation({
      customerName,
      customerEmail,
      customerPhone,
      table: tableId,
      date,
      timeSlot,
      guests,
      status: 'Confirmed' // Auto-confirm bookings in our system for simplicity
    });

    await reservation.save();

    // 5. If booking is for today, mark the table as "Reserved"
    const todayStr = new Date().toISOString().split('T')[0];
    if (date === todayStr) {
      table.status = 'Reserved';
      await table.save();
    }

    // Return the created reservation populated with table info
    const populatedRes = await Reservation.findById(reservation._id).populate('table');
    res.status(201).json(populatedRes);
  } catch (err) {
    console.error('Error creating reservation:', err);
    res.status(500).json({ message: 'Server Error booking table.' });
  }
});

// @route   PATCH /api/reservations/:id/status
// @desc    Change reservation status (Pending, Confirmed, Completed, Cancelled)
// @access  Public
router.patch('/:id/status', async (req, res) => {
  const { status } = req.body;

  if (!['Pending', 'Confirmed', 'Completed', 'Cancelled'].includes(status)) {
    return res.status(400).json({ message: 'Invalid reservation status.' });
  }

  try {
    const reservation = await Reservation.findById(req.params.id);
    if (!reservation) {
      return res.status(404).json({ message: 'Reservation not found.' });
    }

    reservation.status = status;
    await reservation.save();

    // If reservation is Completed or Cancelled, restore table status to Available if it was Reserved
    if (['Completed', 'Cancelled'].includes(status)) {
      const table = await Table.findById(reservation.table);
      if (table && table.status === 'Reserved') {
        table.status = 'Available';
        await table.save();
      }
    } else if (status === 'Confirmed') {
      const todayStr = new Date().toISOString().split('T')[0];
      if (reservation.date === todayStr) {
        const table = await Table.findById(reservation.table);
        if (table) {
          table.status = 'Reserved';
          await table.save();
        }
      }
    }

    const populatedRes = await Reservation.findById(reservation._id).populate('table');
    res.json(populatedRes);
  } catch (err) {
    console.error('Error updating reservation status:', err);
    res.status(500).json({ message: 'Server Error updating reservation.' });
  }
});

module.exports = router;
