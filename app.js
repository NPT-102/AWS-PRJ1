/* ============================================
   Task Manager – Application Logic
   Connects to AWS API Gateway → Lambda → DynamoDB
   ============================================ */

const API_BASE_URL = 'https://8r5q4wc3pe.execute-api.ap-southeast-1.amazonaws.com/prod';

// ── State ──────────────────────────────────────
let currentUserId = '';
let tasks = [];
let currentFilter = 'all';
let editingTaskId = null;
let deletingTaskId = null;
let currentMode = 'personal'; // 'personal' | 'group'
let groups = [];
let selectedGroup = null;
let groupTasks = [];
let groupFilter = 'all';
let pendingMembers = [];

// ── DOM refs ───────────────────────────────────
const $loginScreen = document.getElementById('login-screen');
const $appScreen = document.getElementById('app-screen');
const $loginInput = document.getElementById('login-user-id');
const $btnLogin = document.getElementById('btn-login');
const $btnLogout = document.getElementById('btn-logout');
const $userAvatar = document.getElementById('user-avatar');
const $userDisplay = document.getElementById('user-display-name');
const $taskList = document.getElementById('task-list');
const $filterTabs = document.getElementById('filter-tabs');
const $btnAddTask = document.getElementById('btn-add-task');
const $toastContainer = document.getElementById('toast-container');
const $filterPriority = document.getElementById('filter-priority');
const $filterDueDate = document.getElementById('filter-duedate');

// Stats
const $statTotal = document.getElementById('stat-total');
const $statTodo = document.getElementById('stat-todo');
const $statInprogress = document.getElementById('stat-inprogress');
const $statDone = document.getElementById('stat-done');

// Task Modal
const $taskModal = document.getElementById('task-modal');
const $modalTitle = document.getElementById('modal-title');
const $titleInput = document.getElementById('task-title-input');
const $descInput = document.getElementById('task-desc-input');
const $statusInput = document.getElementById('task-status-input');
const $priorityInput = document.getElementById('task-priority-input');
const $dueDateInput = document.getElementById('task-duedate-input');
const $assigneeInput = document.getElementById('task-assignee-input');
const $btnModalClose = document.getElementById('btn-modal-close');
const $btnModalCancel = document.getElementById('btn-modal-cancel');
const $btnModalSave = document.getElementById('btn-modal-save');

// Delete Modal
const $deleteModal = document.getElementById('delete-modal');
const $deleteTaskName = document.getElementById('delete-task-name');
const $btnDeleteClose = document.getElementById('btn-delete-close');
const $btnDeleteCancel = document.getElementById('btn-delete-cancel');
const $btnDeleteConfirm = document.getElementById('btn-delete-confirm');

// Mode toggle
const $btnModePersonal = document.getElementById('btn-mode-personal');
const $btnModeGroup = document.getElementById('btn-mode-group');
const $personalView = document.getElementById('personal-view');
const $groupView = document.getElementById('group-view');

// Group
const $btnCreateGroup = document.getElementById('btn-create-group');
const $groupList = document.getElementById('group-list');
const $groupDetail = document.getElementById('group-detail');
const $groupDetailName = document.getElementById('group-detail-name');
const $groupMembersCount = document.getElementById('group-members-count');
const $btnBackGroups = document.getElementById('btn-back-groups');
const $groupFilterTabs = document.getElementById('group-filter-tabs');
const $btnAddGroupTask = document.getElementById('btn-add-group-task');
const $groupTaskList = document.getElementById('group-task-list');

// Group Modal
const $groupModal = document.getElementById('group-modal');
const $groupNameInput = document.getElementById('group-name-input');
const $groupMemberInput = document.getElementById('group-member-input');
const $btnAddMember = document.getElementById('btn-add-member');
const $memberTags = document.getElementById('member-tags');
const $btnGroupModalClose = document.getElementById('btn-group-modal-close');
const $btnGroupModalCancel = document.getElementById('btn-group-modal-cancel');
const $btnGroupModalSave = document.getElementById('btn-group-modal-save');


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

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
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

// ── Personal Tasks ─────────────────────────────
async function fetchTasks() {
  try {
    const data = await apiRequest('GET', { userId: currentUserId });
    tasks = Array.isArray(data) ? data : (data.tasks || []);
    // Filter personal tasks only (no groupId)
    tasks = tasks.filter(t => !t.groupId);
    tasks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    renderTasks();
    updateStats();
  } catch (err) {
    console.error('Fetch tasks error:', err);
    showToast('Không tải được danh sách task.', 'error');
  }
}

