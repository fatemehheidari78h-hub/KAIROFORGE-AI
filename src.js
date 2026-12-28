const app = document.querySelector('#app');
const configuredApiUrl = localStorage.getItem('kf_api_url') || import.meta.env.VITE_API_URL || '';
let apiBase = configuredApiUrl.replace(/\/$/, '');
let token = localStorage.getItem('kf_token') || '';
let me = null;
let page = 'home';
let conversations = [];

const tools = [
  ['💬', 'محادثة Gemini', 'chat'],
  ['🖊️', 'الكتابة وإعادة الصياغة', 'writing'],
  ['🌍', 'الترجمة', 'translate'],
  ['📄', 'تلخيص النصوص', 'summarize'],
  ['💻', 'مساعد البرمجة', 'code'],
  ['🎓', 'مدرستي الذكية', 'study']
];

async function api(path, body, method = 'POST') {
  let response;
  try {
    response = await fetch(apiBase + '/api/' + path, {
      method,
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {})
      },
      ...(body && method !== 'GET' ? { body: JSON.stringify(body) } : {})
    });
  } catch (error) {
    throw new Error('لا يمكن الاتصال بالسيرفر. تحقق أن الهاتف على نفس الشبكة وأن عنوان الخادم يعمل. (' + (error?.message || 'Network error') + ')');
  }
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) throw new Error('استجابة الخادم ليست JSON. تحقق من رابط الـ API.');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'حدث خطأ');
  return data;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function shell(content) {
  app.innerHTML = `<div class="app">
    <header class="top"><div class="brand">♛ KAIROFORGE <b>AI</b></div><div class="userpill">⭐ ${me?.points ?? 0} · ${escapeHtml(me?.name || 'حسابي')}</div></header>
    <div class="layout">
      <aside class="side">
        ${[['home','⌂ الرئيسية'],['chat','✦ Gemini'],['tools','▦ الأدوات'],['chats','◷ المحادثات'],['account','♙ حسابي'], ...(me?.role === 'developer' ? [['admin','⚙ لوحة المطور']] : [])].map(([id,label]) => `<button class="nav ${page === id ? 'active' : ''}" onclick="go('${id}')">${label}</button>`).join('')}
        ${me?.role === 'guest' ? '<button class="nav" onclick="auth()">↪ تسجيل الدخول / إنشاء حساب</button>' : '<button class="nav" onclick="logout()">↪ تسجيل الخروج</button>'}
      </aside>
      <main class="main">${content}</main>
    </div>
    <div class="footer">KAIROFORGE AI ULTRA • منصة الذكاء الاصطناعي والتعلّم</div>
  </div>`;
}

function home() {
  page = 'home';
  shell(`<section class="dashboard">
    <div class="dash-welcome">
      <button class="icon-btn">☰</button>
      <div class="profile-chip"><span>${escapeHtml(me.name?.[0] || 'ض')}</span><div><small>مرحباً</small><b>${escapeHtml(me.name || 'ضيف')}</b></div></div>
    </div>
    <div class="smart-hero">
      <span class="hero-kicker">مساعدك الذكي</span>
      <h1>مساعدة ذكية<br>في لحظاتك</h1>
      <p>اكتب، حلل، ترجم، أو أنشئ أفكارك خلال ثوانٍ.</p>
      <button class="btn hero-start" onclick="go('chat')">ابدأ محادثة <span>←</span></button>
    </div>
    <h2 class="dash-title">ماذا تريد أن تنشئ؟</h2>
    <div class="action-grid">
      <button class="action-card purple" onclick="openTool('writing')"><span class="action-icon">✦</span><b>إنشاء صورة</b><small>تصميم بصري ذكي</small></button>
      <button class="action-card blue" onclick="openTool('chat')"><span class="action-icon">💬</span><b>محادثة ذكية</b><small>اسأل Gemini</small></button>
      <button class="action-card cyan" onclick="openTool('writing')"><span class="action-icon">▦</span><b>إنشاء مستند</b><small>كتابة وتنظيم</small></button>
      <button class="action-card pink" onclick="openTool('summarize')"><span class="action-icon">📄</span><b>تلخيص محتوى</b><small>استخراج النقاط</small></button>
      <button class="action-card gold" onclick="openTool('code')"><span class="action-icon">‹/›</span><b>مساعد البرمجة</b><small>كتابة وإصلاح</small></button>
      <button class="action-card green" onclick="openTool('translate')"><span class="action-icon">A文</span><b>ترجمة ذكية</b><small>عربي وإنجليزي</small></button>
    </div>
    <div class="recent-head"><h2 class="dash-title">المحادثات الحديثة</h2><button onclick="go('chats')">عرض الكل</button></div>
    <button class="recent-card" onclick="go('chat')"><span class="recent-icon">💬</span><div><b>محادثة جديدة</b><small>ابدأ سؤالاً جديداً الآن</small></div><span>›</span></button>
  </section>`);
}

