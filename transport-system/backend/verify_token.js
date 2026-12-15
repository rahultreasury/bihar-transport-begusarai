const jwt = require('jsonwebtoken');
require('dotenv').config({path: require('path').join(__dirname, '.env')});
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('/tmp/login_response.json', 'utf8'));
const token = data.token;
console.log('Token length:', token.length);
console.log('Parts:', token.split('.').length);
try {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  console.log('Token valid:', decoded);
} catch (e) {
  console.log('Token error:', e.message);
}