async function createTask(taskData) {
  try {
    await apiRequest('POST', {}, taskData);
    showToast('Tạo task thành công!', 'success');
    if (currentMode === 'group' && selectedGroup) {
      await fetchGroupTasks(selectedGroup.taskId);
    } else {
      await fetchTasks();
    }
  } catch (err) {
    console.error('Create task error:', err);
    showToast('Lỗi tạo task: ' + err.message, 'error');
  }
}

async function updateTask(taskData) {
  try {
    await apiRequest('PUT', {}, taskData);
    showToast('Cập nhật task thành công!', 'success');
    if (currentMode === 'group' && selectedGroup) {
      await fetchGroupTasks(selectedGroup.taskId);
    } else {
      await fetchTasks();
    }
  } catch (err) {
    console.error('Update task error:', err);
    showToast('Lỗi cập nhật: ' + err.message, 'error');
  }
}

async function deleteTask(taskId) {
  try {
    await apiRequest('DELETE', { taskId });
    showToast('Đã xoá!', 'success');
    if (currentMode === 'group' && selectedGroup) {
      await fetchGroupTasks(selectedGroup.taskId);
    } else {
      await fetchTasks();
    }
  } catch (err) {
    console.error('Delete error:', err);
    showToast('Lỗi xoá: ' + err.message, 'error');
  }
}

// ── Group API ──────────────────────────────────
async function fetchGroups() {
  try {
    const data = await apiRequest('GET', { userId: currentUserId, type: 'groups' });
    groups = Array.isArray(data) ? data : [];
    // Fetch task stats for each group
    for (const g of groups) {
      try {
        const tasks = await apiRequest('GET', { groupId: g.taskId });
        const taskArr = Array.isArray(tasks) ? tasks : [];
        g._totalTasks = taskArr.length;
        g._doneTasks = taskArr.filter(t => t.status === 'done').length;
        const myTaskArr = taskArr.filter(t => t.assignee === currentUserId || t.userId === currentUserId);
        g._myTasks = myTaskArr.length;
        g._myDoneTasks = myTaskArr.filter(t => t.status === 'done').length;
      } catch { g._totalTasks = 0; g._doneTasks = 0; g._myTasks = 0; }
    }
    renderGroupList();
  } catch (err) {
    console.error('Fetch groups error:', err);
    showToast('Không tải được danh sách nhóm.', 'error');
  }
}

async function createGroup(groupName, members) {
  try {
    await apiRequest('POST', {}, { type: 'group', userId: currentUserId, groupName, members });
    showToast('Tạo nhóm thành công!', 'success');
    await fetchGroups();
  } catch (err) {
    console.error('Create group error:', err);
    showToast('Lỗi tạo nhóm: ' + err.message, 'error');
  }
}

async function fetchGroupTasks(groupId) {
  try {
    const data = await apiRequest('GET', { groupId });
    groupTasks = Array.isArray(data) ? data : [];
    groupTasks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    renderGroupTasks();
  } catch (err) {
    console.error('Fetch group tasks error:', err);
    showToast('Không tải được tasks nhóm.', 'error');
  }
}


// ── Filter Logic ───────────────────────────────
function applyFilters(taskArr, statusFilter) {
  let filtered = taskArr;

  if (statusFilter !== 'all') {
    filtered = filtered.filter(t => t.status === statusFilter);
  }

  const priorityVal = $filterPriority ? $filterPriority.value : 'all';
  if (priorityVal !== 'all') {
    filtered = filtered.filter(t => (t.priority || 'medium') === priorityVal);
  }

  const dueDateVal = $filterDueDate ? $filterDueDate.value : 'all';
  if (dueDateVal !== 'all') {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const endOfWeek = new Date(today); endOfWeek.setDate(endOfWeek.getDate() + 7);
    filtered = filtered.filter(t => {
      if (dueDateVal === 'nodate') return !t.dueDate;
      if (!t.dueDate) return false;
      const due = new Date(t.dueDate); due.setHours(0, 0, 0, 0);
      if (dueDateVal === 'overdue') return due < today;
      if (dueDateVal === 'today') return due.getTime() === today.getTime();
      if (dueDateVal === 'week') return due >= today && due <= endOfWeek;
      return true;
    });
  }

  // Push completed tasks to bottom, preserve relative order
  const notDone = filtered.filter(t => t.status !== 'done');
  const done = filtered.filter(t => t.status === 'done');
  return [...notDone, ...done];
}


