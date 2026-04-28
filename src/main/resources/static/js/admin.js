let slotsCache = [];

function safeValue(value, fallback) {
  return value === undefined || value === null || value === '' ? fallback : value;
}

function renderStats(stats) {
  const cards = [
    { title: '预约总数', value: safeValue(stats.totalReservations, 0), color: 'primary' },
    { title: '待审核', value: safeValue(stats.pendingCount, 0), color: 'warning' },
    { title: '已通过', value: safeValue(stats.approvedCount, 0), color: 'success' },
    { title: '已驳回', value: safeValue(stats.rejectedCount, 0), color: 'danger' },
    { title: '已取消', value: safeValue(stats.canceledCount, 0), color: 'secondary' },
    { title: '已通过人数', value: safeValue(stats.approvedTickets, 0), color: 'info' }
  ];

  const container = document.getElementById('statsCards');
  container.innerHTML = cards.map(function (c) {
    return '<div class="col-6 col-md-4 col-lg-2">' +
      '<div class="card card-shadow border-' + c.color + '">' +
      '<div class="card-body py-3">' +
      '<div class="small text-muted">' + c.title + '</div>' +
      '<div class="h4 mb-0 text-' + c.color + '">' + c.value + '</div>' +
      '</div></div></div>';
  }).join('');
}

async function loadStatistics() {
  const res = await apiFetch('/api/admin/statistics', { method: 'GET' });
  renderStats(res.data || {});
}

async function loadFlowConfig() {
  const res = await apiFetch('/api/admin/flow-config', { method: 'GET' });
  document.getElementById('dailyMaxVisitors').value = safeValue(res.data && res.data.dailyMaxVisitors, 1000);
}

async function loadSlots() {
  const res = await apiFetch('/api/admin/timeslots', { method: 'GET' });
  slotsCache = Array.isArray(res.data) ? res.data : [];
  const tbody = document.getElementById('slotTableBody');
  tbody.innerHTML = '';

  if (slotsCache.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">暂无时段配置</td></tr>';
    return;
  }

  slotsCache.forEach(function (slot) {
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td>' + safeValue(slot.id, '-') + '</td>' +
      '<td>' + safeValue(slot.slotName, '-') + '</td>' +
      '<td>' + safeValue(slot.startTime, '--:--') + ' - ' + safeValue(slot.endTime, '--:--') + '</td>' +
      '<td>' + safeValue(slot.maxVisitors, '-') + '</td>' +
      '<td>' + (slot.enabled ? '启用' : '停用') + '</td>' +
      '<td>' +
      '<button class="btn btn-sm btn-outline-primary" onclick="editSlot(' + slot.id + ')">编辑</button> ' +
      '<button class="btn btn-sm btn-outline-danger" onclick="deleteSlot(' + slot.id + ')">删除</button>' +
      '</td>';
    tbody.appendChild(tr);
  });
}

async function loadCapacityForAdmin() {
  const dateInput = document.getElementById('adminCapacityDate');
  const visitDate = dateInput.value;
  if (!visitDate) {
    return;
  }

  const res = await apiFetch('/api/public/capacity?visitDate=' + visitDate, { method: 'GET' });
  const data = res.data || {};

  const summary = document.getElementById('adminDailyCapacitySummary');
  summary.innerHTML = '当日总接待上限：<strong>' + safeValue(data.dailyMaxVisitors, 0) + '</strong> 人，' +
    '已预约：<strong>' + safeValue(data.dailyUsedVisitors, 0) + '</strong> 人，' +
    '剩余：<strong class="text-success">' + safeValue(data.dailyRemainingVisitors, 0) + '</strong> 人';

  const tbody = document.getElementById('adminCapacityTableBody');
  tbody.innerHTML = '';

  const slotList = Array.isArray(data.slotCapacities) ? data.slotCapacities : [];
  if (slotList.length === 0) {
    tbody.innerHTML = '<tr><td colspan="2" class="text-center text-muted py-2">暂无可预约时段</td></tr>';
    return;
  }

  slotList.forEach(function (slot) {
    const tr = document.createElement('tr');
    const slotText = safeValue(slot.slotName, '-') + ' (' + safeValue(slot.startTime, '--:--') + '-' + safeValue(slot.endTime, '--:--') + ')';
    tr.innerHTML =
      '<td>' + slotText + '</td>' +
      '<td><strong>' + safeValue(slot.slotRemainingVisitors, 0) + '</strong> / ' + safeValue(slot.slotMaxVisitors, 0) + '</td>';
    tbody.appendChild(tr);
  });
}

