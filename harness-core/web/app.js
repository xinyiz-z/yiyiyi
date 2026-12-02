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

const numberFormat = new Intl.NumberFormat('zh-CN');
const moneyFormat = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  notation: 'compact',
  maximumFractionDigits: 1,
});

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
    case 'assistant_tool_calls': {
      const names = (event.toolCalls || []).map((call) => call.name).join('、');
      return names ? '调用工具 · ' + names : '模型请求工具';
    }
    case 'tool_result': return event.isError ? '工具执行失败 · ' + event.name : '工具结果 · ' + event.name;
    case 'assistant_message': return '模型回答';
    default: return event.type;
  }
}

function traceContent(event) {
  if (event.type === 'user_message' || event.type === 'assistant_message') {
    return event.content;
  }
  if (event.type === 'assistant_tool_calls') {
    return JSON.stringify(event.toolCalls, null, 2);
  }
  if (event.type === 'tool_result') {
    try {
      return JSON.stringify(JSON.parse(event.content), null, 2);
    } catch {
      return event.content;
    }
  }
  return JSON.stringify(event, null, 2);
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

  const details = document.createElement('details');
  details.className = 'trace-details';
  const summary = document.createElement('summary');
  summary.textContent = event.type === 'user_message' || event.type === 'assistant_message'
    ? '查看内容'
    : '查看参数与结果';
  const detail = document.createElement('pre');
  detail.className = 'trace-detail';
  detail.textContent = traceContent(event);
  details.append(summary, detail);
  card.append(head, details);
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

function setProviderStatus(provider) {
  const offline = provider === 'Scripted demo';
  providerStatus.classList.toggle('offline', offline);
  const dot = document.createElement('i');
  providerStatus.replaceChildren(
    dot,
    document.createTextNode(offline ? '离线演示模式' : '模型 API 模式'),
  );
}

function renderMonthlyChart(monthly) {
  const chart = document.querySelector('#monthly-chart');
  chart.replaceChildren();
  const rows = Array.isArray(monthly) ? monthly : [];
  const max = Math.max(1, ...rows.map((row) => Number(row.salesGbp) || 0));
  for (const row of rows) {
    const item = document.createElement('div');
    item.className = 'month-bar';
    item.title = row.month + ' · ' + moneyFormat.format(Number(row.salesGbp) || 0);
    const fill = document.createElement('div');
    fill.className = 'month-bar-fill';
    fill.style.height = Math.max(5, ((Number(row.salesGbp) || 0) / max) * 100) + '%';
    const label = document.createElement('span');
    label.className = 'month-bar-label';
    label.textContent = row.month.slice(5) + '月';
    label.setAttribute('aria-label', row.month);
    item.append(fill, label);
    chart.append(item);
  }
}

async function loadDatasetOverview() {
  const response = await fetch('/api/retail/overview');
  if (!response.ok) throw new Error('数据集概览读取失败');
  const result = await response.json();
  const summary = result.summary;
  document.querySelector('#metric-sales').textContent = moneyFormat.format(summary.salesGbp);
  document.querySelector('#metric-orders').textContent = numberFormat.format(summary.orders);
  document.querySelector('#metric-customers').textContent = numberFormat.format(summary.customers);
  document.querySelector('#metric-refunds').textContent = summary.refundRatePercent + '%';
  document.querySelector('#dataset-period').textContent = result.metadata.periodStart.slice(0, 10) + ' — ' + result.metadata.periodEnd.slice(0, 10);
  document.querySelector('#dataset-rows').textContent = numberFormat.format(summary.rows) + ' 条交易记录';
  renderMonthlyChart(result.monthly);
}

async function restoreSession() {
  try {
    const [sessionResponse, healthResponse] = await Promise.all([
      fetch('/api/sessions/' + encodeURIComponent(sessionId)),
      fetch('/api/health'),
      loadDatasetOverview(),
    ]);
    if (healthResponse.ok) {
      const health = await healthResponse.json();
      setProviderStatus(health.provider);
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
  const pending = addMessage('assistant', '正在查询数据并执行 Agent…', 'pending');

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
