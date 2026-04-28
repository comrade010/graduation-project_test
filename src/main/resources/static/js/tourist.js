let currentUser = null;

function safeValue(value, fallback) {
  return value === undefined || value === null || value === '' ? fallback : value;
}

async function loadSlots() {
  const res = await apiFetch('/api/public/timeslots', { method: 'GET' });
  const slotSelect = document.getElementById('slotId');
  slotSelect.innerHTML = '';
  (res.data || []).forEach(function (slot) {
    const option = document.createElement('option');
    option.value = slot.id;
    option.textContent = slot.slotName + ' (' + slot.startTime + ' - ' + slot.endTime + ')，上限' + slot.maxVisitors + '人';
    slotSelect.appendChild(option);
  });
}

async function loadCapacity() {
  const visitDate = document.getElementById('visitDate').value;
  if (!visitDate) {
    return;
  }

  const res = await apiFetch('/api/public/capacity?visitDate=' + visitDate, { method: 'GET' });
  const data = res.data || {};

  const summary = document.getElementById('dailyCapacitySummary');
  summary.innerHTML = '当日总接待上限：<strong>' + safeValue(data.dailyMaxVisitors, 0) + '</strong> 人，' +
    '已预约：<strong>' + safeValue(data.dailyUsedVisitors, 0) + '</strong> 人，' +
    '剩余：<strong class="text-success">' + safeValue(data.dailyRemainingVisitors, 0) + '</strong> 人';

  const tbody = document.getElementById('capacityTableBody');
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

async function loadMyReservations() {
  const res = await apiFetch('/api/reservations/mine', { method: 'GET' });
  const list = Array.isArray(res.data) ? res.data : [];
  const tbody = document.getElementById('reservationTableBody');
  tbody.innerHTML = '';

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">暂无预约记录</td></tr>';
    return;
  }

  list.forEach(function (item) {
    const tr = document.createElement('tr');
    const slotName = item.slotName || (item.timeSlot && item.timeSlot.slotName) || '-';
    const startTime = item.startTime || (item.timeSlot && item.timeSlot.startTime) || '--:--';
    const endTime = item.endTime || (item.timeSlot && item.timeSlot.endTime) || '--:--';
    const slotText = slotName + ' (' + startTime + '-' + endTime + ')';
    const canCancel = item.status === 'PENDING' || item.status === 'APPROVED';

    tr.innerHTML =
      '<td>' + safeValue(item.id, '-') + '</td>' +
      '<td>' + safeValue(item.visitDate, '-') + '</td>' +
      '<td>' + slotText + '</td>' +
      '<td>' + safeValue(item.ticketCount, '-') + '</td>' +
      '<td>' + statusText(item.status) + '</td>' +
      '<td>' + safeValue(item.reviewRemark, '-') + '</td>' +
      '<td>' + (canCancel ? ('<button class="btn btn-sm btn-outline-danger" onclick="cancelReservation(' + item.id + ')">取消</button>') : '-') + '</td>';

    tbody.appendChild(tr);
  });
}

async function cancelReservation(id) {
  if (!confirm('确认取消该预约吗？')) {
    return;
  }
  try {
    await apiFetch('/api/reservations/' + id + '/cancel', { method: 'POST' });
    showAlert('取消成功');
    await loadMyReservations();
    await loadCapacity();
  } catch (e) {
    showAlert(e.message, 'danger');
  }
}

document.getElementById('reservationForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  try {
    const payload = {
      visitDate: document.getElementById('visitDate').value,
      slotId: Number(document.getElementById('slotId').value),
      ticketCount: Number(document.getElementById('ticketCount').value)
    };
    await apiFetch('/api/reservations', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    showAlert('预约提交成功，等待管理员审核');
    await loadMyReservations();
    await loadCapacity();
  } catch (e2) {
    showAlert(e2.message, 'danger');
  }
});

document.getElementById('visitDate').addEventListener('change', async function () {
  try {
    await loadCapacity();
  } catch (e) {
    showAlert('剩余名额加载失败：' + e.message, 'warning');
  }
});

document.getElementById('refreshBtn').addEventListener('click', async function () {
  try {
    await loadMyReservations();
    await loadCapacity();
    showAlert('预约记录和剩余名额已刷新');
  } catch (e) {
    showAlert('刷新失败：' + e.message, 'danger');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async function () {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  window.location.href = '/index.html';
});

(async function init() {
  currentUser = await checkLogin('TOURIST');
  if (!currentUser) {
    return;
  }
  document.getElementById('welcomeText').textContent = '欢迎，' + currentUser.realName;

  const today = new Date().toISOString().split('T')[0];
  document.getElementById('visitDate').setAttribute('min', today);
  document.getElementById('visitDate').value = today;

  let failed = 0;
  try { await loadSlots(); } catch (e) { failed += 1; }
  try { await loadCapacity(); } catch (e) { failed += 1; }
  try { await loadMyReservations(); } catch (e) { failed += 1; }

  if (failed > 0) {
    showAlert('部分数据加载失败，请点击刷新重试', 'warning');
  }
})();
