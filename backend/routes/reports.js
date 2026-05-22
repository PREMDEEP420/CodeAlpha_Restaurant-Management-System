const express = require('express');
const router = express.Router();
const { Order } = require('../models');

// @route   GET /api/reports/sales
// @desc    Get aggregate sales statistics (Total sales, Average order, Last 7 days trend)
// @access  Public
router.get('/sales', async (req, res) => {
  try {
    // 1. Fetch only paid orders for accounting
    const paidOrders = await Order.find({ status: 'Paid' });

    const totalRevenue = paidOrders.reduce((sum, order) => sum + order.totalAmount, 0);
    const orderCount = paidOrders.length;
    const averageOrderValue = orderCount > 0 ? (totalRevenue / orderCount) : 0;

    // 2. Generate daily sales breakdown for the last 7 days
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

    // Round values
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

// @route   GET /api/reports/popular-items
// @desc    Get menu items ranked by quantities ordered
// @access  Public
router.get('/popular-items', async (req, res) => {
  try {
    // Aggregation pipeline to group and sum quantities of ordered items
    const popularItems = await Order.aggregate([
      // Only include paid or served orders
      { $match: { status: { $in: ['Paid', 'Served', 'Ready', 'Cooking', 'Pending'] } } },
      // Unwind items array
      { $unwind: '$items' },
      // Group by menu item name
      {
        $group: {
          _id: '$items.name',
          quantitySold: { $sum: '$items.quantity' },
          totalSales: { $sum: { $multiply: ['$items.quantity', '$items.price'] } }
        }
      },
      // Sort by quantitySold descending
      { $sort: { quantitySold: -1 } },
      // Limit to top 5
      { $limit: 5 }
    ]);

    // Format output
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

module.exports = router;
