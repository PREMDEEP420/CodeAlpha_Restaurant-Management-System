const mongoose = require('mongoose');

// ==========================================
// 1. INVENTORY SCHEMA (Ingredients / Stock)
// ==========================================
const inventorySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  quantity: { type: Number, required: true, default: 0 },
  unit: { type: String, required: true }, // "pcs", "grams", "ml"
  reorderLevel: { type: Number, required: true, default: 10 }
});

// ==========================================
// 2. MENU ITEM SCHEMA (Dishes & Recipes)
// ==========================================
const menuItemSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  description: { type: String, required: true },
  price: { type: Number, required: true },
  category: { type: String, required: true }, // "Mains", "Starters", "Drinks", "Desserts"
  image: { type: String, default: "" }, // Base64 or local path
  ingredients: [{
    ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Inventory', required: true },
    amount: { type: Number, required: true } // amount consumed per order
  }]
});

// ==========================================
// 3. TABLE SCHEMA (Restaurant Floor Map)
// ==========================================
const tableSchema = new mongoose.Schema({
  number: { type: String, required: true, unique: true }, // e.g. "Table 1"
  capacity: { type: Number, required: true },
  status: { 
    type: String, 
    enum: ['Available', 'Occupied', 'Reserved'], 
    default: 'Available' 
  }
});

// ==========================================
// 4. RESERVATION SCHEMA (Future Bookings)
// ==========================================
const reservationSchema = new mongoose.Schema({
  customerName: { type: String, required: true },
  customerEmail: { type: String, required: true },
  customerPhone: { type: String, required: true },
  table: { type: mongoose.Schema.Types.ObjectId, ref: 'Table', required: true },
  date: { type: String, required: true }, // YYYY-MM-DD
  timeSlot: { type: String, required: true }, // HH:MM (e.g. "18:00")
  guests: { type: Number, required: true },
  status: { 
    type: String, 
    enum: ['Pending', 'Confirmed', 'Completed', 'Cancelled'], 
    default: 'Pending' 
  }
}, { timestamps: true });

// ==========================================
// 5. ORDER SCHEMA (Kitchen POS Pipeline)
// ==========================================
const orderSchema = new mongoose.Schema({
  orderType: { type: String, enum: ['Dine-In', 'Takeaway'], default: 'Dine-In' },
  table: { type: mongoose.Schema.Types.ObjectId, ref: 'Table', required: false },
  status: { 
    type: String, 
    enum: ['Pending', 'Cooking', 'Ready', 'Served', 'Paid', 'Cancelled'], 
    default: 'Pending' 
  },
  items: [{
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: 'MenuItem', required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true },
    price: { type: Number, required: true }
  }],
  totalAmount: { type: Number, required: true },
  timestamp: { type: Date, default: Date.now }
});

const Inventory = mongoose.model('Inventory', inventorySchema);
const MenuItem = mongoose.model('MenuItem', menuItemSchema);
const Table = mongoose.model('Table', tableSchema);
const Reservation = mongoose.model('Reservation', reservationSchema);
const Order = mongoose.model('Order', orderSchema);

// ==========================================
// 6. USER SCHEMA (Authentication)
// ==========================================
const crypto = require('crypto');
const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  role: { type: String, enum: ['admin', 'staff', 'customer'], default: 'customer' },
  passwordHash: { type: String, required: true },
  salt: { type: String, required: true }
});

userSchema.methods.validatePassword = function (password) {
  const hash = crypto.pbkdf2Sync(password, this.salt, 100000, 64, 'sha512').toString('hex');
  return this.passwordHash === hash;
};

userSchema.statics.createUser = async function (name, email, password, role = 'customer') {
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  const user = new this({ name, email, role, passwordHash, salt });
  return await user.save();
};

const User = mongoose.model('User', userSchema);

