const jwt = require('jsonwebtoken');

function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing token' });
  }
  try {
    req.user = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

function requirePro(req, res, next) {
  if (req.user?.tier !== 'pro' && req.user?.tier !== 'admin') {
    return res.status(403).json({ error: 'Pro subscription required' });
  }
  next();
}

module.exports = { authenticate, requirePro };