function auth() {
  app.innerHTML = `<div class="authwrap"><div class="authbox"><div class="brand">♛ KAIROFORGE <b>AI</b></div><h1>مرحباً بك في عالم الذكاء</h1><p class="muted">سجّل دخولك أو أنشئ حساباً جديداً</p>
    <input id="apiUrl" class="input" type="url" placeholder="رابط السيرفر، مثال: http://192.168.1.20:3000" value="${escapeHtml(localStorage.getItem('kf_api_url') || '')}">
    <input id="name" class="input" placeholder="الاسم (للتسجيل الجديد)" autocomplete="name">
    <input id="email" class="input" type="email" placeholder="البريد الإلكتروني" autocomplete="email">
    <input id="password" class="input" type="password" placeholder="كلمة المرور" autocomplete="current-password">
    <div class="row"><button class="btn" onclick="authAction('register')">إنشاء حساب</button><button class="btn alt" onclick="authAction('login')">تسجيل الدخول</button></div>
    <div class="row"><button class="btn alt" style="flex:1" onclick="testServer()">اختبار الاتصال</button><button class="btn alt" style="flex:1" onclick="forgotPassword()">استعادة كلمة المرور</button></div>
    <p id="msg" class="notice"></p></div></div>`;
}

async function authAction(action) {
  try {
    saveApiUrl();
  } catch (error) {
    document.querySelector('#msg').textContent = error.message;
    return;
  }
  const body = { name: document.querySelector('#name').value, email: document.querySelector('#email').value, password: document.querySelector('#password').value };
  try {
    const data = await api('auth/' + action, body);
    token = data.token;
    localStorage.setItem('kf_token', token);
    me = data.user;
    home();
  } catch (error) {
    document.querySelector('#msg').textContent = error.message;
  }
}

function saveApiUrl() {
  const input = document.querySelector('#apiUrl');
  const value = input?.value.trim().replace(/\/$/, '') || '';
  if (value) {
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
    } catch {
      document.querySelector('#msg').textContent = 'رابط السيرفر يجب أن يبدأ بـ http:// أو https://';
      throw new Error('invalid API URL');
    }
    localStorage.setItem('kf_api_url', value);
  } else {
    localStorage.removeItem('kf_api_url');
  }
  apiBase = value;
}

async function testServer() {
  try {
    saveApiUrl();
  } catch (error) {
    document.querySelector('#msg').textContent = error.message;
    return;
  }
  try {
    const data = await api('health', null, 'GET');
    document.querySelector('#msg').textContent = data.ok ? 'الاتصال بالسيرفر ناجح.' : 'السيرفر متاح لكنه أعاد حالة غير متوقعة.';
  } catch (error) {
    document.querySelector('#msg').textContent = error.message;
  }
}

async function forgotPassword() {
  try {
    saveApiUrl();
  } catch (error) {
    document.querySelector('#msg').textContent = error.message;
    return;
  }
  const email = document.querySelector('#email').value;
  try {
    await api('auth/forgot-password', { email });
    document.querySelector('#msg').textContent = 'إذا كان مزود البريد مفعلاً، ستصل تعليمات الاستعادة إلى بريدك.';
  } catch (error) {
    document.querySelector('#msg').textContent = error.message;
  }
}

async function logout() {
  try { await api('auth/logout', {}, 'POST'); } catch {}
  localStorage.removeItem('kf_token');
  token = '';
  me = null;
  auth();
}

