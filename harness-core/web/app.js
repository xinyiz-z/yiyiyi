const sessionStorageKey = 'harness-core-session-id';
let sessionId = sessionStorage.getItem(sessionStorageKey) || crypto.randomUUID();
sessionStorage.setItem(sessionStorageKey, sessionId);

const form = document.querySelector('#chat-form');
const input = document.querySelector('#message-input');
const sendButton = document.querySelector('#send-button');
const sendLabel = document.querySelector('#send-label');
const messages = document.querySelector('#messages');
const welcome = document.querySelector('#welcome');
const traceList = document.querySelector('#trace-list');
const traceEmpty = document.querySelector('#trace-empty');
const eventCount = document.querySelector('#event-count');
const sessionLabel = document.querySelector('#session-label');
const providerStatus = document.querySelector('#provider-status');
let visibleEventCount = 0;

sessionLabel.textContent = sessionId.slice(0, 8);

function addMessage(role, text, className = '') {
  const row = document.createElement('div');
  row.className = 'message-row ' + role;
  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.textContent = role === 'user' ? '你' : 'A';
  const bubble = document.createElement('div');
  bubble.className = 'bubble ' + className;
  bubble.textContent = text;
  row.append(avatar, bubble);
  messages.append(row);
  welcome.hidden = true;
  row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  return bubble;
}

function traceTitle(event) {
  switch (event.type) {
    case 'user_message': return '用户消息';
    case 'assistant_tool_calls': return '模型请求工具';
    case 'tool_result': return event.isError ? '工具执行失败' : '工具结果';
    case 'assistant_message': return '模型回答';
    default: return event.type;
  }
}

function traceContent(event) {
  switch (event.type) {
    case 'user_message':
    case 'assistant_message':
      return event.content;
    case 'assistant_tool_calls':
      return JSON.stringify(event.toolCalls, null, 2);
    case 'tool_result':
      return event.name + '\n' + event.content;
    default:
      return JSON.stringify(event, null, 2);
  }
}

function addTrace(event) {
  traceEmpty.hidden = true;
  const card = document.createElement('article');
  card.className = 'trace-card' + (event.isError ? ' failed' : '');
  const head = document.createElement('div');
  head.className = 'trace-card-head';
  const title = document.createElement('span');
  title.className = 'trace-title';
  title.textContent = traceTitle(event);
  const sequence = document.createElement('span');
  sequence.className = 'trace-seq';
  sequence.textContent = '#' + event.sequence;
  head.append(title, sequence);
  const detail = document.createElement('pre');
  detail.className = 'trace-detail';
  detail.textContent = traceContent(event);
  card.append(head, detail);
  traceList.append(card);
  visibleEventCount += 1;
  eventCount.textContent = visibleEventCount + (visibleEventCount === 1 ? ' event' : ' events');
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function displayEvent(event, options = {}) {
  if (options.messages !== false) {
    if (event.type === 'user_message') addMessage('user', event.content);
    if (event.type === 'assistant_message') addMessage('assistant', event.content);
  }
  addTrace(event);
}

async function restoreSession() {
  try {
    const [sessionResponse, healthResponse] = await Promise.all([
      fetch('/api/sessions/' + encodeURIComponent(sessionId)),
      fetch('/api/health'),
    ]);
    if (healthResponse.ok) {
      const health = await healthResponse.json();
      const isOffline = health.provider === 'Scripted demo';
      providerStatus.classList.toggle('offline', isOffline);
      providerStatus.innerHTML = '<i></i>' + (isOffline ? '离线演示模式' : '模型 API 已连接');
    }
    if (!sessionResponse.ok) return;
    const result = await sessionResponse.json();
    for (const event of result.events || []) displayEvent(event);
  } catch {
    providerStatus.classList.add('offline');
    providerStatus.textContent = '服务未连接';
  }
}

async function sendMessage(message) {
  const text = message.trim();
  if (!text || sendButton.disabled) return;
  addMessage('user', text);
  input.value = '';
  sendButton.disabled = true;
  sendLabel.textContent = '运行中';
  const pending = addMessage('assistant', '正在运行 Agent…', 'pending');

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, message: text }),
    });
    const result = await response.json();
    pending.remove();
    if (!response.ok) throw new Error(result.error || '请求失败');
    for (const event of result.events || []) displayEvent(event, { messages: false });
    addMessage('assistant', result.answer);
  } catch (error) {
    pending.remove();
    addMessage('assistant', error instanceof Error ? error.message : '请求失败', 'error');
  } finally {
    sendButton.disabled = false;
    sendLabel.textContent = '发送';
    input.focus();
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void sendMessage(input.value);
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelectorAll('[data-prompt]').forEach((button) => {
  button.addEventListener('click', () => {
    void sendMessage(button.dataset.prompt || '');
  });
});

document.querySelector('#new-session').addEventListener('click', () => {
  sessionId = crypto.randomUUID();
  sessionStorage.setItem(sessionStorageKey, sessionId);
  sessionLabel.textContent = sessionId.slice(0, 8);
  messages.replaceChildren();
  traceList.replaceChildren(traceEmpty);
  traceEmpty.hidden = false;
  visibleEventCount = 0;
  eventCount.textContent = '0 events';
  welcome.hidden = false;
  input.focus();
});

void restoreSession();