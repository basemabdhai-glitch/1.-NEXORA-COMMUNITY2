require("dotenv").config();
const express = require("express");
const http = require("http");
const session = require("express-session");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const isProduction = process.env.NODE_ENV === "production";
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

app.use(express.static(path.join(__dirname, "public")));

const messages = [];
const MAX_MESSAGES = 100;

function discordConfigured() {
  return Boolean(process.env.DISCORD_CLIENT_ID &&
    process.env.DISCORD_CLIENT_SECRET &&
    process.env.DISCORD_REDIRECT_URI);
}

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.get("/api/config", (_req, res) => {
  res.json({
    inviteUrl: process.env.DISCORD_INVITE_URL || "https://discord.com",
    discordConfigured: discordConfigured()
  });
});

app.get("/api/me", (req, res) => {
  res.json({ user: req.session.user || null });
});

app.get("/api/messages", (_req, res) => res.json(messages));

app.get("/auth/discord", (req, res) => {
  if (!discordConfigured()) {
    return res.status(503).send("Discord login is not configured yet. Add the Discord environment variables in Render.");
  }
  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    redirect_uri: process.env.DISCORD_REDIRECT_URI,
    response_type: "code",
    scope: "identify"
  });
  res.redirect(`https://discord.com/oauth2/authorize?${params}`);
});

app.get("/auth/discord/callback", async (req, res) => {
  const code = req.query.code;
  if (!code || !discordConfigured()) return res.redirect("/?login=failed");

  try {
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: process.env.DISCORD_REDIRECT_URI
      })
    });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) throw new Error("Token exchange failed");

    const userResponse = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const user = await userResponse.json();
    if (!userResponse.ok) throw new Error("Could not fetch Discord profile");

    req.session.user = {
      id: user.id,
      username: user.global_name || user.username,
      avatar: user.avatar
    };
    res.redirect("/");
  } catch (error) {
    console.error("Discord OAuth error:", error.message);
    res.redirect("/?login=failed");
  }
});

app.post("/auth/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

io.on("connection", (socket) => {
  socket.emit("chat:history", messages);
  socket.on("chat:send", (payload) => {
    const text = typeof payload?.text === "string" ? payload.text.trim().slice(0, 500) : "";
    const username = typeof payload?.username === "string" ? payload.username.trim().slice(0, 32) : "زائر";
    if (!text) return;
    const message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      username: username || "زائر",
      text,
      time: new Date().toISOString()
    };
    messages.push(message);
    if (messages.length > MAX_MESSAGES) messages.shift();
    io.emit("chat:new", message);
  });
});

const port = process.env.PORT || 3000;
server.listen(port, "0.0.0.0", () => {
  console.log(`NEXORA COMMUNITY running on port ${port}`);
});