function openTool(mode) {
  if (mode === 'chat') return chat();
  chat(false, mode);
}

function chat(study = false, mode = study ? 'study' : 'chat') {
  page = mode === 'study' ? 'study' : 'chat';
  const title = tools.find((item) => item[2] === mode)?.[1] || 'محادثة Gemini';
  shell(`<div class="panel"><h2>✦ ${escapeHtml(title)}</h2>
    ${mode === 'study' ? `<div class="row"><input id="subject" class="input" placeholder="المادة"><select id="level" class="input"><option>ابتدائي</option><option>متوسط</option><option>ثانوي</option><option>جامعي</option></select></div>` : ''}
    <label class="filelabel">📎 إرفاق صورة أو PDF (حتى 8 ميغابايت)<input id="questionFile" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" hidden></label>
    <div id="chatlog" class="chatlog"><div class="bubble ai">أهلاً! كيف أقدر أساعدك؟</div></div>
    <textarea id="prompt" placeholder="اكتب طلبك هنا..."></textarea>
    <button class="btn" onclick="sendPrompt('${mode}')">إرسال ←</button><p class="notice">يخصم طلب واحد نقطة واحدة من الرصيد.</p></div>`);
}

async function sendPrompt(mode) {
  if (me?.role === 'guest') {
    const log = document.querySelector('#chatlog');
    log.innerHTML += '<div class="bubble ai">للاستخدام الحقيقي لخدمة Gemini يلزم تسجيل حساب. يمكنك إنشاء حساب من قائمة جانبية.</div>';
    document.querySelector('#prompt').value = '';
    return;
  }
  const prompt = document.querySelector('#prompt').value.trim();
  if (!prompt) return;
  const fileInput = document.querySelector('#questionFile');
  let attachment = null;
  if (fileInput?.files?.[0]) {
    const file = fileInput.files[0];
    if (file.size > 8 * 1024 * 1024) {
      alert('حجم الملف يتجاوز 8 ميغابايت.');
      return;
    }
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    attachment = { mimeType: file.type, data };
  }
  const log = document.querySelector('#chatlog');
  log.innerHTML += `<div class="bubble me">${escapeHtml(prompt)}</div><div class="bubble ai" id="wait">جاري التفكير...</div>`;
  document.querySelector('#prompt').value = '';
  try {
    const data = await api('ai/chat', {
      prompt, mode,
      subject: document.querySelector('#subject')?.value || '',
      level: document.querySelector('#level')?.value || '',
      attachment
    });
    document.querySelector('#wait').textContent = data.text;
    me = data.user;
    log.scrollTop = log.scrollHeight;
  } catch (error) {
    document.querySelector('#wait').textContent = error.message;
  }
}

async function conversationsPage() {
  page = 'chats';
  if (me?.role === 'guest') {
    shell(`<div class="panel"><h2>سجل المحادثات</h2><p class="muted">المحادثات تُحفظ بعد تسجيل الدخول.</p><button class="btn" onclick="auth()">تسجيل الدخول / إنشاء حساب</button></div>`);
    return;
  }
  try {
    const data = await api('conversations', null, 'GET');
    conversations = data.conversations;
  } catch (error) {
    shell(`<div class="panel"><p class="notice">${escapeHtml(error.message)}</p></div>`);
    return;
  }
  shell(`<div class="panel"><div class="row" style="justify-content:space-between"><h2>سجل المحادثات</h2><button class="btn" onclick="chat()">محادثة جديدة</button></div>
    ${conversations.length ? conversations.map((conversation) => `<button class="nav" onclick="openConversation(${conversation.id})">${escapeHtml(conversation.title)}</button>`).join('') : '<p class="muted">لا توجد محادثات محفوظة بعد.</p>'}</div>`);
}

async function openConversation(id) {
  try {
    const data = await api('conversations/' + id + '/messages', null, 'GET');
    page = 'chats';
    shell(`<div class="panel"><button class="btn alt" onclick="go('chats')">← رجوع</button><h2>${escapeHtml(data.conversation.title)}</h2><div class="chatlog">${data.messages.map((message) => `<div class="bubble ${message.role === 'user' ? 'me' : 'ai'}">${escapeHtml(message.content)}</div>`).join('')}</div></div>`);
  } catch (error) {
    shell(`<div class="panel"><p class="notice">${escapeHtml(error.message)}</p></div>`);
  }
}

