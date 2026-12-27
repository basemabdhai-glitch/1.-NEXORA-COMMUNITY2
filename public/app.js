const $ = (selector) => document.querySelector(selector);
const messagesEl = $("#messages");
const form = $("#chatForm");
const messageInput = $("#messageInput");
const usernameInput = $("#username");

$("#year").textContent = new Date().getFullYear();

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function renderMessage(message) {
  const empty = messagesEl.querySelector(".empty");
  if (empty) empty.remove();
  const item = document.createElement("div");
  item.className = "message";
  const date = new Date(message.time);
  item.innerHTML = `<strong>${escapeHTML(message.username)}</strong><time>${date.toLocaleTimeString("ar", {hour:"2-digit", minute:"2-digit"})}</time><p>${escapeHTML(message.text)}</p>`;
  messagesEl.appendChild(item);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

async function init() {
  try {
    const config = await fetch("/api/config").then(r => r.json());
    $("#joinBtn").href = config.inviteUrl;
    $("#supportBtn").href = config.inviteUrl;
    if (!config.discordConfigured) {
      $("#loginBtn").addEventListener("click", (event) => {
        event.preventDefault();
        alert("تسجيل الدخول عبر Discord يحتاج إعداد مفاتيح التطبيق في Render أولاً.");
      });
    }
  } catch (error) {
    console.error("Config error:", error);
  }

  try {
    const history = await fetch("/api/messages").then(r => r.json());
    messagesEl.innerHTML = "";
    if (!history.length) messagesEl.innerHTML = '<p class="empty">لا توجد رسائل بعد. كن أول من يبدأ الحديث!</p>';
    history.forEach(renderMessage);
  } catch (error) {
    messagesEl.innerHTML = '<p class="empty">تعذر تحميل الرسائل حالياً.</p>';
  }
}

const socket = io();
socket.on("chat:history", (history) => {
  messagesEl.innerHTML = "";
  if (!history.length) messagesEl.innerHTML = '<p class="empty">لا توجد رسائل بعد. كن أول من يبدأ الحديث!</p>';
  history.forEach(renderMessage);
});
socket.on("chat:new", renderMessage);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!text) return;
  socket.emit("chat:send", {
    username: usernameInput.value.trim() || "زائر",
    text
  });
  messageInput.value = "";
  messageInput.focus();
});

init();
