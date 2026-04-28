/* ============================================
   Task Manager – Application Logic
   Connects to AWS API Gateway → Lambda → DynamoDB
   ============================================ */

// ┌──────────────────────────────────────────────┐
// │  ⚠️  THAY URL NÀY BẰNG API GATEWAY CỦA BẠN  │
// │  Format: https://xxxxxx.execute-api.          │
// │     ap-southeast-1.amazonaws.com/prod         │
// └──────────────────────────────────────────────┘
const API_BASE_URL = 'https://8r5q4wc3pe.execute-api.ap-southeast-1.amazonaws.com/prod';

// ── State ──────────────────────────────────────
let currentUserId = '';
let tasks = [];
let currentFilter = 'all';
let editingTaskId = null;
let deletingTaskId = null;

// ── DOM refs ───────────────────────────────────
const $loginScreen   = document.getElementById('login-screen');
const $appScreen     = document.getElementById('app-screen');
const $loginInput    = document.getElementById('login-user-id');
const $btnLogin      = document.getElementById('btn-login');
const $btnLogout     = document.getElementById('btn-logout');
const $userAvatar    = document.getElementById('user-avatar');
const $userDisplay   = document.getElementById('user-display-name');
const $taskList      = document.getElementById('task-list');
const $filterTabs    = document.getElementById('filter-tabs');
const $btnAddTask    = document.getElementById('btn-add-task');
const $toastContainer = document.getElementById('toast-container');

// Stats
const $statTotal      = document.getElementById('stat-total');
const $statTodo       = document.getElementById('stat-todo');
const $statInprogress = document.getElementById('stat-inprogress');
const $statDone       = document.getElementById('stat-done');

// Task Modal
const $taskModal      = document.getElementById('task-modal');
const $modalTitle     = document.getElementById('modal-title');
const $titleInput     = document.getElementById('task-title-input');
const $descInput      = document.getElementById('task-desc-input');
const $statusInput    = document.getElementById('task-status-input');
const $priorityInput  = document.getElementById('task-priority-input');
const $btnModalClose  = document.getElementById('btn-modal-close');
const $btnModalCancel = document.getElementById('btn-modal-cancel');
const $btnModalSave   = document.getElementById('btn-modal-save');

// Delete Modal
const $deleteModal       = document.getElementById('delete-modal');
const $deleteTaskName    = document.getElementById('delete-task-name');
const $btnDeleteClose    = document.getElementById('btn-delete-close');
const $btnDeleteCancel   = document.getElementById('btn-delete-cancel');
const $btnDeleteConfirm  = document.getElementById('btn-delete-confirm');


// ── Utilities ──────────────────────────────────
function generateId() {
  return 'task_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9);
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function statusLabel(s) {
  const map = { todo: 'To Do', inprogress: 'In Progress', done: 'Done' };
  return map[s] || s;
}

function statusBadgeClass(s) {
  const map = { todo: 'badge-todo', inprogress: 'badge-inprogress', done: 'badge-done' };
  return map[s] || '';
}

function priorityBadgeClass(p) {
  const map = { high: 'badge-high', medium: 'badge-medium', low: 'badge-low' };
  return map[p] || '';
}

// ── Toast Notifications ────────────────────────
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icons = { success: '✅', error: '❌', info: 'ℹ️' };
  toast.innerHTML = `<span>${icons[type] || ''}</span><span>${message}</span>`;
  $toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}


// ── API calls ──────────────────────────────────
async function apiRequest(method, params = {}, body = null) {
  const url = new URL(API_BASE_URL + '/tasks');
  Object.entries(params).forEach(([k, v]) => url.searchParams.append(k, v));

  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(url.toString(), opts);
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `HTTP ${res.status}`);
  }
  return res.json();
}

async function fetchTasks() {
  try {
    const data = await apiRequest('GET', { userId: currentUserId });
    tasks = Array.isArray(data) ? data : (data.tasks || []);
    // Sort: newest first
    tasks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    renderTasks();
    updateStats();
  } catch (err) {
    console.error('Fetch tasks error:', err);
    showToast('Không tải được danh sách task. Kiểm tra kết nối API.', 'error');
  }
}

