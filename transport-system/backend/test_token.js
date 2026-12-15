const jwt = require('jsonwebtoken');
require('dotenv').config({path: require('path').join(__dirname, '.env')});
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('/tmp/login4.json', 'utf8'));
const token = data.token;
console.log('Testing token:', token.substring(0, 50) + '...');
console.log('JWT_SECRET:', process.env.JWT_SECRET?.substring(0, 30));

// Test verification
try {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  console.log('Token valid:', decoded);
} catch (e) {
  console.log('Token error:', e.message);
}
