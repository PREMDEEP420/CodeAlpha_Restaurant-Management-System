const express = require('express');
const router = express.Router();
const { MenuItem, Inventory } = require('../models');

// @route   GET /api/menu
// @desc    Get all menu items with dynamic availability based on ingredient stock levels
// @access  Public
router.get('/', async (req, res) => {
  try {
    // Populate the ingredient references to check current stock
    const menuItems = await MenuItem.find().populate('ingredients.ingredient');
    
    // Dynamically check stock for each item
    const formattedMenu = menuItems.map(item => {
      let isAvailable = true;
      const ingredientsStatus = [];

      for (const recipeItem of item.ingredients) {
        const ing = recipeItem.ingredient;
        if (!ing) {
          isAvailable = false;
          continue;
        }
        
        const hasEnough = ing.quantity >= recipeItem.amount;
        ingredientsStatus.push({
          name: ing.name,
          required: recipeItem.amount,
          available: ing.quantity,
          hasEnough
        });

        if (!hasEnough) {
          isAvailable = false;
        }
      }

      return {
        _id: item._id,
        name: item.name,
        description: item.description,
        price: item.price,
        category: item.category,
        image: item.image,
        available: isAvailable,
        recipeIngredients: ingredientsStatus
      };
    });

    res.json(formattedMenu);
  } catch (err) {
    console.error('Error fetching menu items:', err);
    res.status(500).json({ message: 'Server Error fetching menu items.' });
  }
});

module.exports = router;