async function createTask(taskData) {
  try {
    await apiRequest('POST', {}, taskData);
    showToast('Tạo task thành công!', 'success');
    await fetchTasks();
  } catch (err) {
    console.error('Create task error:', err);
    showToast('Lỗi tạo task: ' + err.message, 'error');
  }
}

async function updateTask(taskData) {
  try {
    await apiRequest('PUT', {}, taskData);
    showToast('Cập nhật task thành công!', 'success');
    await fetchTasks();
  } catch (err) {
    console.error('Update task error:', err);
    showToast('Lỗi cập nhật task: ' + err.message, 'error');
  }
}

async function deleteTask(taskId) {
  try {
    await apiRequest('DELETE', { taskId });
    showToast('Đã xoá task!', 'success');
    await fetchTasks();
  } catch (err) {
    console.error('Delete task error:', err);
    showToast('Lỗi xoá task: ' + err.message, 'error');
  }
}


// ── Rendering ──────────────────────────────────
function getFilteredTasks() {
  if (currentFilter === 'all') return tasks;
  return tasks.filter(t => t.status === currentFilter);
}

function renderTasks() {
  const filtered = getFilteredTasks();

  if (filtered.length === 0) {
    $taskList.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${currentFilter === 'all' ? '📭' : '🔍'}</div>
        <h3>${currentFilter === 'all' ? 'Chưa có task nào' : 'Không có task phù hợp'}</h3>
        <p>${currentFilter === 'all' ? 'Bấm nút "＋ Thêm Task" để bắt đầu!' : 'Thử chọn bộ lọc khác.'}</p>
      </div>`;
    return;
  }

  $taskList.innerHTML = filtered.map(t => `
    <div class="task-card ${t.status === 'done' ? 'done' : ''}" data-priority="${t.priority || 'medium'}" data-id="${t.taskId}">
      <div class="task-checkbox">
        <input type="checkbox" ${t.status === 'done' ? 'checked' : ''} onchange="handleToggleDone('${t.taskId}')" title="Đánh dấu hoàn thành" />
      </div>
      <div class="task-body">
        <div class="task-title">${escapeHtml(t.title)}</div>
        ${t.description ? `<div class="task-desc">${escapeHtml(t.description)}</div>` : ''}
        <div class="task-meta">
          <span class="badge ${statusBadgeClass(t.status)}">${statusLabel(t.status)}</span>
          <span class="badge ${priorityBadgeClass(t.priority || 'medium')}">${(t.priority || 'medium').toUpperCase()}</span>
          ${t.createdAt ? `<span class="task-date">📅 ${formatDate(t.createdAt)}</span>` : ''}
        </div>
      </div>
      <div class="task-actions">
        <button class="btn btn-icon btn-secondary" onclick="handleEdit('${t.taskId}')" title="Chỉnh sửa">✏️</button>
        <button class="btn btn-icon btn-danger" onclick="handleDelete('${t.taskId}')" title="Xoá">🗑️</button>
      </div>
    </div>
  `).join('');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function updateStats() {
  const total = tasks.length;
  const todo = tasks.filter(t => t.status === 'todo').length;
  const inprog = tasks.filter(t => t.status === 'inprogress').length;
  const done = tasks.filter(t => t.status === 'done').length;

  animateCounter($statTotal, total);
  animateCounter($statTodo, todo);
  animateCounter($statInprogress, inprog);
  animateCounter($statDone, done);
}

function animateCounter(el, target) {
  const current = parseInt(el.textContent) || 0;
  if (current === target) return;

  const step = target > current ? 1 : -1;
  let val = current;
  const timer = setInterval(() => {
    val += step;
    el.textContent = val;
    if (val === target) clearInterval(timer);
  }, 60);
}


// ── Event Handlers ─────────────────────────────

// Login
function doLogin() {
  const uid = $loginInput.value.trim();
  if (!uid) {
    showToast('Vui lòng nhập User ID!', 'error');
    $loginInput.focus();
    return;
  }
  currentUserId = uid;
  $loginScreen.classList.add('hidden');
  $appScreen.classList.remove('hidden');
  $userAvatar.textContent = uid.charAt(0).toUpperCase();
  $userDisplay.textContent = uid;
  fetchTasks();
}

$btnLogin.addEventListener('click', doLogin);
$loginInput.addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });

// Logout
$btnLogout.addEventListener('click', () => {
  currentUserId = '';
  tasks = [];
  $appScreen.classList.add('hidden');
  $loginScreen.classList.remove('hidden');
  $loginInput.value = '';
  $loginInput.focus();
});

// Filter tabs
$filterTabs.addEventListener('click', e => {
  const tab = e.target.closest('.filter-tab');
  if (!tab) return;
  $filterTabs.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  currentFilter = tab.dataset.filter;
  renderTasks();
});

// Add task
$btnAddTask.addEventListener('click', () => {
  editingTaskId = null;
  $modalTitle.textContent = '✨ Thêm Task Mới';
  $titleInput.value = '';
  $descInput.value = '';
  $statusInput.value = 'todo';
  $priorityInput.value = 'medium';
  $btnModalSave.textContent = '💾 Lưu Task';
  $taskModal.classList.remove('hidden');
  $titleInput.focus();
});

// Edit task
window.handleEdit = function(taskId) {
  const task = tasks.find(t => t.taskId === taskId);
  if (!task) return;
  editingTaskId = taskId;
  $modalTitle.textContent = '✏️ Chỉnh sửa Task';
  $titleInput.value = task.title || '';
  $descInput.value = task.description || '';
  $statusInput.value = task.status || 'todo';
  $priorityInput.value = task.priority || 'medium';
  $btnModalSave.textContent = '💾 Cập nhật';
  $taskModal.classList.remove('hidden');
  $titleInput.focus();
};

// Toggle done
window.handleToggleDone = async function(taskId) {
  const task = tasks.find(t => t.taskId === taskId);
  if (!task) return;
  const newStatus = task.status === 'done' ? 'todo' : 'done';
  await updateTask({
    taskId: task.taskId,
    userId: currentUserId,
    title: task.title,
    description: task.description || '',
    status: newStatus,
    priority: task.priority || 'medium',
    createdAt: task.createdAt
  });
};

// Delete task
window.handleDelete = function(taskId) {
  const task = tasks.find(t => t.taskId === taskId);
  if (!task) return;
  deletingTaskId = taskId;
  $deleteTaskName.textContent = `"${task.title}"`;
  $deleteModal.classList.remove('hidden');
};

// Modal close
function closeTaskModal() {
  $taskModal.classList.add('hidden');
  editingTaskId = null;
}

function closeDeleteModal() {
  $deleteModal.classList.add('hidden');
  deletingTaskId = null;
}

$btnModalClose.addEventListener('click', closeTaskModal);
$btnModalCancel.addEventListener('click', closeTaskModal);
$btnDeleteClose.addEventListener('click', closeDeleteModal);
$btnDeleteCancel.addEventListener('click', closeDeleteModal);

// Close modals on overlay click
$taskModal.addEventListener('click', e => { if (e.target === $taskModal) closeTaskModal(); });
$deleteModal.addEventListener('click', e => { if (e.target === $deleteModal) closeDeleteModal(); });

// Close modals on Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$taskModal.classList.contains('hidden')) closeTaskModal();
    if (!$deleteModal.classList.contains('hidden')) closeDeleteModal();
  }
});

// Save task (create or update)
$btnModalSave.addEventListener('click', async () => {
  const title = $titleInput.value.trim();
  if (!title) {
    showToast('Tiêu đề không được để trống!', 'error');
    $titleInput.focus();
    return;
  }

  const taskData = {
    userId: currentUserId,
    title,
    description: $descInput.value.trim(),
    status: $statusInput.value,
    priority: $priorityInput.value,
  };

  if (editingTaskId) {
    // Update
    const existing = tasks.find(t => t.taskId === editingTaskId);
    taskData.taskId = editingTaskId;
    taskData.createdAt = existing?.createdAt || new Date().toISOString();
    await updateTask(taskData);
  } else {
    // Create
    taskData.taskId = generateId();
    taskData.createdAt = new Date().toISOString();
    await createTask(taskData);
  }

  closeTaskModal();
});

// Confirm delete
$btnDeleteConfirm.addEventListener('click', async () => {
  if (deletingTaskId) {
    await deleteTask(deletingTaskId);
    closeDeleteModal();
  }
});
