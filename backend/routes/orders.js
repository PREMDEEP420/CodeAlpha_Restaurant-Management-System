const express = require('express');
const router = express.Router();
const { Order, MenuItem, Inventory, Table } = require('../models');

// @route   GET /api/orders
// @desc    Get all orders (active & historical) populated with table info
// @access  Public
router.get('/', async (req, res) => {
  try {
    const orders = await Order.find()
      .populate('table')
      .sort({ timestamp: -1 });
    res.json(orders);
  } catch (err) {
    console.error('Error fetching orders:', err);
    res.status(500).json({ message: 'Server Error fetching orders.' });
  }
});

// @route   POST /api/orders
// @desc    Create/Place a new order with real-time recipe ingredient validation & stock deduction
// @access  Public
router.post('/', async (req, res) => {
  const { orderType, tableId, items } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ message: 'Cannot place an empty order. Add some delicious food first!' });
  }

  try {
    // 1. If Dine-In, check table validity
    let table = null;
    if (orderType === 'Dine-In') {
      if (!tableId) {
        return res.status(400).json({ message: 'Table number is required for Dine-In orders.' });
      }
      table = await Table.findById(tableId);
      if (!table) {
        return res.status(404).json({ message: 'Table not found.' });
      }
    }

    // 2. Validate Ingredient Availability for all ordered items
    // First, compile total ingredient amounts required across ALL ordered menu items
    const requiredIngredients = {}; // Maps ingredientId -> { name, amountNeeded }

    for (const orderedItem of items) {
      const menuItem = await MenuItem.findById(orderedItem.menuItemId).populate('ingredients.ingredient');
      if (!menuItem) {
        return res.status(404).json({ message: `Menu item ${orderedItem.name} not found.` });
      }

      // Check each ingredient in the recipe
      for (const recipeItem of menuItem.ingredients) {
        const ing = recipeItem.ingredient;
        if (!ing) continue;

        const totalAmountNeeded = recipeItem.amount * orderedItem.quantity;
        const ingIdStr = ing._id.toString();

        if (requiredIngredients[ingIdStr]) {
          requiredIngredients[ingIdStr].amountNeeded += totalAmountNeeded;
        } else {
          requiredIngredients[ingIdStr] = {
            id: ing._id,
            name: ing.name,
            unit: ing.unit,
            amountNeeded: totalAmountNeeded,
            currentStock: ing.quantity
          };
        }
      }
    }

    // Now check if current stock satisfies all computed required amounts
    const insufficientStocks = [];
    for (const key in requiredIngredients) {
      const item = requiredIngredients[key];
      if (item.currentStock < item.amountNeeded) {
        insufficientStocks.push({
          name: item.name,
          needed: item.amountNeeded,
          available: item.currentStock,
          unit: item.unit,
          shortfall: item.amountNeeded - item.currentStock
        });
      }
    }

    // If there is any shortfall, reject the order with detailed information
    if (insufficientStocks.length > 0) {
      return res.status(400).json({
        message: 'Insufficient ingredients in inventory to prepare this order.',
        details: insufficientStocks
      });
    }

    // 3. Deduct ingredients from Inventory
    for (const key in requiredIngredients) {
      const item = requiredIngredients[key];
      await Inventory.findByIdAndUpdate(item.id, {
        $inc: { quantity: -item.amountNeeded }
      });
    }

    // 4. Create and calculate total amount of the Order
    let calculatedTotal = 0;
    const formattedItems = [];

    for (const orderedItem of items) {
      const menuItem = await MenuItem.findById(orderedItem.menuItemId);
      calculatedTotal += menuItem.price * orderedItem.quantity;
      
      formattedItems.push({
        menuItem: menuItem._id,
        name: menuItem.name,
        quantity: orderedItem.quantity,
        price: menuItem.price
      });
    }

    const newOrder = new Order({
      orderType,
      table: orderType === 'Dine-In' ? tableId : null,
      status: 'Pending',
      items: formattedItems,
      totalAmount: parseFloat(calculatedTotal.toFixed(2))
    });

    await newOrder.save();

    // 5. Update Table Status to "Occupied" if Dine-In
    if (orderType === 'Dine-In' && table) {
      table.status = 'Occupied';
      await table.save();
    }

    const populatedOrder = await Order.findById(newOrder._id).populate('table');
    res.status(201).json(populatedOrder);
  } catch (err) {
    console.error('Error placing order:', err);
    res.status(500).json({ message: 'Server Error processing your order.' });
  }
});

// @route   PATCH /api/orders/:id/status
// @desc    Update order prep status (Pending -> Cooking -> Ready -> Served)
// @access  Public
router.patch('/:id/status', async (req, res) => {
  const { status } = req.body;
  const allowedStatuses = ['Pending', 'Cooking', 'Ready', 'Served', 'Cancelled'];

  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ message: 'Invalid order status transition.' });
  }

  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    // If order is cancelled, we should logically return the ingredients to inventory!
    if (status === 'Cancelled' && order.status !== 'Cancelled') {
      for (const item of order.items) {
        const menuItem = await MenuItem.findById(item.menuItem).populate('ingredients.ingredient');
        if (menuItem) {
          for (const recipeItem of menuItem.ingredients) {
            const ing = recipeItem.ingredient;
            if (ing) {
              const amountToReturn = recipeItem.amount * item.quantity;
              await Inventory.findByIdAndUpdate(ing._id, {
                $inc: { quantity: amountToReturn }
              });
            }
          }
        }
      }

      // If Dine-In order is cancelled, set table status back to Available
      if (order.orderType === 'Dine-In' && order.table) {
        const table = await Table.findById(order.table);
        if (table) {
          table.status = 'Available';
          await table.save();
        }
      }
    }

    order.status = status;
    await order.save();

    const populatedOrder = await Order.findById(order._id).populate('table');
    res.json(populatedOrder);
  } catch (err) {
    console.error('Error transitioning order status:', err);
    res.status(500).json({ message: 'Server Error changing order status.' });
  }
});

// @route   POST /api/orders/:id/pay
// @desc    Settle billing (Paid) and release table to "Available"
// @access  Public
router.post('/:id/pay', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    if (order.status === 'Paid') {
      return res.status(400).json({ message: 'Order has already been paid and closed.' });
    }

    // Update status to Paid
    order.status = 'Paid';
    await order.save();

    // Release table if Dine-In
    if (order.orderType === 'Dine-In' && order.table) {
      const table = await Table.findById(order.table);
      if (table) {
        table.status = 'Available';
        await table.save();
      }
    }

    const populatedOrder = await Order.findById(order._id).populate('table');
    res.json(populatedOrder);
  } catch (err) {
    console.error('Error settling payment:', err);
    res.status(500).json({ message: 'Server Error processing bill payment.' });
  }
});

module.exports = router;
