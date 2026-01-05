import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// JWT Secret
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-here';

// File-based storage untuk persistensi data
const dataDir = path.join(process.cwd(), 'data');
const usersFile = path.join(dataDir, 'users.json');
const transactionsFile = path.join(dataDir, 'transactions.json');

// Buat folder data jika belum ada
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Helper functions untuk file operations
const loadData = (filename) => {
  try {
    if (fs.existsSync(filename)) {
      const data = fs.readFileSync(filename, 'utf8');
      return JSON.parse(data);
    }
    return [];
  } catch (error) {
    console.error(`Error loading ${filename}:`, error);
    return [];
  }
};

const saveData = (filename, data) => {
  try {
    fs.writeFileSync(filename, JSON.stringify(data, null, 2));
  } catch (error) {
    console.error(`Error saving ${filename}:`, error);
  }
};

// Load data dari file saat server start
let users = loadData(usersFile);
let transactions = loadData(transactionsFile);

// Helper function untuk generate ID
const generateId = () => Date.now().toString();

// Middleware untuk verifikasi JWT
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid token' });
    }
    req.user = user;
    next();
  });
};

// AUTH ENDPOINTS
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Validasi
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    // Cek user sudah ada
    const existingUser = users.find(u => u.email === email);
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const user = {
      id: generateId(),
      name,
      email,
      password: hashedPassword,
      role: 'Mahasiswa',
      createdAt: new Date().toISOString()
    };

    users.push(user);
    saveData(usersFile, users);

    // Generate token
    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.status(201).json({
      message: 'User registered successfully',
      user: { id: user.id, name, email, role: user.role },
      token
    });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validasi
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Cari user
    const user = users.find(u => u.email === email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Generate token
    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      message: 'Login successful',
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      token
    });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// TRANSACTION ENDPOINTS
app.get('/api/transactions', authenticateToken, (req, res) => {
  try {
    const userTransactions = transactions.filter(t => t.userId === req.user.id);
    res.json(userTransactions);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/transactions', authenticateToken, (req, res) => {
  try {
    const { type, amount, category, date, notes } = req.body;

    // Validasi
    if (!type || !amount || !category || !date) {
      return res.status(400).json({ error: 'Type, amount, category, and date are required' });
    }

    const transaction = {
      id: generateId(),
      userId: req.user.id,
      type,
      amount: parseFloat(amount),
      category,
      date,
      notes: notes || '',
      createdAt: new Date().toISOString()
    };

    transactions.push(transaction);
    saveData(transactionsFile, transactions);
    res.status(201).json(transaction);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.put('/api/transactions/:id', authenticateToken, (req, res) => {
  try {
    const { id } = req.params;
    const { type, amount, category, date, notes } = req.body;

    const transactionIndex = transactions.findIndex(
      t => t.id === id && t.userId === req.user.id
    );

    if (transactionIndex === -1) {
      return res.status(404).json({ error: 'Transaction not found' });
    }

    // Update transaction
    transactions[transactionIndex] = {
      ...transactions[transactionIndex],
      type,
      amount: parseFloat(amount),
      category,
      date,
      notes: notes || '',
      updatedAt: new Date().toISOString()
    };

    saveData(transactionsFile, transactions);

    res.json(transactions[transactionIndex]);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.delete('/api/transactions/:id', authenticateToken, (req, res) => {
  try {
    const { id } = req.params;

    const transactionIndex = transactions.findIndex(
      t => t.id === id && t.userId === req.user.id
    );

    if (transactionIndex === -1) {
      return res.status(404).json({ error: 'Transaction not found' });
    }

    transactions.splice(transactionIndex, 1);
    saveData(transactionsFile, transactions);
    res.json({ message: 'Transaction deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Dashboard statistics
app.get('/api/dashboard/stats', authenticateToken, (req, res) => {
  try {
    const userTransactions = transactions.filter(t => t.userId === req.user.id);
    
    const totalIncome = userTransactions
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);
    
    const totalExpense = userTransactions
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + Math.abs(t.amount), 0);
    
    const balance = totalIncome - totalExpense;

    res.json({
      totalIncome,
      totalExpense,
      balance,
      transactionCount: userTransactions.length
    });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