function resetSlotForm() {
  document.getElementById('slotIdHidden').value = '';
  document.getElementById('slotForm').reset();
  document.getElementById('slotEnabled').checked = true;
}

function editSlot(id) {
  const slot = slotsCache.find(function (s) { return s.id === id; });
  if (!slot) {
    return;
  }
  document.getElementById('slotIdHidden').value = slot.id;
  document.getElementById('slotName').value = safeValue(slot.slotName, '');
  document.getElementById('startTime').value = safeValue(slot.startTime, '');
  document.getElementById('endTime').value = safeValue(slot.endTime, '');
  document.getElementById('slotMaxVisitors').value = safeValue(slot.maxVisitors, 1);
  document.getElementById('slotEnabled').checked = !!slot.enabled;
}

async function deleteSlot(id) {
  if (!confirm('确认删除该时段吗？')) {
    return;
  }
  try {
    await apiFetch('/api/admin/timeslots/' + id, { method: 'DELETE' });
    showAlert('时段删除成功');
    await loadSlots();
    await loadCapacityForAdmin();
  } catch (e) {
    showAlert(e.message, 'danger');
  }
}

async function loadReservations() {
  const res = await apiFetch('/api/reservations/admin/all', { method: 'GET' });
  const list = Array.isArray(res.data) ? res.data : [];
  const tbody = document.getElementById('reservationTableBody');
  tbody.innerHTML = '';

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">暂无预约记录</td></tr>';
    return;
  }

  list.forEach(function (item) {
    const tr = document.createElement('tr');
    const reviewButtons = item.status === 'PENDING'
      ? '<button class="btn btn-sm btn-success" onclick="reviewReservation(' + item.id + ', true)">通过</button> ' +
        '<button class="btn btn-sm btn-danger" onclick="reviewReservation(' + item.id + ', false)">驳回</button>'
      : '-';

    const touristName = item.touristName || (item.user && item.user.realName) || '-';
    const touristPhone = item.touristPhone || (item.user && item.user.phone) || '-';
    const slotName = item.slotName || (item.timeSlot && item.timeSlot.slotName) || '-';

    tr.innerHTML =
      '<td>' + safeValue(item.id, '-') + '</td>' +
      '<td>' + touristName + ' (' + touristPhone + ')</td>' +
      '<td>' + safeValue(item.visitDate, '-') + '</td>' +
      '<td>' + slotName + '</td>' +
      '<td>' + safeValue(item.ticketCount, '-') + '</td>' +
      '<td>' + statusText(item.status) + '</td>' +
      '<td>' + reviewButtons + '</td>';
    tbody.appendChild(tr);
  });
}

async function reviewReservation(id, approved) {
  const remark = prompt(approved ? '请输入通过备注：' : '请输入驳回原因：');
  if (!remark) {
    return;
  }
  try {
    await apiFetch('/api/admin/reservations/' + id + '/review', {
      method: 'POST',
      body: JSON.stringify({ approved: approved, remark: remark })
    });
    showAlert('审核操作成功');
    await loadReservations();
    await loadStatistics();
    await loadCapacityForAdmin();
  } catch (e) {
    showAlert(e.message, 'danger');
  }
}