// ==========================================
// AUTOMATIC DATABASE SEEDER
// ==========================================
async function seedDatabase() {
  try {
    // 1. Seed Inventory
    const inventoryCount = await Inventory.countDocuments();
    if (inventoryCount > 0) {
      console.log('Database already has inventory. Skipping seed.');
      return;
    }

    console.log('Seeding initial restaurant data...');

    const ingredients = [
      { name: 'Beef Patty', quantity: 50, unit: 'pcs', reorderLevel: 10 },
      { name: 'Cheddar Cheese', quantity: 100, unit: 'slices', reorderLevel: 20 },
      { name: 'Burger Bun', quantity: 60, unit: 'pcs', reorderLevel: 15 },
      { name: 'Tomato', quantity: 2000, unit: 'grams', reorderLevel: 500 },
      { name: 'Lettuce', quantity: 1500, unit: 'grams', reorderLevel: 300 },
      { name: 'Chicken Breast', quantity: 40, unit: 'pcs', reorderLevel: 10 },
      { name: 'Pasta', quantity: 5000, unit: 'grams', reorderLevel: 1000 },
      { name: 'Marinara Sauce', quantity: 3000, unit: 'ml', reorderLevel: 800 },
      { name: 'Salmon Fillet', quantity: 20, unit: 'pcs', reorderLevel: 5 },
      { name: 'Asparagus', quantity: 2000, unit: 'grams', reorderLevel: 500 },
      { name: 'Espresso Beans', quantity: 3000, unit: 'grams', reorderLevel: 1000 },
      { name: 'Milk', quantity: 10000, unit: 'ml', reorderLevel: 2000 },
      { name: 'Chocolate Cake Slice', quantity: 15, unit: 'pcs', reorderLevel: 4 }
    ];

    const insertedIngredients = await Inventory.insertMany(ingredients);
    console.log(`Seeded ${insertedIngredients.length} ingredients.`);

    // Map ingredients by name to easily find IDs
    const ingMap = {};
    insertedIngredients.forEach(ing => {
      ingMap[ing.name] = ing._id;
    });

    // 2. Seed Menu Items linked to Inventory
    const menuItems = [
      {
        name: 'Classic Cheeseburger',
        description: 'Premium grilled wagyu beef patty with double cheddar cheese, lettuce, tomato on a brioche bun.',
        price: 12.99,
        category: 'Mains',
        image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80',
        ingredients: [
          { ingredient: ingMap['Beef Patty'], amount: 1 },
          { ingredient: ingMap['Cheddar Cheese'], amount: 2 },
          { ingredient: ingMap['Burger Bun'], amount: 1 },
          { ingredient: ingMap['Tomato'], amount: 20 },
          { ingredient: ingMap['Lettuce'], amount: 15 }
        ]
      },
      {
        name: 'Crispy Chicken Burger',
        description: 'Tender, double-breaded chicken breast with melted cheddar cheese, fresh tomato, and romaine lettuce.',
        price: 11.99,
        category: 'Mains',
        image: 'https://images.unsplash.com/photo-1625813506062-0aeb1d7a094b?auto=format&fit=crop&w=600&q=80',
        ingredients: [
          { ingredient: ingMap['Chicken Breast'], amount: 1 },
          { ingredient: ingMap['Cheddar Cheese'], amount: 1 },
          { ingredient: ingMap['Burger Bun'], amount: 1 },
          { ingredient: ingMap['Tomato'], amount: 20 },
          { ingredient: ingMap['Lettuce'], amount: 15 }
        ]
      },
      {
        name: 'Tuscan Tomato Pasta',
        description: 'Al dente penne pasta tossed in a rich marinara sauce with vine-ripened tomatoes, fresh basil, and virgin olive oil.',
        price: 14.99,
        category: 'Mains',
        image: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80',
        ingredients: [
          { ingredient: ingMap['Pasta'], amount: 150 },
          { ingredient: ingMap['Marinara Sauce'], amount: 100 },
          { ingredient: ingMap['Tomato'], amount: 30 }
        ]
      },
      {
        name: 'Grilled Salmon & Asparagus',
        description: 'Atlantic salmon fillet grilled to perfection, served with lemon butter and a side of fresh asparagus.',
        price: 22.99,
        category: 'Mains',
        image: 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=600&q=80',
        ingredients: [
          { ingredient: ingMap['Salmon Fillet'], amount: 1 },
          { ingredient: ingMap['Asparagus'], amount: 150 }
        ]
      },
      {
        name: 'Rich Chocolate Fudge Cake',
        description: 'Decadent multi-layered warm chocolate cake slathered in smooth chocolate fudge frosting.',
        price: 6.99,
        category: 'Desserts',
        image: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=600&q=80',
        ingredients: [
          { ingredient: ingMap['Chocolate Cake Slice'], amount: 1 }
        ]
      },
      {
        name: 'Iced Caffe Latte',
        description: 'Freshly extracted double espresso poured over ice and chilled whole milk.',
        price: 4.99,
        category: 'Drinks',
        image: 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=600&q=80',
        ingredients: [
          { ingredient: ingMap['Espresso Beans'], amount: 30 },
          { ingredient: ingMap['Milk'], amount: 200 }
        ]
      }
    ];

    const insertedMenu = await MenuItem.insertMany(menuItems);
    console.log(`Seeded ${insertedMenu.length} menu items.`);

    // 3. Seed Tables
    const tables = [
      { number: 'Table 1', capacity: 2, status: 'Available' },
      { number: 'Table 2', capacity: 4, status: 'Available' },
      { number: 'Table 3', capacity: 4, status: 'Available' },
      { number: 'Table 4', capacity: 6, status: 'Available' },
      { number: 'Table 5', capacity: 2, status: 'Available' },
      { number: 'Table 6', capacity: 8, status: 'Available' }
    ];

    const insertedTables = await Table.insertMany(tables);
    console.log(`Seeded ${insertedTables.length} tables.`);

    // 4. Seed some initial historical Orders to make the Analytics chart look amazing!
    const table1Id = insertedTables.find(t => t.number === 'Table 1')._id;
    const table2Id = insertedTables.find(t => t.number === 'Table 2')._id;

    const burgerItem = insertedMenu.find(m => m.name === 'Classic Cheeseburger');
    const pastaItem = insertedMenu.find(m => m.name === 'Tuscan Tomato Pasta');
    const latteItem = insertedMenu.find(m => m.name === 'Iced Caffe Latte');
    const cakeItem = insertedMenu.find(m => m.name === 'Rich Chocolate Fudge Cake');

    const historicalOrders = [
      {
        orderType: 'Dine-In',
        table: table1Id,
        status: 'Paid',
        items: [
          { menuItem: burgerItem._id, name: burgerItem.name, quantity: 2, price: burgerItem.price },
          { menuItem: latteItem._id, name: latteItem.name, quantity: 2, price: latteItem.price }
        ],
        totalAmount: (burgerItem.price * 2) + (latteItem.price * 2),
        timestamp: new Date(Date.now() - 2 * 3600 * 1000) // 2 hours ago
      },
      {
        orderType: 'Dine-In',
        table: table2Id,
        status: 'Paid',
        items: [
          { menuItem: pastaItem._id, name: pastaItem.name, quantity: 1, price: pastaItem.price },
          { menuItem: cakeItem._id, name: cakeItem.name, quantity: 1, price: cakeItem.price }
        ],
        totalAmount: pastaItem.price + cakeItem.price,
        timestamp: new Date(Date.now() - 5 * 3600 * 1000) // 5 hours ago
      },
      {
        orderType: 'Takeaway',
        status: 'Paid',
        items: [
          { menuItem: burgerItem._id, name: burgerItem.name, quantity: 1, price: burgerItem.price }
        ],
        totalAmount: burgerItem.price,
        timestamp: new Date(Date.now() - 24 * 3600 * 1000) // 1 day ago
      }
    ];

      await Order.insertMany(historicalOrders);
      console.log('Seeded initial orders history.');

      // Seed default users if not present
      const existingUsers = await User.countDocuments();
      if (existingUsers === 0) {
        await Promise.all([
          User.createUser('Admin User', 'admin@restaurant.com', 'AdminPass123', 'admin'),
          User.createUser('Staff User', 'staff@restaurant.com', 'StaffPass123', 'staff'),
          User.createUser('Customer User', 'customer@restaurant.com', 'CustomerPass123', 'customer')
        ]);
        console.log('Seeded default user accounts.');
      } else {
        console.log('User accounts already exist. Skipping user seed.');
      }

      console.log('Database seeding successfully finished!');
  } catch (error) {
    console.error('Error seeding database:', error);
  }
}

module.exports = {
  Inventory,
  MenuItem,
  Table,
  Reservation,
  Order,
  User,
  seedDatabase
};
