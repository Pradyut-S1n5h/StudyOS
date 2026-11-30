import os

out = "/data/user/0/com.vscodroid/files/home/StudyOS/server.ts"

# Read the existing server.ts
with open(out, "r") as f:
    content = f.read()

# The new code to append - authentication and API routes
auth_code = """

// ===== PASSWORD HELPERS =====
const SALT_ROUNDS = 12;

async function hashPassword(password) {
  return await bcrypt.hash(password, SALT_ROUNDS);
}

async function comparePasswords(password, hash) {
  return await bcrypt.compare(password, hash);
}

// ===== JWT HELPERS =====
const jwtSecret = Buffer.from(process.env.JWT_SECRET || "studyos-jwt-secret-change-in-production", "base64");

function signJwt(payload) {
  return jwt.sign(payload, jwtSecret, { expiresIn: "24h" });
}

function verifyJwt(token) {
  try {
    return jwt.verify(token, jwtSecret);
  } catch {
    return null;
  }
}

// ===== AUTHENTICATION MIDDLEWARE =====

function authenticateToken(req, res, next) {
  const cookie = req.cookies["studyos_session"];
  if (!cookie) {
    return res.status(401).json({ error: "Unauthorized - no session cookie" });
  }
  const payload = verifyJwt(cookie);
  if (!payload) {
    return res.status(401).json({ error: "Unauthorized - invalid session cookie" });
  }
  (req as any).user = { id: payload.userId, email: payload.email, isDemo: payload.isDemo };
  next();
}

function requireAuth(req, res, next) {
  if (!(req as any).user) {
    return res.status(401).json({ error: "Authentication required" });
  }
  next();
}
"""

# Append the new code
with open(out, "w") as f:
    f.write(content + auth_code)

print("Added authentication code, new length:", len(content + auth_code))