async function loadTourists() {
  const res = await apiFetch('/api/auth/tourists', { method: 'GET' });
  const tbody = document.getElementById('touristTableBody');
  tbody.innerHTML = '';

  const list = Array.isArray(res.data) ? res.data : [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted py-4">暂无游客数据</td></tr>';
    return;
  }

  list.forEach(function (user) {
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td>' + safeValue(user.id, '-') + '</td>' +
      '<td>' + safeValue(user.username, '-') + '</td>' +
      '<td>' + safeValue(user.realName, '-') + '</td>' +
      '<td>' + safeValue(user.phone, '-') + '</td>';
    tbody.appendChild(tr);
  });
}

document.getElementById('flowConfigForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  try {
    await apiFetch('/api/admin/flow-config', {
      method: 'PUT',
      body: JSON.stringify({
        dailyMaxVisitors: Number(document.getElementById('dailyMaxVisitors').value)
      })
    });
    showAlert('每日接待量更新成功');
    await loadCapacityForAdmin();
  } catch (e2) {
    showAlert(e2.message, 'danger');
  }
});

document.getElementById('slotForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  const id = document.getElementById('slotIdHidden').value;
  const payload = {
    slotName: document.getElementById('slotName').value.trim(),
    startTime: document.getElementById('startTime').value,
    endTime: document.getElementById('endTime').value,
    maxVisitors: Number(document.getElementById('slotMaxVisitors').value),
    enabled: document.getElementById('slotEnabled').checked
  };

  try {
    if (id) {
      await apiFetch('/api/admin/timeslots/' + id, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showAlert('时段更新成功');
    } else {
      await apiFetch('/api/admin/timeslots', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showAlert('时段新增成功');
    }
    resetSlotForm();
    await loadSlots();
    await loadCapacityForAdmin();
  } catch (err) {
    showAlert(err.message, 'danger');
  }
});

document.getElementById('slotResetBtn').addEventListener('click', resetSlotForm);
document.getElementById('refreshSlotsBtn').addEventListener('click', loadSlots);
document.getElementById('refreshReservationsBtn').addEventListener('click', async function () {
  try {
    await loadReservations();
    await loadCapacityForAdmin();
    showAlert('预约审核列表已刷新');
  } catch (e) {
    showAlert('预约审核刷新失败：' + e.message, 'danger');
  }
});
document.getElementById('refreshTouristsBtn').addEventListener('click', loadTourists);
document.getElementById('refreshCapacityBtn').addEventListener('click', async function () {
  try {
    await loadCapacityForAdmin();
    showAlert('剩余名额已刷新');
  } catch (e) {
    showAlert('剩余名额刷新失败：' + e.message, 'danger');
  }
});
document.getElementById('adminCapacityDate').addEventListener('change', async function () {
  try {
    await loadCapacityForAdmin();
  } catch (e) {
    showAlert('剩余名额加载失败：' + e.message, 'warning');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async function () {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  window.location.href = '/index.html';
});

(async function init() {
  const me = await checkLogin('ADMIN');
  if (!me) {
    return;
  }
  document.getElementById('adminWelcome').textContent = '管理员：' + me.realName;
  const today = new Date().toISOString().split('T')[0];
  const capacityDateInput = document.getElementById('adminCapacityDate');
  capacityDateInput.setAttribute('min', today);
  capacityDateInput.value = today;

  let failed = 0;
  try { await loadStatistics(); } catch (e) { failed += 1; }
  try { await loadFlowConfig(); } catch (e) { failed += 1; }
  try { await loadCapacityForAdmin(); } catch (e) { failed += 1; }
  try { await loadSlots(); } catch (e) { failed += 1; }
  try { await loadReservations(); } catch (e) { failed += 1; }
  try { await loadTourists(); } catch (e) { failed += 1; }

  if (failed > 0) {
    showAlert('部分数据加载失败（' + failed + '项），可点击对应模块刷新重试', 'warning');
  }
})();