// ── Rendering — Personal ───────────────────────
function renderTasks() {
  const filtered = applyFilters(tasks, currentFilter);
  $taskList.innerHTML = filtered.length === 0
    ? `<div class="empty-state"><div class="empty-icon">${currentFilter === 'all' ? '📭' : '🔍'}</div><h3>${currentFilter === 'all' ? 'Chưa có task nào' : 'Không có task phù hợp'}</h3><p>${currentFilter === 'all' ? 'Bấm nút "＋ Thêm Task" để bắt đầu!' : 'Thử chọn bộ lọc khác.'}</p></div>`
    : filtered.map(t => renderTaskCard(t, false)).join('');
}

function renderTaskCard(t, showAssignee) {
  const dueBadge = t.dueDate ? `<span class="task-date">⏰ ${t.dueDate}</span>` : '';
  const assigneeBadge = showAssignee && t.assignee ? `<span class="badge badge-assignee">👤 ${escapeHtml(t.assignee)}</span>` : '';
  return `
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
          ${assigneeBadge}
          ${dueBadge}
          ${t.createdAt ? `<span class="task-date">📅 ${formatDate(t.createdAt)}</span>` : ''}
        </div>
      </div>
      <div class="task-actions">
        <button class="btn btn-icon btn-secondary" onclick="handleEdit('${t.taskId}')" title="Chỉnh sửa">✏️</button>
        <button class="btn btn-icon btn-danger" onclick="handleDelete('${t.taskId}')" title="Xoá">🗑️</button>
      </div>
    </div>`;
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


// ── Rendering — Groups ─────────────────────────
function renderGroupList() {
  if (groups.length === 0) {
    $groupList.innerHTML = `<div class="empty-state"><div class="empty-icon">👥</div><h3>Chưa có nhóm nào</h3><p>Bấm "＋ Tạo nhóm mới" để bắt đầu cộng tác!</p></div>`;
    return;
  }
  $groupList.innerHTML = groups.map(g => {
    const memberCount = (g.members || []).length;
    const total = g._totalTasks || 0;
    const done = g._doneTasks || 0;
    const myTasks = g._myTasks || 0;
    const progressPct = total > 0 ? Math.round((done / total) * 100) : 0;
    return `
      <div class="group-card" onclick="handleSelectGroup('${g.taskId}')">
        <div class="group-card-icon">👥</div>
        <div class="group-card-info">
          <div class="group-card-name">${escapeHtml(g.groupName)}</div>
          <div class="group-card-meta">${memberCount} thành viên · Tạo bởi ${escapeHtml(g.userId)}</div>
          <div class="group-card-stats">
            <span class="group-stat">✅ ${done}/${total} hoàn thành (${progressPct}%)</span>
            <span class="group-stat">👤 ${g._myDoneTasks || 0}/${myTasks} task của bạn</span>
          </div>
        </div>
        <div class="group-card-arrow">→</div>
      </div>`;
  }).join('');
}

function renderGroupTasks() {
  const filtered = applyFilters(groupTasks, groupFilter);
  $groupTaskList.innerHTML = filtered.length === 0
    ? `<div class="empty-state"><div class="empty-icon">📭</div><h3>Chưa có task nào</h3><p>Thêm task mới cho nhóm!</p></div>`
    : filtered.map(t => renderTaskCard(t, true)).join('');
}

function renderMemberTags() {
  $memberTags.innerHTML = pendingMembers.map((m, i) => `
    <span class="member-tag">${escapeHtml(m)} <button onclick="removePendingMember(${i})">✕</button></span>
  `).join('');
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
  groups = [];
  selectedGroup = null;
  currentMode = 'personal';
  $appScreen.classList.add('hidden');
  $loginScreen.classList.remove('hidden');
  $loginInput.value = '';
  $loginInput.focus();
  switchMode('personal');
});

// Mode toggle
$btnModePersonal.addEventListener('click', () => switchMode('personal'));
$btnModeGroup.addEventListener('click', () => switchMode('group'));

function switchMode(mode) {
  currentMode = mode;
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  if (mode === 'personal') {
    $btnModePersonal.classList.add('active');
    $personalView.classList.remove('hidden');
    $groupView.classList.add('hidden');
    fetchTasks();
  } else {
    $btnModeGroup.classList.add('active');
    $personalView.classList.add('hidden');
    $groupView.classList.remove('hidden');
    $groupDetail.classList.add('hidden');
    $groupList.classList.remove('hidden');
    selectedGroup = null;
    fetchGroups();
  }
}