async function account() {
  page = 'account';
  if (me?.role === 'guest') {
    shell(`<div class="panel"><h2>حسابي الشخصي</h2><p class="muted">أنت تستخدم وضع الضيف. سجّل الدخول لحفظ المحادثات والنقاط والحساب.</p><button class="btn" onclick="auth()">تسجيل الدخول / إنشاء حساب</button></div>`);
    return;
  }
  let activity = [];
  try { activity = (await api('me/activity', null, 'GET')).transactions; } catch {}
  shell(`<div class="panel"><h2>حسابي الشخصي</h2><p>الاسم: ${escapeHtml(me.name || '')}</p><p>البريد: ${escapeHtml(me.email || '')}</p><p>النقاط: ⭐ ${me.points ?? 0}</p></div>
    <div class="panel"><h3>سجل النقاط</h3>${activity.length ? activity.map((item) => `<p>${escapeHtml(item.reason)} · ${item.amount > 0 ? '+' : ''}${item.amount} · الرصيد: ${item.balance_after} · ${escapeHtml(item.created_at)}</p>`).join('') : '<p class="muted">لا توجد عمليات مسجلة.</p>'}</div>`);
}

async function admin() {
  if (me?.role !== 'developer') return home();
  page = 'admin';
  try {
    const [stats, users] = await Promise.all([api('admin/stats', null, 'GET'), api('admin/users', null, 'GET')]);
    shell(`<div class="stats"><div class="panel stat"><small>المستخدمون</small><strong>${stats.stats.users}</strong></div><div class="panel stat"><small>المحادثات</small><strong>${stats.stats.conversations}</strong></div><div class="panel stat"><small>الرسائل</small><strong>${stats.stats.messages}</strong></div></div>
      <div class="panel"><h2>إدارة المستخدمين والنقاط</h2>${users.users.map((u) => `<div class="row" style="border-bottom:1px solid #34356b;padding:8px"><div style="flex:1"><b>${escapeHtml(u.name)}</b><br><small>${escapeHtml(u.email)} · ⭐ ${u.points} · ${u.role}</small></div><input id="points_${u.id}" class="input" type="number" style="max-width:120px" placeholder="± نقاط"><input id="reason_${u.id}" class="input" style="max-width:180px" placeholder="السبب"><button class="btn" onclick="adjustPoints(${u.id})">تعديل</button></div>`).join('')}</div>`);
  } catch (error) {
    shell(`<div class="panel"><p class="notice">${escapeHtml(error.message)}</p></div>`);
  }
}

async function adjustPoints(id) {
  const amount = Number(document.querySelector('#points_' + id).value);
  const reason = document.querySelector('#reason_' + id).value;
  try {
    await api('admin/users/' + id + '/points', { amount, reason });
    await admin();
  } catch (error) {
    alert(error.message);
  }
}

function go(value) {
  if (value === 'home') home();
  else if (value === 'chat') chat();
  else if (value === 'tools') shellTools();
  else if (value === 'chats') conversationsPage();
  else if (value === 'account') account();
  else if (value === 'admin') admin();
  else if (value === 'study') chat(true, 'study');
}

function shellTools() {
  page = 'tools';
  shell(`<h2 class="section-title">مركز الأدوات الذكية</h2><div class="tiles">${tools.map(([emoji,label,mode]) => `<div class="tile" onclick="openTool('${mode}')"><div class="emoji">${emoji}</div><h3>${label}</h3><p>تشغيل Gemini بنظام النقاط</p></div>`).join('')}</div>`);
}

(async () => {
  if (!token) {
    me = { id: null, name: 'ضيف', email: '', points: 0, role: 'guest' };
    home();
    return;
  }
  try {
    me = (await api('me', null, 'GET')).user;
    home();
  } catch {
    logout();
  }
})();

Object.assign(globalThis, { go, logout, authAction, forgotPassword, testServer, sendPrompt, openTool, openConversation, adjustPoints, chat });
