require('dotenv').config({path: require('path').join(__dirname, '.env')});
console.log('[DEBUG] JWT_SECRET at startup:', process.env.JWT_SECRET?.substring(0, 30));
console.log('[DEBUG] MANUAL_ORDER_SYSTEM_USER_ID:', process.env.MANUAL_ORDER_SYSTEM_USER_ID);
require('./server.js');