// Filter tabs — personal
$filterTabs.addEventListener('click', e => {
  const tab = e.target.closest('.filter-tab');
  if (!tab) return;
  $filterTabs.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  currentFilter = tab.dataset.filter;
  renderTasks();
});

// Filter tabs — group
$groupFilterTabs.addEventListener('click', e => {
  const tab = e.target.closest('.filter-tab');
  if (!tab) return;
  $groupFilterTabs.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  groupFilter = tab.dataset.filter;
  renderGroupTasks();
});

// Filter dropdowns
$filterPriority.addEventListener('change', () => {
  if (currentMode === 'group' && selectedGroup) renderGroupTasks();
  else renderTasks();
});
$filterDueDate.addEventListener('change', () => {
  if (currentMode === 'group' && selectedGroup) renderGroupTasks();
  else renderTasks();
});

// ── Task Modal — Open ──────────────────────────
function openTaskModal(isGroup) {
  editingTaskId = null;
  $modalTitle.textContent = '✨ Thêm Task Mới';
  $titleInput.value = '';
  $descInput.value = '';
  $statusInput.value = 'todo';
  $priorityInput.value = 'medium';
  $dueDateInput.value = '';
  $btnModalSave.textContent = '💾 Lưu Task';

  if (isGroup) {
    $assigneeInput.value = currentUserId;
    $assigneeInput.removeAttribute('readonly');
    $assigneeInput.style.opacity = '1';
  } else {
    $assigneeInput.value = currentUserId;
    $assigneeInput.setAttribute('readonly', true);
    $assigneeInput.style.opacity = '0.6';
  }
  $taskModal.classList.remove('hidden');
  $titleInput.focus();
}

$btnAddTask.addEventListener('click', () => openTaskModal(false));
$btnAddGroupTask.addEventListener('click', () => openTaskModal(true));

// Edit task
window.handleEdit = function (taskId) {
  const allTasks = currentMode === 'group' && selectedGroup ? groupTasks : tasks;
  const task = allTasks.find(t => t.taskId === taskId);
  if (!task) return;
  editingTaskId = taskId;
  $modalTitle.textContent = '✏️ Chỉnh sửa Task';
  $titleInput.value = task.title || '';
  $descInput.value = task.description || '';
  $statusInput.value = task.status || 'todo';
  $priorityInput.value = task.priority || 'medium';
  $dueDateInput.value = task.dueDate || '';
  $assigneeInput.value = task.assignee || currentUserId;
  $btnModalSave.textContent = '💾 Cập nhật';

  if (currentMode === 'group') {
    $assigneeInput.removeAttribute('readonly');
    $assigneeInput.style.opacity = '1';
  } else {
    $assigneeInput.setAttribute('readonly', true);
    $assigneeInput.style.opacity = '0.6';
  }
  $taskModal.classList.remove('hidden');
  $titleInput.focus();
};

// Toggle done
window.handleToggleDone = async function (taskId) {
  const allTasks = currentMode === 'group' && selectedGroup ? groupTasks : tasks;
  const task = allTasks.find(t => t.taskId === taskId);
  if (!task) return;
  const newStatus = task.status === 'done' ? 'todo' : 'done';
  await updateTask({
    taskId: task.taskId, userId: task.userId, title: task.title,
    description: task.description || '', status: newStatus,
    priority: task.priority || 'medium', createdAt: task.createdAt,
    dueDate: task.dueDate || '', assignee: task.assignee || '',
    groupId: task.groupId || '',
  });
};

// Delete task
window.handleDelete = function (taskId) {
  const allTasks = currentMode === 'group' && selectedGroup ? groupTasks : tasks;
  const task = allTasks.find(t => t.taskId === taskId);
  if (!task) return;
  deletingTaskId = taskId;
  $deleteTaskName.textContent = `"${task.title}"`;
  $deleteModal.classList.remove('hidden');
};

// Select group
window.handleSelectGroup = function (groupId) {
  selectedGroup = groups.find(g => g.taskId === groupId);
  if (!selectedGroup) return;
  $groupList.classList.add('hidden');
  $groupDetail.classList.remove('hidden');
  $groupDetailName.textContent = selectedGroup.groupName;
  $groupMembersCount.textContent = `${(selectedGroup.members || []).length} thành viên: ${(selectedGroup.members || []).join(', ')}`;
  fetchGroupTasks(groupId);
};

