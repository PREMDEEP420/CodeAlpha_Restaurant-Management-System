const express = require('express');
const router = express.Router();
const { Inventory } = require('../models');

// @route   GET /api/inventory
// @desc    Get all ingredients (stock levels)
// @access  Public
router.get('/', async (req, res) => {
  try {
    const stock = await Inventory.find().sort({ name: 1 });
    res.json(stock);
  } catch (err) {
    console.error('Error fetching inventory:', err);
    res.status(500).json({ message: 'Server Error fetching inventory.' });
  }
});

// @route   PUT /api/inventory/:id
// @desc    Restock / update stock level of a specific ingredient
// @access  Public
router.put('/:id', async (req, res) => {
  const { quantity } = req.body;

  if (quantity === undefined || quantity < 0) {
    return res.status(400).json({ message: 'Please provide a valid stock quantity (>= 0).' });
  }

  try {
    const item = await Inventory.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Ingredient not found.' });
    }

    item.quantity = quantity;
    await item.save();

    res.json(item);
  } catch (err) {
    console.error('Error updating ingredient stock:', err);
    res.status(500).json({ message: 'Server Error restocking ingredient.' });
  }
});

// @route   GET /api/inventory/alerts
// @desc    Get all low stock alerts (items below reorder level)
// @access  Public
router.get('/alerts', async (req, res) => {
  try {
    const lowStockItems = await Inventory.find({
      $expr: { $lte: ['$quantity', '$reorderLevel'] }
    }).sort({ name: 1 });
    
    res.json(lowStockItems);
  } catch (err) {
    console.error('Error checking inventory alerts:', err);
    res.status(500).json({ message: 'Server Error checking low-stock alerts.' });
  }
});

module.exports = router;
