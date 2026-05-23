const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const { Inventory, MenuItem, Table, Reservation, Order, User, seedDatabase } = require('./models');
const jwt = require('jsonwebtoken');

const app = express();

// ==========================================
// MIDDLEWARES
// ==========================================
app.use(cors());
app.use(express.json());

// Authentication routes
app.post('/api/auth/signup', async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Name, email, and password are required.' });
  }
  try {
    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ message: 'User with this email already exists.' });
    }
    const user = await User.createUser(name, email, password, role || 'customer');
    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || 'devsecret', { expiresIn: '7d' });
    res.status(201).json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    console.error('Signup error:', err);
    res.status(500).json({ message: 'Server error during signup.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required.' });
  }
  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }
    const valid = user.validatePassword(password);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }
    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || 'devsecret', { expiresIn: '7d' });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Server error during login.' });
  }
});

// ==========================================
// 1. MENU ENDPOINTS
// ==========================================
app.get('/api/menu', async (req, res) => {
  try {
    const menuItems = await MenuItem.find().populate('ingredients.ingredient');
    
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

// ==========================================
// 2. TABLES ENDPOINTS
// ==========================================
app.get('/api/tables', async (req, res) => {
  try {
    const tables = await Table.find().sort({ number: 1 });
    res.json(tables);
  } catch (err) {
    console.error('Error fetching tables:', err);
    res.status(500).json({ message: 'Server Error fetching tables.' });
  }
});

app.get('/api/tables/availability', async (req, res) => {
  const { date, timeSlot } = req.query;

  if (!date || !timeSlot) {
    return res.status(400).json({ message: 'Please provide both date and timeSlot.' });
  }

  try {
    const activeReservations = await Reservation.find({
      date,
      timeSlot,
      status: { $in: ['Pending', 'Confirmed'] }
    });

    const reservedTableIds = activeReservations.map(r => r.table.toString());

    const availableTables = await Table.find({
      _id: { $nin: reservedTableIds }
    }).sort({ number: 1 });

    res.json(availableTables);
  } catch (err) {
    console.error('Error checking table availability:', err);
    res.status(500).json({ message: 'Server Error checking table availability.' });
  }
});

app.patch('/api/tables/:id', async (req, res) => {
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

// ==========================================
// 3. RESERVATIONS ENDPOINTS
// ==========================================
app.get('/api/reservations', async (req, res) => {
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

app.post('/api/reservations', async (req, res) => {
  const { customerName, customerEmail, customerPhone, tableId, date, timeSlot, guests } = req.body;

  if (!customerName || !customerEmail || !customerPhone || !tableId || !date || !timeSlot || !guests) {
    return res.status(400).json({ message: 'Please fill in all reservation fields.' });
  }

  try {
    const table = await Table.findById(tableId);
    if (!table) {
      return res.status(404).json({ message: 'Table not found.' });
    }

    if (table.capacity < guests) {
      return res.status(400).json({ 
        message: `Selected table only holds ${table.capacity} guests, but you requested ${guests}.` 
      });
    }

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

    const reservation = new Reservation({
      customerName,
      customerEmail,
      customerPhone,
      table: tableId,
      date,
      timeSlot,
      guests,
      status: 'Confirmed'
    });

    await reservation.save();

    const todayStr = new Date().toISOString().split('T')[0];
    if (date === todayStr) {
      table.status = 'Reserved';
      await table.save();
    }

    const populatedRes = await Reservation.findById(reservation._id).populate('table');
    res.status(201).json(populatedRes);
  } catch (err) {
    console.error('Error creating reservation:', err);
    res.status(500).json({ message: 'Server Error booking table.' });
  }
});

app.patch('/api/reservations/:id/status', async (req, res) => {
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

// ==========================================
// 4. ORDERS ENDPOINTS
// ==========================================
app.get('/api/orders', async (req, res) => {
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

app.post('/api/orders', async (req, res) => {
  const { orderType, tableId, items } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ message: 'Cannot place an empty order. Add some delicious food first!' });
  }

  try {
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

    const requiredIngredients = {};

    for (const orderedItem of items) {
      const menuItem = await MenuItem.findById(orderedItem.menuItemId).populate('ingredients.ingredient');
      if (!menuItem) {
        return res.status(404).json({ message: `Menu item ${orderedItem.name} not found.` });
      }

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

    if (insufficientStocks.length > 0) {
      return res.status(400).json({
        message: 'Insufficient ingredients in inventory to prepare this order.',
        details: insufficientStocks
      });
    }

    for (const key in requiredIngredients) {
      const item = requiredIngredients[key];
      await Inventory.findByIdAndUpdate(item.id, {
        $inc: { quantity: -item.amountNeeded }
      });
    }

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

app.patch('/api/orders/:id/status', async (req, res) => {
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

app.post('/api/orders/:id/pay', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    if (order.status === 'Paid') {
      return res.status(400).json({ message: 'Order has already been paid and closed.' });
    }

    order.status = 'Paid';
    await order.save();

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

// ==========================================
// 5. INVENTORY ENDPOINTS
// ==========================================
app.get('/api/inventory', async (req, res) => {
  try {
    const stock = await Inventory.find().sort({ name: 1 });
    res.json(stock);
  } catch (err) {
    console.error('Error fetching inventory:', err);
    res.status(500).json({ message: 'Server Error fetching inventory.' });
  }
});

app.put('/api/inventory/:id', async (req, res) => {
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

app.get('/api/inventory/alerts', async (req, res) => {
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

// ==========================================
// 6. REPORTS & ANALYTICS ENDPOINTS
// ==========================================
app.get('/api/reports/sales', async (req, res) => {
  try {
    const paidOrders = await Order.find({ status: 'Paid' });

    const totalRevenue = paidOrders.reduce((sum, order) => sum + order.totalAmount, 0);
    const orderCount = paidOrders.length;
    const averageOrderValue = orderCount > 0 ? (totalRevenue / orderCount) : 0;

    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      last7Days.push({ date: dateStr, revenue: 0, count: 0 });
    }

    paidOrders.forEach(order => {
      const orderDateStr = order.timestamp.toISOString().split('T')[0];
      const dayBucket = last7Days.find(d => d.date === orderDateStr);
      if (dayBucket) {
        dayBucket.revenue += order.totalAmount;
        dayBucket.count += 1;
      }
    });

    last7Days.forEach(day => {
      day.revenue = parseFloat(day.revenue.toFixed(2));
    });

    res.json({
      totalRevenue: parseFloat(totalRevenue.toFixed(2)),
      orderCount,
      averageOrderValue: parseFloat(averageOrderValue.toFixed(2)),
      last7DaysTrend: last7Days
    });
  } catch (err) {
    console.error('Error generating sales reports:', err);
    res.status(500).json({ message: 'Server Error generating sales reports.' });
  }
});

app.get('/api/reports/popular-items', async (req, res) => {
  try {
    const popularItems = await Order.aggregate([
      { $match: { status: { $in: ['Paid', 'Served', 'Ready', 'Cooking', 'Pending'] } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.name',
          quantitySold: { $sum: '$items.quantity' },
          totalSales: { $sum: { $multiply: ['$items.quantity', '$items.price'] } }
        }
      },
      { $sort: { quantitySold: -1 } },
      { $limit: 5 }
    ]);

    const formatted = popularItems.map(item => ({
      name: item._id,
      quantitySold: item.quantitySold,
      totalSales: parseFloat(item.totalSales.toFixed(2))
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Error generating popular items list:', err);
    res.status(500).json({ message: 'Server Error generating metrics.' });
  }
});

// ==========================================
// SERVE FRONTEND STATIC ASSETS
// ==========================================
app.use(express.static(path.join(__dirname, '../frontend')));

// Catch-all route to serve the SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// ==========================================
// DATABASE CONNECTION & SERVER START
// ==========================================
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://premdeepkumargupta_db_user:Prem123@cluster0.nuyza8g.mongodb.net/?appName=Cluster0';
const PORT = process.env.PORT || 4000;

// Start server listening first (Critical for Render/Heroku health check ports)
app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🚀 RESTAURANT MANAGEMENT SYSTEM IS LIVE!`);
  console.log(`🌐 Server running at: http://localhost:${PORT}`);
  console.log(`==================================================`);
  
  // Initialize Database Connection asynchronously
  console.log('Connecting to MongoDB...');
  mongoose.connect(MONGO_URI)
    .then(async () => {
      console.log('MongoDB successfully connected.');
      
      // Run the automatic seeder if the database is empty
      await seedDatabase();
    })
    .catch(err => {
      console.error('CRITICAL: MongoDB connection failed!', err);
      console.log('\n==================================================');
      console.log('💡 TIP: Please make sure MongoDB is installed and running on your system!');
      console.log('Or verify the MONGO_URI in your .env file or Render environment variables.');
      console.log('==================================================\n');
    });
});