// Back to group list
$btnBackGroups.addEventListener('click', () => {
  selectedGroup = null;
  $groupDetail.classList.add('hidden');
  $groupList.classList.remove('hidden');
  fetchGroups(); // Re-fetch to update stats
});

// ── Modal close handlers ───────────────────────
function closeTaskModal() { $taskModal.classList.add('hidden'); editingTaskId = null; }
function closeDeleteModal() { $deleteModal.classList.add('hidden'); deletingTaskId = null; }
function closeGroupModal() { $groupModal.classList.add('hidden'); pendingMembers = []; renderMemberTags(); }

$btnModalClose.addEventListener('click', closeTaskModal);
$btnModalCancel.addEventListener('click', closeTaskModal);
$btnDeleteClose.addEventListener('click', closeDeleteModal);
$btnDeleteCancel.addEventListener('click', closeDeleteModal);
$btnGroupModalClose.addEventListener('click', closeGroupModal);
$btnGroupModalCancel.addEventListener('click', closeGroupModal);

$taskModal.addEventListener('click', e => { if (e.target === $taskModal) closeTaskModal(); });
$deleteModal.addEventListener('click', e => { if (e.target === $deleteModal) closeDeleteModal(); });
$groupModal.addEventListener('click', e => { if (e.target === $groupModal) closeGroupModal(); });

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$taskModal.classList.contains('hidden')) closeTaskModal();
    if (!$deleteModal.classList.contains('hidden')) closeDeleteModal();
    if (!$groupModal.classList.contains('hidden')) closeGroupModal();
  }
});

// ── Save task ──────────────────────────────────
$btnModalSave.addEventListener('click', async () => {
  const title = $titleInput.value.trim();
  if (!title) {
    showToast('Tiêu đề không được để trống!', 'error');
    $titleInput.focus();
    return;
  }

  // Validate due date must be >= today
  const dueDateVal = $dueDateInput.value;
  if (dueDateVal) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDate = new Date(dueDateVal);
    dueDate.setHours(0, 0, 0, 0);
    if (dueDate < today) {
      showToast('Hạn hoàn thành phải từ hôm nay trở đi!', 'error');
      $dueDateInput.focus();
      return;
    }
  }

  const taskData = {
    userId: currentUserId,
    title,
    description: $descInput.value.trim(),
    status: $statusInput.value,
    priority: $priorityInput.value,
    dueDate: $dueDateInput.value,
    assignee: $assigneeInput.value.trim() || currentUserId,
    groupId: (currentMode === 'group' && selectedGroup) ? selectedGroup.taskId : '',
  };

  if (editingTaskId) {
    const allTasks = currentMode === 'group' && selectedGroup ? groupTasks : tasks;
    const existing = allTasks.find(t => t.taskId === editingTaskId);
    taskData.taskId = editingTaskId;
    taskData.createdAt = existing?.createdAt || new Date().toISOString();
    await updateTask(taskData);
  } else {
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

// ── Group Modal ────────────────────────────────
$btnCreateGroup.addEventListener('click', () => {
  $groupNameInput.value = '';
  $groupMemberInput.value = '';
  pendingMembers = [];
  renderMemberTags();
  $groupModal.classList.remove('hidden');
  $groupNameInput.focus();
});

// Add member
function addMember() {
  const uid = $groupMemberInput.value.trim();
  if (!uid) return;
  if (uid === currentUserId) {
    showToast('Bạn đã là thành viên mặc định!', 'info');
    $groupMemberInput.value = '';
    return;
  }
  if (pendingMembers.includes(uid)) {
    showToast('User ID đã có trong danh sách!', 'error');
    $groupMemberInput.value = '';
    return;
  }
  pendingMembers.push(uid);
  renderMemberTags();
  $groupMemberInput.value = '';
  $groupMemberInput.focus();
}

$btnAddMember.addEventListener('click', addMember);
$groupMemberInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addMember(); } });

window.removePendingMember = function (index) {
  pendingMembers.splice(index, 1);
  renderMemberTags();
};

// Save group
$btnGroupModalSave.addEventListener('click', async () => {
  const name = $groupNameInput.value.trim();
  if (!name) {
    showToast('Vui lòng nhập tên nhóm!', 'error');
    $groupNameInput.focus();
    return;
  }
  await createGroup(name, pendingMembers);
  closeGroupModal();
});
